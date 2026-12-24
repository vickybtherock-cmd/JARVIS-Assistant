
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse
} from "@simplewebauthn/server";

const SESSION_SECONDS = 60 * 60 * 24 * 30;
const CHALLENGE_SECONDS = 5 * 60;
const AI_MODEL = "@cf/google/gemma-4-26b-a4b-it";

const ALLOWED_ORIGINS = [
  "https://vickybtherock-cmd.github.io",
  "https://jarvis-assistant.vickybtherock.workers.dev",
  "https://jarvis-assistant-test.vickybtherock.workers.dev"
];

const encoder = new TextEncoder();

function corsHeaders(request) {
  const origin = request.headers.get("Origin") || "";
  const allowed = ALLOWED_ORIGINS.includes(origin) ? origin : "";

  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
    "Vary": "Origin"
  };
}

function json(data, status = 200, request = null, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...(request ? corsHeaders(request) : {}),
      ...extra
    }
  });
}

function getCookie(request, name) {
  const cookies = request.headers.get("Cookie") || "";
  const item = cookies.split(";").map(v => v.trim())
    .find(v => v.startsWith(name + "="));
  return item ? item.substring(name.length + 1) : null;
}

function cookieOptions(maxAge = SESSION_SECONDS) {
  return `jarvis_session=; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=${maxAge}`;
}

function bytesToBase64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}

function base64urlToBytes(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}

async function hashToken(token, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(token));
  return bytesToBase64url(new Uint8Array(signature));
}

async function authenticate(request, env) {
  const token = getCookie(request, "jarvis_session");
  if (!token || !env.JARVIS_SESSION_SECRET) return null;

  const tokenHash = await hashToken(token, env.JARVIS_SESSION_SECRET);

  const session = await env.DB.prepare(
    "SELECT id, expires_at FROM sessions WHERE token_hash = ?"
  ).bind(tokenHash).first();

  if (!session || Number(session.expires_at) < Math.floor(Date.now() / 1000)) {
    return null;
  }

  return session;
}

async function createSession(env) {
  const token = `${crypto.randomUUID()}${crypto.randomUUID()}`;
  const tokenHash = await hashToken(token, env.JARVIS_SESSION_SECRET);
  const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;

 await env.DB.prepare(
  `INSERT INTO sessions (token_hash, expires_at)
   VALUES (?, ?)`
).bind(tokenHash, expires).run();

  return token;
}

