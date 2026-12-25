import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const source=readFileSync(new URL("../app-launcher.js",import.meta.url),"utf8");
const context={module:{exports:{}},globalThis:{}};
vm.runInNewContext(source,context);
const launcher=context.module.exports;
test("recognizes English, Hindi and Hinglish launch commands",()=>{
 for(const command of ["open YouTube","Hey JARVIS, launch Instagram","WhatsApp kholo","Chrome khol do","Google Maps chalao","please open Play Store"])assert.ok(launcher.parseAppLaunchCommand(command),command);
});
test("normalizes nicknames and rejects unrelated requests",()=>{
 assert.equal(launcher.parseAppLaunchCommand("open Insta").id,"instagram");
 assert.equal(launcher.parseAppLaunchCommand("open YT").id,"youtube");
 assert.equal(launcher.parseAppLaunchCommand("tell me about Instagram"),null);
 assert.equal(launcher.parseAppLaunchCommand("open an unknown app"),null);
});
test("builds Android intent URLs with encoded fallback",()=>{
 const url=launcher.buildAndroidIntentUrl(launcher.parseAppLaunchCommand("open Instagram"));
 assert.match(url,/package=com\.instagram\.android/);
 assert.match(url,/S\.browser_fallback_url=https%3A%2F%2Fwww\.instagram\.com%2F/);
});
test("supports Android utilities and popular apps",()=>{
 for(const command of ["open Camera","open Settings","open Phone","open Gmail","open Telegram","open Spotify"])assert.ok(launcher.parseAppLaunchCommand(command),command);
});