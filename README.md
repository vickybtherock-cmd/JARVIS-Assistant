# J.A.R.V.I.S. Assistant

A browser-based personal AI assistant running on Cloudflare Workers, D1, and Workers AI.

## Current capabilities

- Password and WebAuthn passkey authentication.
- AI chat with persistent D1-backed conversations, chronological latest-context retrieval, searchable chat archives, and deduplicated saved memories.
- Live web research for current-information queries using Bing and Google web RSS, plus news aggregation using Google News RSS, GDELT, and Bing News RSS. Search results retain original source links and expose provider diagnostics when sources fail.
- GPS-aware local-business searches for hotels, restaurants, hospitals, pharmacies, fuel stations, and other nearby services. Nearby searches require a fresh location fix; JARVIS does not silently substitute a guessed city.
- Natural-language map and directions commands in chat or voice (for example, “directions to Bengaluru airport”, “directions from Bengaluru to Mysuru”, and “show map of Cubbon Park”). These create Google Maps links; Google Maps supplies the live route, traffic, and navigation.
- Browser speech recognition, adaptive installed-voice selection, speech synthesis, and an experimental wake-word loop. Voice selection prefers Indian English for romanized Hinglish and Hindi voices for Devanagari text, with device-voice fallback.
- Phone and SMS hand-off links (the user confirms actions in the phone app).
- Camera capture / image upload with AI visual question answering using Cloudflare Workers AI Moondream 3.1.
- Text-to-image generation using Cloudflare Workers AI FLUX.1 schnell.

## Requirements

- Cloudflare Workers, D1, and Workers AI enabled.
- The `AI` and `DB` bindings configured in `wrangler.jsonc`.
- Worker secrets `JARVIS_PASSWORD` and `JARVIS_SESSION_SECRET`.
- HTTPS and browser permission for camera and microphone features.

Workers AI has a published Free Workers allocation of 10,000 Neurons per day. Availability and usage are subject to Cloudflare account/model limits; on the Free plan, requests can stop when the daily allocation is exhausted. No paid model or external AI API key is configured by this repository.

## Local checks

```bash
npm install
node --check worker.js
npm test
```

The GitHub Actions workflow runs the Worker syntax check and regression tests on pushes and pull requests to `v07-stability`.

## Deploying the test environment

After authenticating Wrangler with the correct Cloudflare account and confirming the test D1 database and AI binding:

```bash
npx wrangler deploy --env test
```

Set or update secrets only if they are not already configured:

```bash
npx wrangler secret put JARVIS_PASSWORD --env test
npx wrangler secret put JARVIS_SESSION_SECRET --env test
```

Production deployment is separate. Do not deploy this branch to production until the test Worker, login, D1 persistence, AI chat, vision, and image generation have been checked.

## Browser limitations

Google Maps handles route calculation, live traffic, and turn-by-turn navigation after the user opens a directions link; JARVIS does not calculate or guarantee live ETAs itself. The browser can request camera/microphone/location permission and open phone/SMS apps, but it cannot silently control arbitrary Android apps or guarantee a wake word while the screen is off. Those capabilities require a native Android companion app and device-level permissions/testing.
