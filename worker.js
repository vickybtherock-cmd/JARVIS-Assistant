// JARVIS production deployment refresh
// JARVIS smart memory update
const SESSION_SECONDS = 60 * 60 * 24 * 365;
const encoder = new TextEncoder();

async function hashToken(token, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(token)
  );

  return Array.from(new Uint8Array(signature))
    .map(b => b.toString(16).padStart(2, "0"))
    .join("");
}

function json(data, status = 200, headers = {}) {
  return Response.json(data, { status, headers });
}

function getCookie(request, name) {
  const cookie = request.headers.get("Cookie") || "";
  const item = cookie.split(";").map(v => v.trim())
    .find(v => v.startsWith(name + "="));
  return item ? item.substring(name.length + 1) : null;
}

async function authenticate(request, env) {
  const token = getCookie(request, "jarvis_session");
  if (!token || !env.JARVIS_SESSION_SECRET) return null;

  const hash = await hashToken(token, env.JARVIS_SESSION_SECRET);
  const now = Math.floor(Date.now() / 1000);

  const session = await env.DB.prepare(
    "SELECT id FROM sessions WHERE token_hash = ? AND CAST(expires_at AS INTEGER) > ?"
  ).bind(hash, now).first();

  return session ? hash : null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    try {
      if (path === "/api/login" && method === "POST") {
        const body = await request.json();
console.log("JARVIS secret check:", {
  passwordExists: Boolean(env.JARVIS_PASSWORD),
  sessionSecretExists: Boolean(env.JARVIS_SESSION_SECRET)
});
        if (!env.JARVIS_PASSWORD || !env.JARVIS_SESSION_SECRET) {
          return json({ error: "Login secrets are not configured." }, 500);
        }

        if (body.password !== env.JARVIS_PASSWORD) {
          return json({ error: "Incorrect password." }, 401);
        }

        const token = crypto.randomUUID() + crypto.randomUUID();
        const hash = await hashToken(token, env.JARVIS_SESSION_SECRET);
        const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;

        await env.DB.prepare(
          "INSERT INTO sessions (token_hash, expires_at) VALUES (?, ?)"
        ).bind(hash, String(expires)).run();

        return json(
          { success: true, message: "Login successful." },
          200,
          {
            "Set-Cookie":
              `jarvis_session=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${SESSION_SECONDS}`
          }
        );
      }

      if (path === "/api/me" && method === "GET") {
        const hash = await authenticate(request, env);
        return json({ authenticated: !!hash });
      }

      if (path.startsWith("/api/")) {
        const hash = await authenticate(request, env);

        if (!hash) {
          return json({ error: "Please login again." }, 401);
        }

        if (path === "/api/health" && method === "GET") {
          const checks = {
            database: false,
            memory: false,
            history: false,
            ai: false
          };

          try {
            await env.DB.prepare("SELECT 1 AS ok").first();
            checks.database = true;
          } catch (e) {
            console.error("Database check:", e);
          }

          try {
            await env.DB.prepare(
              "SELECT COUNT(*) AS total FROM memories"
            ).first();
            checks.memory = true;
          } catch (e) {
            console.error("Memory check:", e);
          }

          try {
            await env.DB.prepare(
              "SELECT COUNT(*) AS total FROM conversations"
            ).first();
            checks.history = true;
          } catch (e) {
            console.error("History check:", e);
          }

          try {
            const test = await env.AI.run(
              "@cf/google/gemma-4-26b-a4b-it",
              {
                messages: [
                  {
                    role: "user",
                    content: "Reply with OK only."
                  }
                ],
                max_tokens: 10
              }
            );

      checks.ai = true;
          } catch (e) {
            console.error("AI check:", e);
          }

          const online = Object.values(checks).every(Boolean);

          return json({
            online,
            checks,
            message: online
              ? "All systems operational."
              : "Some systems need attention."
          });
        }

                if (path === "/api/search" && method === "POST") {
          if (!env.FIRECRAWL_API_KEY) {
            return json({
              error: "Search API key is not configured."
            }, 503);
          }

          let body;

          try {
            body = await request.json();
          } catch (e) {
            return json({ error: "Invalid JSON body." }, 400);
          }

          const query = body.query;

          if (
            typeof query !== "string" ||
            query.trim().length < 2 ||
            query.trim().length > 200
          ) {
            return json({
              error: "Query must be between 2 and 200 characters."
            }, 400);
          }

          try {
            const response = await fetch(
              "https://api.firecrawl.dev/v2/search",
              {
                method: "POST",
                headers: {
                  "Authorization": `Bearer ${env.FIRECRAWL_API_KEY}`,
                  "Content-Type": "application/json"
                },
                body: JSON.stringify({
                  query: query.trim(),
                  limit: 5
                })
              }
            );

            const result = await response.json();

            if (!response.ok) {
              console.error("Firecrawl error:", response.status);
              return json({
                error: "Web search provider failed."
              }, 502);
            }

            const results = result.data?.web || [];

            return json({
              success: true,
              query: query.trim(),
              results: results.slice(0, 5).map(item => ({
                title: item.title || "",
                url: item.url || "",
                description: item.description || ""
              }))
            });

          } catch (e) {
            console.error("Search error:", e);
            return json({
              error: "Unable to complete web search."
            }, 502);
          }
        }
        if (path === "/api/logout" && method === "POST") {
          await env.DB.prepare(
            "DELETE FROM sessions WHERE token_hash = ?"
          ).bind(hash).run();

          return json(
            { success: true },
            200,
            {
              "Set-Cookie":
                "jarvis_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0"
            }
          );
        }

        if (path === "/api/chat" && method === "POST") {
          const body = await request.json();
          const message = body.message;
   // Smart Memory: duplicate protection
const memoryMatch = message.match(
  /^(?:please\s+)?(?:save|remember|store)\s+(?:this|that|the following)(?:\s+as)?\s+(?:a\s+)?(?:permanent\s+)?memory\s*:\s*([\s\S]+)$/i
);

if (memoryMatch) {
  const memoryContent = memoryMatch[1].trim();

  if (!memoryContent) {
    return json({ error: "Memory content is empty." }, 400);
  }

  const existing = await env.DB.prepare(
    "SELECT id FROM memories WHERE lower(trim(content)) = lower(trim(?)) LIMIT 1"
  ).bind(memoryContent).first();

  if (existing) {
    return json({
      reply: "Boss, this information is already saved in my permanent memory.",
      memory_saved: true,
      already_exists: true
    });
  }

  const saved = await env.DB.prepare(
    "INSERT INTO memories (content, category) VALUES (?, ?)"
  ).bind(memoryContent.slice(0, 4000), "general").run();

  if (!saved.success) {
    return json({ error: "Memory save failed." }, 500);
  }

  return json({
    reply: "Done, Boss! Information saved in permanent memory.",
    memory_saved: true
  });
}

          if (!message || typeof message !== "string") {
            return json({ error: "Please enter a message." }, 400);
          }

          await env.DB.prepare(
            "INSERT INTO conversations (role, content, session_id) VALUES (?, ?, ?)"
          ).bind("user", message.slice(0, 4000), "owner").run();

          const history = await env.DB.prepare(
            "SELECT role, content FROM conversations WHERE session_id = ? ORDER BY id DESC LIMIT 20"
          ).bind("owner").all();

          const memories = await env.DB.prepare(
            "SELECT content, category FROM memories ORDER BY updated_at DESC LIMIT 30"
          ).all();

          const conversation = (history.results || []).reverse();

          const result = await env.AI.run(
            "@cf/google/gemma-4-26b-a4b-it",
            {
              messages: [
                {
                  role: "system",
                  content:
                    `You are JARVIS, a helpful personal AI assistant.
Reply in simple Hinglish or the user's language.
Keep normal answers short, usually 2-5 lines.
Use these saved memories and previous conversations.
Saved memories: ${JSON.stringify(memories.results || [])}`
                },
                ...conversation
              ]
            }
          );

          const reply =
            result.choices?.[0]?.message?.content ||
            result.response ||
            "No response received.";

          await env.DB.prepare(
            "INSERT INTO conversations (role, content, session_id) VALUES (?, ?, ?)"
          ).bind("assistant", String(reply), "owner").run();

          return json({ reply });
        }

        if (path === "/api/history" && method === "GET") {
          const q = url.searchParams.get("q");

          const result = q
            ? await env.DB.prepare(
                "SELECT id, role, content, created_at FROM conversations WHERE session_id = ? AND content LIKE ? ORDER BY id DESC LIMIT 50"
              ).bind("owner", `%${q.slice(0, 100)}%`).all()
            : await env.DB.prepare(
                "SELECT id, role, content, created_at FROM conversations WHERE session_id = ? ORDER BY id DESC LIMIT 50"
              ).bind("owner").all();

          return json({ history: result.results || [] });
        }

        if (path === "/api/memories" && method === "GET") {
          const result = await env.DB.prepare(
            "SELECT id, content, category, created_at FROM memories ORDER BY id DESC"
          ).all();

          return json({ memories: result.results || [] });
        }

        if (path === "/api/memories" && method === "POST") {
          const body = await request.json();

          if (!body.content || typeof body.content !== "string") {
            return json({ error: "Memory content required." }, 400);
          }

          await env.DB.prepare(
            "INSERT INTO memories (content, category) VALUES (?, ?)"
          ).bind(
            body.content.slice(0, 4000),
            String(body.category || "general").slice(0, 100)
          ).run();

          return json({ success: true });
        }

        if (path === "/api/memories" && method === "DELETE") {
          const id = Number(url.searchParams.get("id"));

          if (!Number.isInteger(id) || id <= 0) {
            return json({ error: "Valid memory ID required." }, 400);
          }

          await env.DB.prepare(
            "DELETE FROM memories WHERE id = ?"
          ).bind(id).run();

          return json({ success: true });
        }

        return json({ error: "API endpoint not found." }, 404);
      }

      return env.ASSETS.fetch(request);

    } catch (error) {
      console.error("JARVIS error:", error);
      return json({ error: "Server error: " + String(error) }, 500);
    }
  }
};
