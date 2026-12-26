(function (root) {
  "use strict";

  function languageIs(voice, expression) {
    return expression.test(String(voice && voice.lang || ""));
  }

  function chooseVoice(voices, mode, text) {
    const list = Array.isArray(voices) ? voices : [];
    if (!list.length) return null;

    const isHindiScript = /[\u0900-\u097F]/.test(String(text || ""));
    const preferences = mode === "hinglish" && isHindiScript
      ? [/^hi-IN$/i, /^hi(?:-|$)/i, /^en-IN$/i, /^en(?:-|$)/i]
      : mode === "hinglish"
        ? [/^en-IN$/i, /^en(?:-|$)/i, /^hi-IN$/i, /^hi(?:-|$)/i]
        : [/^en-IN$/i, /^en(?:-|$)/i];

    // Prefer voices whose installed names commonly identify a lower/male-style voice.
    // Browser voice metadata does not guarantee gender, so this is only a preference.
    const deepVoice = /\b(male|david|daniel|mark|guy|alex|aaron|fred|tom|rishi|james|george)\b/i;
    for (const language of preferences) {
      const matching = list.filter(voice => languageIs(voice, language));
      const preferred = matching.find(voice => deepVoice.test(String(voice.name || "")));
      if (preferred) return preferred;
      if (matching.length) return matching[0];
    }
    return list.find(voice => deepVoice.test(String(voice.name || ""))) || list[0] || null;
  }

  function describeVoice(voices, mode, text) {
    const list = Array.isArray(voices) ? voices : [];
    if (!list.length) return "Voice list is loading. JARVIS will use your device default voice.";

    const isHindiScript = mode === "hinglish" && /[\u0900-\u097F]/.test(String(text || ""));
    const preferred = isHindiScript
      ? list.find(v => /^hi(?:-|$)/i.test(String(v.lang || "")))
      : list.find(v => /^en-IN$/i.test(String(v.lang || ""))) ||
        list.find(v => /^en(?:-|$)/i.test(String(v.lang || "")));

    const selected = chooseVoice(list, mode, text);
    if (!selected) return "No speech voice is available on this device.";
    if (preferred) return (mode === "hinglish" ? "Hinglish" : "English") + " voice ready: " + preferred.name + ".";
    if (mode === "hinglish" && isHindiScript) {
      return "Hindi voice is not installed. Using available device voice: " + selected.name + ".";
    }
    if (mode === "hinglish") {
      return "Hindi voice is not installed. Using available English voice: " + selected.name + ".";
    }
    return "English voice is not installed. Using available device voice: " + selected.name + ".";
  }

  function splitSpeechText(value, maxLength = 180) {
    const limit = Math.max(40, Math.min(500, Number(maxLength) || 180));
    const source = String(value || "").replace(/\s+/g, " ").trim();
    if (!source) return [];
    const sentences = source.match(/[^.!?。！？]+[.!?。！？]*/g) || [source];
    const chunks = [];
    let current = "";
    function appendWords(sentence) {
      const words = sentence.split(/\s+/).filter(Boolean);
      let part = "";
      for (const word of words) {
        const candidate = part ? part + " " + word : word;
        if (candidate.length > limit && part) { chunks.push(part); part = word; }
        else part = candidate;
      }
      return part;
    }
    for (const sentence of sentences) {
      const clean = sentence.trim();
      if (!clean) continue;
      if (clean.length > limit) {
        if (current) { chunks.push(current); current = ""; }
        const remainder = appendWords(clean);
        if (remainder) current = remainder;
        continue;
      }
      const candidate = current ? current + " " + clean : clean;
      if (candidate.length > limit && current) { chunks.push(current); current = clean; }
      else current = candidate;
    }
    if (current) chunks.push(current);
    return chunks;
  }

  root.JarvisVoiceEngine = Object.freeze({ chooseVoice, describeVoice, splitSpeechText });
})(typeof window !== "undefined" ? window : globalThis);
