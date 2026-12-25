# JARVIS Android Companion (prototype)

This is the native Android device-control companion for the existing Cloudflare JARVIS brain.

## Current prototype features
- One-shot speech recognition (tap to talk).
- Launch an installed app by name.
- Resolve a contact and open the phone dialer (the user confirms the call).
- Resolve a contact and open the SMS composer (the user reviews and sends).
- Optional notification announcements using Android Notification Access.
- WhatsApp quick-reply support is OFF by default and restricted to explicitly allowlisted sender names.

## Open in Android Studio
Open the `android/` folder. Use JDK 17 and Android SDK 35. Let Android Studio install the matching Gradle distribution if prompted.

## Permissions
- Microphone: speech commands.
- Contacts: find a named contact.
- Notification access: read/announce notifications and use supported notification reply actions.
- No direct-call permission and no SMS-send permission are requested; Android's dialer and message composer remain the final confirmation step.

## Important limits
- This prototype uses tap-to-talk, not an always-on or screen-off wake word.
- Notification access is powerful. Enable it only after reviewing Android's system warning.
- WhatsApp auto-reply is disabled by default. The sample reply is fixed, and only works when WhatsApp exposes a compatible notification reply action. Add sender names to the allowlist in app settings before enabling; the settings UI is not yet implemented in this prototype.
- This app does not read message history or send arbitrary messages silently.
- The Android companion is not yet connected to the Cloudflare AI chat API. AI-composed SMS and context-aware WhatsApp replies are a later integration step.
