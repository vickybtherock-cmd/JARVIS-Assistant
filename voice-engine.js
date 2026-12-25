(function (root) {
  "use strict";

  function languageIs(voice, expression) {
    return expression.test(String(voice && voice.lang || ""));
  }

  function chooseVoice(voices, mode, text) {
    const list = Array.isArray(voices) ? voices : [];
    if (!list.length) return null;

    const isHindiScript = /[\\u0900-\\u097F]/.test(String(text || ""));
    const preferences = mode === "hinglish" && isHindiScript
      ? [/^hi-IN$/i, /^hi(?:-|$)/i, /^en-IN$/i, /^en(?:-|$)/i]
      : mode === "hinglish"
        ? [/^en-IN$/i, /^en(?:-|$)/i, /^hi-IN$/i, /^hi(?:-|$)/i]
        : [/^en-IN$/i, /^en(?:-|$)/i];

    for (const language of preferences) {
      const match = list.find(voice => languageIs(voice, language));
      if (match) return match;
    }
    return list[0] || null;
  }

  function describeVoice(voices, mode, text) {
    const list = Array.isArray(voices) ? voices : [];
    if (!list.length) return "Voice list is loading. JARVIS will use your device default voice.";

    const isHindiScript = mode === "hinglish" && /[\\u0900-\\u097F]/.test(String(text || ""));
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

  root.JarvisVoiceEngine = Object.freeze({ chooseVoice, describeVoice });
})(typeof window !== "undefined" ? window : globalThis);