async function readBody(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

async function saveChallenge(env, challenge, purpose) {
  await env.DB.prepare(
    "DELETE FROM webauthn_challenges WHERE expires_at < ?"
  ).bind(Math.floor(Date.now() / 1000)).run();

  await env.DB.prepare(
    "INSERT INTO webauthn_challenges (challenge, purpose, expires_at) VALUES (?, ?, ?)"
  ).bind(
    challenge,
    purpose,
    Math.floor(Date.now() / 1000) + CHALLENGE_SECONDS
  ).run();
}

async function consumeChallenge(env, purpose) {
  const row = await env.DB.prepare(
    "SELECT id, challenge FROM webauthn_challenges WHERE purpose = ? AND expires_at >= ? ORDER BY id DESC LIMIT 1"
  ).bind(purpose, Math.floor(Date.now() / 1000)).first();

  if (!row) return null;

  await env.DB.prepare(
    "DELETE FROM webauthn_challenges WHERE id = ?"
  ).bind(row.id).run();

  return row.challenge;
}

async function getThreads(env) {
  return await env.DB.prepare(
    `SELECT id, title, created_at, updated_at
     FROM jarvis_threads
     ORDER BY updated_at DESC`
  ).all();
}

async function createThread(env, title = "New Chat") {
  const id = crypto.randomUUID();

  await env.DB.prepare(
    "INSERT INTO jarvis_threads (id, title) VALUES (?, ?)"
  ).bind(id, title.slice(0, 100)).run();

  return id;
}

async function ensureThread(env, id) {
  if (id) {
    const found = await env.DB.prepare(
      "SELECT id FROM jarvis_threads WHERE id = ?"
    ).bind(id).first();

    if (found) return id;
  }

  const legacy = await env.DB.prepare(
    "SELECT id FROM jarvis_threads WHERE id = 'legacy-owner'"
  ).first();

  if (legacy) return "legacy-owner";

  return await createThread(env);
}

async function saveMessage(env, threadId, role, content) {
  await env.DB.prepare(
    "INSERT INTO conversations (role, content, session_id) VALUES (?, ?, ?)"
  ).bind(role, content, threadId).run();

  await env.DB.prepare(
    "UPDATE jarvis_threads SET updated_at = CURRENT_TIMESTAMP WHERE id = ?"
  ).bind(threadId).run();
}

async function getThreadMessages(env, threadId, limit = 100) {
  const result = await env.DB.prepare(
    `SELECT id, role, content, created_at
     FROM conversations
     WHERE session_id = ?
     ORDER BY id ASC
     LIMIT ?`
  ).bind(threadId, limit).all();

  return result.results || [];
}

async function getMemories(env, limit = 50) {
  const result = await env.DB.prepare(
    `SELECT id, content, category, created_at, updated_at
     FROM memories
     ORDER BY updated_at DESC
     LIMIT ?`
  ).bind(limit).all();

  return result.results || [];
}

async function runAI(env, messages) {
  if (!env.AI || typeof env.AI.run !== "function") {
    throw new Error("Workers AI binding is unavailable.");
  }

  const result = await env.AI.run(AI_MODEL, {
    messages,
    max_tokens: 1200
  });

  const raw =
    result?.choices?.[0]?.message?.content ??
    result?.choices?.[0]?.text ??
    result?.response ??
    result?.result?.response ??
    result?.output_text ??
    "";

  const reply = typeof raw === "string"
    ? raw.trim()
    : Array.isArray(raw)
      ? raw.map(part => typeof part === "string" ? part : part?.text || "").join("").trim()
      : "";

  if (!reply) {
    console.error("Workers AI returned an empty or unsupported response:", JSON.stringify(result));
    throw new Error("AI returned an empty response.");
  }

  return reply;
}

function isContinueRequest(message) {
  return /continue|last discussion|last chat|previous chat|pichli baat|pichli chat|jahan chhoda|last mein discuss|wahi se|continue karo/i.test(message);
}

async function handleChat(request, env) {
  const body = await readBody(request);
  const message = String(body.message || body.text || "").trim();

  if (!message) return json({ error: "Message is required" }, 400, request);

  let threadId = await ensureThread(
    env,
    body.thread_id || body.session_id
  );

  const memoryMatch =
    message.match(/^(?:jarvis[,\s]+)?(?:please\s+)?(?:save|remember|store)\s+(?:this|that|the following)\s*:\s*([\s\S]+)$/i) ||
    message.match(/^(?:jarvis[,\s]+)?(?:please\s+)?(?:remember|save|store)\s+that\s+([\s\S]+)$/i);

  if (memoryMatch) {
    const content = memoryMatch[1].trim();

    const existing = await env.DB.prepare(
      "SELECT id FROM memories WHERE lower(trim(content)) = lower(trim(?)) LIMIT 1"
    ).bind(content).first();

    if (!existing) {
      await env.DB.prepare(
        "INSERT INTO memories (content, category) VALUES (?, ?)"
      ).bind(content, "general").run();
    }

    const reply = existing
      ? "Boss, ye memory pehle se saved hai."
      : "Boss, maine ye baat permanent memory mein save kar di.";

    await saveMessage(env, threadId, "user", message);
    await saveMessage(env, threadId, "assistant", reply);

    return json({
      reply,
      thread_id: threadId,
      memory_saved: !existing
    }, 200, request);
  }

  await saveMessage(env, threadId, "user", message);

  const history = await getThreadMessages(env, threadId, 20);
  const memories = await getMemories(env, 30);

  let context = history.slice(0, -1).map(item => ({
    role: item.role,
    content: item.content
  }));

  if (isContinueRequest(message)) {
    const previous = await env.DB.prepare(
      `SELECT role, content, session_id
       FROM conversations
       WHERE session_id != ?
       ORDER BY id DESC
       LIMIT 12`
    ).bind(threadId).all();

    const previousMessages = (previous.results || []).reverse();

    if (previousMessages.length) {
      context = [
        {
          role: "system",
          content: "The user wants to continue a previous discussion. Use this previous conversation as context:\n" +
            previousMessages.map(m => `${m.role}: ${m.content}`).join("\n")
        },
        ...context
      ];
    }
  }

  const memoryText = memories.length
    ? memories.map(m => `- ${m.content}`).join("\n")
    : "No saved memories yet.";

 const systemPrompt = `You are JARVIS, a helpful personal AI assistant.
Reply naturally and directly.
Never address the user as Boss.
Avoid unnecessary greetings and introductions.
Give only the direct answer unless more detail is requested.
Reply in the user's language.
Use saved memories when relevant. Do not invent memories.
If you do not know something, say so honestly.

SAVED MEMORIES:
${memoryText}`;


  let reply;

  try {
    reply = await runAI(env, [
      { role: "system", content: systemPrompt },
      ...context,
      { role: "user", content: message }
    ]);

    if (!reply) reply = "Boss, AI se empty response mila. Dobara try karo.";
  } catch (error) {
    console.error("AI error:", error);
    reply = "Boss, AI service abhi response nahi de rahi. Thodi der baad try karo.";
  }

  await saveMessage(env, threadId, "assistant", reply);

  return json({
    reply,
    thread_id: threadId,
    memory_used: memories.length
  }, 200, request);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    if (method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders(request)
      });
    }

    try {
      // Ensure the required tables exist.
      await env.DB.batch([
        env.DB.prepare(`CREATE TABLE IF NOT EXISTS sessions (
          id TEXT PRIMARY KEY,
          token_hash TEXT NOT NULL UNIQUE,
          expires_at INTEGER NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`),
        env.DB.prepare(`CREATE TABLE IF NOT EXISTS passkeys (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          credential_id TEXT NOT NULL UNIQUE,
          public_key TEXT NOT NULL,
          counter INTEGER NOT NULL DEFAULT 0,
          transports TEXT,
          device_name TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`),
        env.DB.prepare(`CREATE TABLE IF NOT EXISTS webauthn_challenges (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          challenge TEXT NOT NULL,
          purpose TEXT NOT NULL,
          expires_at INTEGER NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`),
        env.DB.prepare(`CREATE TABLE IF NOT EXISTS memories (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          content TEXT NOT NULL,
          category TEXT DEFAULT 'general',
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`),
        env.DB.prepare(`CREATE TABLE IF NOT EXISTS conversations (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          role TEXT NOT NULL,
          content TEXT NOT NULL,
          session_id TEXT NOT NULL DEFAULT 'owner',
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`),
        env.DB.prepare(`CREATE TABLE IF NOT EXISTS jarvis_threads (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL DEFAULT 'New Chat',
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`)
      ]);

   const expectedOrigin = request.headers.get("Origin") || url.origin;
const rpID = new URL(expectedOrigin).hostname;

      // PASSWORD LOGIN
      if (path === "/api/login" && method === "POST") {
        const body = await readBody(request);

        if (!env.JARVIS_PASSWORD || body.password !== env.JARVIS_PASSWORD) {
          return json({ error: "Invalid password" }, 401, request);
        }

        const token = await createSession(env);

        return json({ success: true, authenticated: true }, 200, request, {
          "Set-Cookie": `jarvis_session=${token}; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=${SESSION_SECONDS}`
        });
      }

      // PASSKEY LOGIN OPTIONS
      if (path === "/api/passkey/login/options" && method === "POST") {
        const keys = await env.DB.prepare(
          "SELECT credential_id, transports FROM passkeys"
        ).all();

        if (!keys.results?.length) {
          return json({ error: "No passkeys registered yet" }, 404, request);
        }

        const options = await generateAuthenticationOptions({
          rpID,
          allowCredentials: keys.results.map(k => ({
            id: k.credential_id,
            transports: k.transports ? JSON.parse(k.transports) : undefined
          })),
          userVerification: "preferred"
        });

        await saveChallenge(env, options.challenge, "login");

        return json(options, 200, request);
      }

      
      // PASSKEY LOGIN VERIFY
      if (path === "/api/passkey/login/verify" && method === "POST") {
        const body = await readBody(request);
        const response = body.response || body;

        if (!response || typeof response !== "object") {
          return json({ error: "Invalid passkey response" }, 400, request);
        }

        const credentialId = String(
          response.id || response.rawId || ""
        ).trim();

        if (!credentialId) {
          return json({ error: "Credential ID missing" }, 400, request);
        }

        const challenge = await consumeChallenge(env, "login");

        if (!challenge) {
          return json({ error: "Challenge expired" }, 400, request);
        }

        const stored = await env.DB.prepare(
          "SELECT * FROM passkeys WHERE credential_id = ?"
        ).bind(credentialId).first();

        if (!stored) {
          return json({ error: "Passkey not found" }, 404, request);
        }

        const storedCounter = Number(stored.counter ?? 0);

        if (!Number.isSafeInteger(storedCounter) || storedCounter < 0) {
          return json({ error: "Invalid stored passkey counter" }, 400, request);
        }

        const verification = await verifyAuthenticationResponse({
          response,
          expectedChallenge: challenge,
          expectedOrigin,
          expectedRPID: rpID,
          credential: {
            id: stored.credential_id,
            publicKey: base64urlToBytes(stored.public_key),
            counter: storedCounter,
            transports: stored.transports
              ? JSON.parse(stored.transports)
              : undefined
          }
        });

        if (!verification.verified) {
          return json({ error: "Passkey verification failed" }, 401, request);
        }

        const rawCounter = verification.authenticationInfo?.newCounter;
        const parsedCounter = Number(rawCounter ?? storedCounter);

        if (!Number.isSafeInteger(parsedCounter) || parsedCounter < 0) {
          return json({ error: "Invalid verified passkey counter" }, 400, request);
        }

        await env.DB.prepare(
          "UPDATE passkeys SET counter = ? WHERE credential_id = ?"
        ).bind(
          parsedCounter,
          String(stored.credential_id)
        ).run();

        const token = await createSession(env);

        return json(
          { success: true, authenticated: true },
          200,
          request,
          {
            "Set-Cookie": `jarvis_session=${token}; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=${SESSION_SECONDS}`
          }
        );
      }


      // CURRENT SESSION
      if (path === "/api/me" && method === "GET") {
        const session = await authenticate(request, env);
        return json({
          authenticated: !!session,
          user: session ? "Boss" : null
        }, session ? 200 : 401, request);
      }

      const session = await authenticate(request, env);

      if (!session) {
        return json({ error: "Unauthorized", authenticated: false }, 401, request);
      }

      // LOGOUT
      if (path === "/api/logout" && method === "POST") {
        const token = getCookie(request, "jarvis_session");
        if (token) {
          const tokenHash = await hashToken(token, env.JARVIS_SESSION_SECRET);
          await env.DB.prepare(
            "DELETE FROM sessions WHERE token_hash = ?"
          ).bind(tokenHash).run();
        }

        return json({ success: true }, 200, request, {
          "Set-Cookie": cookieOptions(0)
        });
      }

      // PASSKEY REGISTRATION OPTIONS
      if (path === "/api/passkey/register/options" && method === "POST") {
        const existing = await env.DB.prepare(
          "SELECT credential_id, transports FROM passkeys"
        ).all();

        const options = await generateRegistrationOptions({
          rpName: "JARVIS Assistant",
          rpID,
          userID: encoder.encode("jarvis-boss-account"),
          userName: "Boss",
          userDisplayName: "Boss",
          attestationType: "none",
          excludeCredentials: (existing.results || []).map(k => ({
            id: k.credential_id,
            transports: k.transports ? JSON.parse(k.transports) : undefined
          })),
          authenticatorSelection: {
            residentKey: "preferred",
            userVerification: "preferred"
          }
        });

        await saveChallenge(env, options.challenge, "register");

        return json(options, 200, request);
      }

      // PASSKEY REGISTRATION VERIFY
      if (path === "/api/passkey/register/verify" && method === "POST") {
        const body = await readBody(request);
        const response = body.response || body;

        const challenge = await consumeChallenge(env, "register");
        if (!challenge) return json({ error: "Challenge expired" }, 400, request);

        const verification = await verifyRegistrationResponse({
          response,
          expectedChallenge: challenge,
          expectedOrigin,
          expectedRPID: rpID,
          requireUserVerification: false
        });

        if (!verification.verified || !verification.registrationInfo) {
          return json({ error: "Passkey registration failed" }, 400, request);
        }

        const credential = verification.registrationInfo.credential;

        await env.DB.prepare(
          `INSERT OR REPLACE INTO passkeys
           (credential_id, public_key, counter, transports, device_name)
           VALUES (?, ?, ?, ?, ?)`
        ).bind(
          credential.id,
          bytesToBase64url(credential.publicKey),
          credential.counter,
          JSON.stringify(credential.transports || []),
          body.device_name || "Boss Device"
        ).run();

        return json({ success: true, registered: true }, 200, request);
      }

      // HEALTH CHECK
      if (path === "/api/health" && method === "GET") {
        const db = await env.DB.prepare("SELECT 1 AS ok").first();
        const memory = await env.DB.prepare(
          "SELECT COUNT(*) AS total FROM memories"
        ).first();
        const history = await env.DB.prepare(
          "SELECT COUNT(*) AS total FROM conversations"
        ).first();
        const passkeys = await env.DB.prepare(
          "SELECT COUNT(*) AS total FROM passkeys"
        ).first();

        let aiStatus = "Issue";
        try {
          const test = await env.AI.run(AI_MODEL, {
            messages: [{ role: "user", content: "Reply with one word: OK" }],
            max_tokens: 10
          });
          if (test) aiStatus = "Connected";
        } catch (e) {
          console.error("AI health:", e);
        }

        return json({
          status: "OK",
          database: db?.ok ? "OK" : "Issue",
          memory: "OK",
          history: "OK",
          ai: aiStatus,
          memory_count: memory?.total || 0,
          history_count: history?.total || 0,
          passkey_count: passkeys?.total || 0
        }, 200, request);
      }

      // NEW CHAT
      if (path === "/api/threads" && method === "POST") {
        const body = await readBody(request);
        const id = await createThread(env, body.title || "New Chat");

        return json({
          success: true,
          id,
          thread_id: id,
          title: body.title || "New Chat"
        }, 200, request);
      }

      // LIST ARCHIVED CHATS
      if (path === "/api/threads" && method === "GET") {
        const result = await getThreads(env);
        return json({
          threads: result.results || [],
          results: result.results || []
        }, 200, request);
      }

      // RENAME CHAT
      if (path === "/api/threads" && method === "PATCH") {
        const body = await readBody(request);
        if (!
body.thread_id) return json({ error: "thread_id required" }, 400, request);

        await env.DB.prepare(
          "UPDATE jarvis_threads SET title = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?"
        ).bind(String(body.title || "New Chat").slice(0, 100), body.thread_id).run();

        return json({ success: true }, 200, request);
      }

      // DELETE CHAT
      if (path === "/api/threads" && method === "DELETE") {
        const body = await readBody(request);
        const id = body.thread_id || url.searchParams.get("thread_id");

        if (!id) return json({ error: "thread_id required" }, 400, request);
        if (id === "legacy-owner") {
          return json({ error: "Legacy archive is protected" }, 403, request);
        }

        await env.DB.batch([
          env.DB.prepare("DELETE FROM conversations WHERE session_id = ?").bind(id),
          env.DB.prepare("DELETE FROM jarvis_threads WHERE id = ?").bind(id)
        ]);

        return json({ success: true }, 200, request);
      }

      // CHAT HISTORY
      if ((path === "/api/history" || path === "/api/history/messages") && method === "GET") {
        const id = url.searchParams.get("thread_id") ||
          url.searchParams.get("session_id") ||
          "legacy-owner";

        const messages = await getThreadMessages(env, id, 500);

        return json({
          messages,
          history: messages,
          thread_id: id
        }, 200, request);
      }

      // MEMORIES
      if (path === "/api/memories" && method === "GET") {
        const memories = await getMemories(env, 200);
        return json({ memories, results: memories }, 200, request);
      }

      if (path === "/api/memories" && method === "POST") {
        const body = await readBody(request);
        const content = String(body.content || body.memory || "").trim();

        if (!content) return json({ error: "Memory content required" }, 400, request);

        await env.DB.prepare(
          "INSERT INTO memories (content, category) VALUES (?, ?)"
        ).bind(content, body.category || "general").run();

        return json({ success: true, saved: true }, 200, request);
      }

      if (path.startsWith("/api/memories/") && method === "DELETE") {
        const id = path.split("/").pop();
        await env.DB.prepare("DELETE FROM memories WHERE id = ?").bind(id).run();
        return json({ success: true }, 200, request);
      }

      // AI CHAT
      if (path === "/api/chat" && method === "POST") {
        return await handleChat(request, env);
      }

      // FREE WEB SEARCH: Google News RSS + DuckDuckGo Instant Answers
      if (path === "/api/search" && method === "POST") {
        const body = await readBody(request);
        const query = String(body.query || body.q || "").trim();

        if (!query) return json({ error: "Search query required" }, 400, request);
        if (query.length > 300) {
          return json({ error: "Search query is too long" }, 400, request);
        }

        const results = [];
        let answer = "";
        let provider = "";

        // Convert conversational instructions into focused search keywords.
        // Sending the whole sentence (e.g. "give me 5 updates with source links")
        // can make free news providers return zero matches.
        const searchQuery = query
          .replace(/\\b(search|find|look up|show me|give me|tell me|latest|recent|today|now|please|updates?|results?|articles?|with source links? and dates|with links and dates|source links?|links and dates|dates)\\b/gi, " ")
          .replace(/\\b\\d+\\b/g, " ")
          .replace(/[.,!?;:]+/g, " ")
          .replace(/\\s+/g, " ")
          .trim() || query;

        // Google News RSS: free, no API key, useful for current news.
        try {
          const newsUrl = new URL("https://news.google.com/rss/search");
          newsUrl.searchParams.set("q", searchQuery + " when:7d");
          newsUrl.searchParams.set("hl", "en-IN");
          newsUrl.searchParams.set("gl", "IN");
          newsUrl.searchParams.set("ceid", "IN:en");

          const newsResponse = await fetch(newsUrl.toString(), {
            headers: {
              "Accept": "application/rss+xml, application/xml, text/xml",
              "User-Agent": "Mozilla/5.0 JARVIS-Personal-Assistant"
            }
          });

          if (newsResponse.ok) {
            const xml = await newsResponse.text();
            const items = xml.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) || [];

            for (const item of items) {
              const readTag = (tag) => {
                const match = item.match(new RegExp("<" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)<\\/" + tag + ">", "i"));
                return match ? match[1].replace(/^<!\[CDATA\[|\]\]>$/g, "").trim() : "";
              };
              const decode = (value) => value
                .replace(/&amp;/g, "&")
                .replace(/&lt;/g, "<")
                .replace(/&gt;/g, ">")
                .replace(/&quot;/g, '"')
                .replace(/&#39;|&apos;/g, "'")
                .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
                .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
                .replace(/<[^>]*>/g, " ")
                .replace(/\s+/g, " ")
                .trim();

              const title = decode(readTag("title"));
              const link = readTag("link").replace(/^<!\[CDATA\[|\]\]>$/g, "").trim();
              const description = decode(readTag("description"));
              const published = readTag("pubDate");
              const sourceMatch = item.match(/<source(?:\s+url="([^"]*)")?>([\s\S]*?)<\/source>/i);
              const source = sourceMatch ? decode(sourceMatch[2]) : "";

              const publishedMs = Date.parse(published);
              const isRecent = Number.isFinite(publishedMs) &&
                publishedMs >= Date.now() - 7 * 24 * 60 * 60 * 1000;
              if (title && link && isRecent &&
                  (link.startsWith("https://") || link.startsWith("http://"))) {
                results.push({
                  title,
                  url: link,
                  description,
                  source,
                  published
                });
                if (results.length >= 5) break;
              }
            }

            if (results.length) {
              provider = "Google News RSS";
              answer = "Mujhe Google News se " + results.length +
                " recent results mile hain. Dates aur sources neeche diye gaye hain.";
            }
          }
        } catch (error) {
          console.error("Google News search failed:", error);
        }

        // GDELT DOC 2.0: free, no API key; backup for current article search.
        if (!results.length) {
          try {
            const gdeltUrl = new URL("https://api.gdeltproject.org/api/v2/doc/doc");
            gdeltUrl.searchParams.set("query", searchQuery);
            gdeltUrl.searchParams.set("mode", "ArtList");
            gdeltUrl.searchParams.set("format", "json");
            gdeltUrl.searchParams.set("maxrecords", "5");
            gdeltUrl.searchParams.set("timespan", "7d");
            gdeltUrl.searchParams.set("sort", "DateDesc");
            const gdeltResponse = await fetch(gdeltUrl.toString(), {
              headers: { "Accept": "application/json" }
            });
            if (gdeltResponse.ok) {
              const data = await gdeltResponse.json();
              const articles = Array.isArray(data.articles) ? data.articles : [];
              for (const article of articles.slice(0, 3)) {
                const title = String(article.title || "").trim();
                const link = String(article.url || "").trim();
                const rawDate = String(article.seendate || "").trim();
                const published = rawDate.length === 16 && rawDate[8] === "T"
                  ? rawDate.slice(0, 4) + "-" + rawDate.slice(4, 6) + "-" + rawDate.slice(6, 8) +
                    " " + rawDate.slice(9, 11) + ":" + rawDate.slice(11, 13) + ":" + rawDate.slice(13, 15) + " UTC"
                  : rawDate;
                const source = String(article.domain || article.sourcecountry || "GDELT").trim();
                if (title && (link.startsWith("https://") || link.startsWith("http://"))) {
                  results.push({ title, url: link, description: [source, published].filter(Boolean).join(" • "), source, published });
                }
              }
              if (results.length) {
                provider = "GDELT DOC 2.0";
                answer = "Google News RSS se results nahi mile, lekin GDELT se " + results.length +
                  " recent news articles mile hain. Sources aur dates neeche hain.";
              }
            }
          } catch (error) {
            console.error("GDELT search failed:", error);
          }
        }

        // DuckDuckGo Instant Answer API: free, no API key, for definitions and facts.
        if (!results.length) {
          try {
            const ddgUrl = new URL("https://api.duckduckgo.com/");
            ddgUrl.searchParams.set("q", query);
            ddgUrl.searchParams.set("format", "json");
            ddgUrl.searchParams.set("no_html", "1");
            ddgUrl.searchParams.set("skip_disambig", "1");

            const ddgResponse = await fetch(ddgUrl.toString(), {
              headers: { "Accept": "application/json" }
            });

            if (ddgResponse.ok) {
              const data = await ddgResponse.json();
              const abstract = String(data.AbstractText || "").trim();

              if (abstract) {
                answer = abstract;
                provider = "DuckDuckGo Instant Answer";
                results.push({
                  title: data.Heading || "Reference",
                  url: data.AbstractURL || "",
                  description: abstract,
                  source: data.AbstractSource || "DuckDuckGo"
                });
              } else {
                const flattenTopics = (items, output = []) => {
                  for (const item of (items || [])) {
                    if (item.Topics) flattenTopics(item.Topics, output);
                    else if (item.Text && item.FirstURL) {
                      output.push({
                        title: String(item.Text).split(" - ")[0].slice(0, 140),
                        url: item.FirstURL,
                        description: item.Text,
                        source: "DuckDuckGo"
                      });
                    }
                    if (output.length >= 5) break;
                  }
                  return output;
                };

                results.push(...flattenTopics(data.RelatedTopics || []).slice(0, 5));
                if (results.length) {
                  answer = "DuckDuckGo se related information mili hai. Neeche sources dekho.";
                  provider = "DuckDuckGo Instant Answer";
                }
              }
            }
          } catch (error) {
            console.error("DuckDuckGo instant answer failed:", error);
          }
        }

        if (!results.length) {
          const searchUrl = "https://duckduckgo.com/?q=" + encodeURIComponent(query);
          return json({
            answer: "Free search providers ne abhi structured results nahi diye. Main guess nahi karunga. Neeche direct search link hai.",
            results: [{
              title: "Open DuckDuckGo search",
              url: searchUrl,
              description: "Search this query directly in your browser.",
              source: "DuckDuckGo"
            }],
            provider: "Direct search fallback",
            live: false
          }, 200, request);
        }

        return json({
          answer,
          results,
          provider,
          live: true,
          query
        }, 200, request);
      }

      // STATIC WEBSITE ASSETS
      if (env.ASSETS) {
        return await env.ASSETS.fetch(request);
      }

      return json({ error: "Route not found" }, 404, request);

    } catch (error) {
      console.error("JARVIS Worker Error:", error);

      return json({
        error: "Internal server error",
        message: error?.message || "Unknown error"
      }, 500, request);
    }
  }
};

  
