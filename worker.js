
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const headers = { "Content-Type": "application/json" };

    const json = (data, status = 200, extra = {}) =>
      new Response(JSON.stringify(data), {
        status,
        headers: { ...headers, ...extra }
      });

    const cookieName = "jarvis_session";
    const owner = "owner";
    const maxAge = 7 * 24 * 60 * 60;

    function getCookie(req, name) {
      const cookies = req.headers.get("Cookie") || "";
      const item = cookies.split(";").map(x => x.trim())
        .find(x => x.startsWith(name + "="));
      return item ? item.slice(name.length + 1) : null;
    }

    function makeToken() {
      const bytes = new Uint8Array(32);
      crypto.getRandomValues(bytes);
      return btoa(String.fromCharCode(...bytes))
        .replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
    }

    async function hashToken(token) {
      const data = new TextEncoder().encode(
        env.JARVIS_SESSION_SECRET + ":" + token
      );
      const digest = await crypto.subtle.digest("SHA-256", data);
      return Array.from(new Uint8Array(digest))
        .map(b => b.toString(16).padStart(2, "0")).join("");
    }

    async function authenticate(req) {
      const token = getCookie(req, cookieName);
      if (!token || !env.JARVIS_SESSION_SECRET || !env.DB) return false;

      const hash = await hashToken(token);
      const session = await env.DB.prepare(
        "SELECT id FROM sessions WHERE token_hash = ? AND CAST(expires_at AS INTEGER) > ? LIMIT 1"
      ).bind(hash, Math.floor(Date.now() / 1000)).first();

      return session ? hash : false;
    }

    const clearCookie =
      `${cookieName}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`;

    try {
      if (url.pathname.startsWith("/api/")) {
        if (!env.DB) return json({ error: "Database not configured." }, 500);

        // LOGIN
        if (url.pathname === "/api/login" && request.method === "POST") {
          const body = await request.json();

          if (!env.JARVIS_PASSWORD || !env.JARVIS_SESSION_SECRET) {
            return json({ error: "Login secrets are not configured." }, 500);
          }

          if (
            typeof body.password !== "string" ||
            body.password.length > 200 ||
            body.password !== env.JARVIS_PASSWORD
          ) {
            return json({ error: "Incorrect password." }, 401);
          }

          const token = makeToken();
          const hash = await hashToken(token);
          const expires = Math.floor(Date.now() / 1000) + maxAge;

          await env.DB.prepare(
            "INSERT INTO sessions (token_hash, expires_at) VALUES (?, ?)"
          ).bind(hash, String(expires)).run();

          return json(
            { success: true },
            200,
            {
              "Set-Cookie":
                `${cookieName}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`
            }
          );
        }

        // CHECK LOGIN
        if (url.pathname === "/api/me" && request.method === "GET") {
          const auth = await authenticate(request);
          return json({ authenticated: !!auth });
        }

        // LOGOUT
        if (url.pathname === "/api/logout" && request.method === "POST") {
          const auth = await authenticate(request);
          if (auth) {
            await env.DB.prepare(
              "DELETE FROM sessions WHERE token_hash = ?"
            ).bind(auth).run();
          }
          return json({ success: true }, 200, {
            "Set-Cookie": clearCookie
          });
        }

        // ALL OTHER API ROUTES REQUIRE LOGIN
        const auth = await authenticate(request);
        if (!auth) return json({ error: "Please login first." }, 401);

        // CHAT + PERMANENT HISTORY
        if (url.pathname === "/api/chat" && request.method === "POST") {
          const body = await request.json();
          const message = typeof body.message === "string"
            ? body.message.trim().slice(0, 4000) : "";

          if (!message) {
            return json({ error: "Please enter a message." }, 400);
          }

          await env.DB.prepare(
            "INSERT INTO conversations (role, content, session_id) VALUES (?, ?, ?)"
          ).bind("user", message, owner).run();

          const history = await env.DB.prepare(
            "SELECT role, content FROM conversations WHERE session_id = ? ORDER BY id DESC LIMIT 20"
          ).bind(owner).all();

          const conversation = (history.results || []).reverse();

          const saved = await env.DB.prepare(
            "SELECT content, category FROM memories ORDER BY updated_at DESC LIMIT 30"
          ).all();

          const memoryText = (saved.results || [])
            .map(m => `[${m.category}] ${m.content}`).join("\n");

          const result = await env.AI.run(
            "@cf/google/gemma-4-26b-a4b-it",
            {
              messages: [
                {
                  role: "system",
                  content: `You are JARVIS, a helpful personal AI assistant.
Reply in simple Hinglish or the language used by the user.
Keep normal answers short, usually 2-5 lines.
Use the saved memories when relevant.
Never invent personal memories.
Saved memories:
${memoryText || "No saved memories yet."}
Use conversation history to understand follow-up questions.`
                },
                ...conversation
              ]
            }
          );

          const reply = result.choices?.[0]?.message?.content ||
            "No response received.";

          await env.DB.prepare(
            "INSERT INTO conversations (role, content, session_id) VALUES (?, ?, ?)"
          ).bind("assistant", reply, owner).run();

          return json({ reply });
        }

        // SEARCH / READ CHAT ARCHIVE
        if (url.pathname === "/api/history" && request.method === "GET") {
          const q = (url.searchParams.get("q") || "").trim().slice(0, 150);
          let result;

          if (q) {
            result = await env.DB.prepare(
              "SELECT id, role, content, created_at FROM conversations WHERE session_id = ? AND content LIKE ? ORDER BY id DESC LIMIT 50"
            ).bind(owner, `%${q}%`).all();
          } else {
            result = await env.DB.prepare(
              "SELECT id, role, content, created_at FROM conversations WHERE session_id = ? ORDER BY id DESC LIMIT 50"
            ).bind(owner).all();
          }

          return json({ conversations: result.results || [] });
        }

        // READ SAVED MEMORIES
        if (url.pathname === "/api/memories" && request.method === "GET") {
          const result = await env.DB.prepare(
            "SELECT id, content, category, created_at, updated_at FROM memories ORDER BY updated_at DESC"
          ).all();

          return json({ memories: result.results || [] });
        }

        // SAVE A MEMORY
        if (url.pathname === "/api/memories" && request.method === "POST") {
          const body = await request.json();
          const content = typeof body.content === "string"
            ? body.content.trim().slice(0, 2000) : "";
          const category = typeof body.category === "string"
            ? body.category.trim().slice(0, 50) : "general";

          if (!content) return json({ error: "Memory cannot be empty." }, 400);

          await env.DB.prepare(
            "INSERT INTO memories (content, category) VALUES (?, ?)"
          ).bind(content, category || "general").run();

          return json({ success: true });
        }

        // DELETE A MEMORY
        if (url.pathname === "/api/memories" && request.method === "DELETE") {
          const id = Number(url.searchParams.get("id"));
          if (!Number.isSafeInteger(id) || id < 1) {
            return json({ error: "Invalid memory ID." }, 400);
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
      console.error("JARVIS ERROR:", error);
      return json({ error: "Server error. Please try again." }, 500);
    }
  }
};
