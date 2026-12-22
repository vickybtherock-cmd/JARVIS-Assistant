export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/chat" && request.method === "POST") {
      try {
        const body = await request.json();
        const message = body.message;

        if (!message || typeof message !== "string") {
          return Response.json({ error: "Please enter a message." }, { status: 400 });
        }

        const memories = Array.isArray(body.memories)
          ? body.memories.filter(item => typeof item === "string").slice(0, 30)
          : [];

        // Save current user message
        await env.DB.prepare(
          "INSERT INTO conversations (role, content) VALUES (?, ?)"
        ).bind("user", message.slice(0, 4000)).run();

        // Retrieve recent conversation history
        const history = await env.DB.prepare(
          "SELECT role, content FROM conversations ORDER BY id DESC LIMIT 20"
        ).all();

        const conversation = (history.results || []).reverse();

        const result = await env.AI.run(
          "@cf/google/gemma-4-26b-a4b-it",
          {
            messages: [
              {
                role: "system",
                content: `You are JARVIS, a helpful personal AI assistant.
Reply in simple Hinglish or the language used by the user.
Keep normal answers short, usually 2-5 lines.
Use saved memories and conversation history.
Saved memories: ${JSON.stringify(memories)}
Use previous conversations to answer accurately.`
              },
              ...conversation
            ]
          }
        );

        const reply = result.choices?.[0]?.message?.content || "No response received.";

        // Save assistant reply
        await env.DB.prepare(
          "INSERT INTO conversations (role, content) VALUES (?, ?)"
        ).bind("assistant", reply).run();

        return Response.json({ reply });

      } catch (error) {
        return Response.json({ error: String(error) }, { status: 500 });
      }
    }

    return env.ASSETS.fetch(request);
  }
};
