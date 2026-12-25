import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../voice-engine.js", import.meta.url), "utf8");
const browser = { window: {} };
vm.runInNewContext(source, browser);
const engine = browser.window.JarvisVoiceEngine;

test("Hinglish written in Latin script prefers Indian English voice", () => {
  const voices = [
    { name: "US English", lang: "en-US" },
    { name: "Hindi India", lang: "hi-IN" },
    { name: "Indian English", lang: "en-IN" }
  ];
  assert.equal(engine.chooseVoice(voices, "hinglish", "Namaste, how are you?").name, "Indian English");
});

test("Hindi-script output prefers an installed Hindi voice", () => {
  const voices = [
    { name: "Indian English", lang: "en-IN" },
    { name: "Hindi India", lang: "hi-IN" }
  ];
  assert.equal(engine.chooseVoice(voices, "hinglish", "नमस्ते, मैं जार्विस हूँ").name, "Hindi India");
});

test("missing Hindi voice falls back without returning no voice", () => {
  const voices = [{ name: "US English", lang: "en-US" }];
  assert.equal(engine.chooseVoice(voices, "hinglish", "Namaste, main JARVIS hoon.").name, "US English");
  assert.match(engine.describeVoice(voices, "hinglish", "Namaste"), /Using available English voice/);
});

test("English mode falls back to any installed device voice", () => {
  const voices = [{ name: "French voice", lang: "fr-FR" }];
  assert.equal(engine.chooseVoice(voices, "english", "Hello").name, "French voice");
  assert.match(engine.describeVoice(voices, "english", "Hello"), /Using available device voice/);
});

test("empty voice list waits for browser voices instead of reporting a broken selection", () => {
  assert.equal(engine.chooseVoice([], "english", "Hello"), null);
  assert.match(engine.describeVoice([], "english", "Hello"), /Voice list is loading/);
});
