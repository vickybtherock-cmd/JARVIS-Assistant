
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // AI chat endpoint
    if (url.pathname === "/api/chat" && request.method === "POST") {
      try {
        const body = await request.json();

        if (!body.message || typeof body.message !== "string") {
          return Response.json(
            { error: "Please enter a message." },
            { status: 400 }
          );
        }

        const result = await env.AI.run(
          "@cf/meta/llama-3.1-8b-instruct",
          {
            messages: [
              {
                role: "system",
                content: "You are JARVIS, a helpful personal AI assistant. Reply naturally in the language used by the user."
              },
              {
                role: "user",
                content: body.message.slice(0, 4000)
              }
            ]
          }
        );

        return Response.json({
          reply: result.response || "I could not generate a response."
        });
      } catch (error) {
        return Response.json(
          { error: "AI request failed. Check your AI binding and free quota." },
          { status: 500 }
        );
      }
    }

    // Serve existing JARVIS website
    return env.ASSETS.fetch(request);
  }
};
