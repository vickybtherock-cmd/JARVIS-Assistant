
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // AI chat endpoint
    if (url.pathname === "/api/chat" && request.method === "POST") {
      try {
        const body = await request.json();
const memories = Array.isArray(body.memories)
  ? body.memories
      .filter(item => typeof item === "string")
      .slice(0, 30)
  : [];
        const conversation = Array.isArray(body.conversation)
  ? body.conversation
      .filter(item =>
        (item.role === "user" || item.role === "assistant") &&
        typeof item.content === "string"
      )
      .slice(-20)
  : [];
        console.log("JARVIS HISTORY:", JSON.stringify(conversation));
console.log("CURRENT MESSAGE:", body.message);
        if (!body.message || typeof body.message !== "string") {
          return Response.json(
            { error: "Please enter a message." },
            { status: 400 }
          );
        }

        const result = await env.AI.run(
          "@cf/google/gemma-4-26b-a4b-it",
          {
            messages: [
              {
                
  role: "system",
  content: `You are JARVIS, a helpful personal AI assistant.
Reply in simple Hinglish or the language used by the user.
Keep normal answers short, usually 2-5 lines.
Use the user's saved memories when relevant.
Saved memories: ${JSON.stringify(memories)}

Conversation history is important. Use previous messages to answer follow-up questions accurately. Do not ignore them.`
},
              
     
            // Previous conversation history
              ...conversation,
{
  role: "user",
  content: body.message.slice(0, 4000)
}
            ]
          }
        );
return Response.json({
  reply: result.choices?.[0]?.message?.content || "No response received."
});
        
      } catch (error) {
  return Response.json(
    { error: String(error) },
    { status: 500 }
  );
      }
    }

    // Serve existing JARVIS website
    return env.ASSETS.fetch(request);
  }
};
