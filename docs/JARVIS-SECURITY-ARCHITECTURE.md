# JARVIS Secure Intelligence Architecture

Status: architecture baseline; implementation is staged and must be verified feature by feature.
Target branch: v07-stability
Cost constraint: use the existing Cloudflare Worker, D1, WebAuthn/passkeys and browser capabilities; no paid API or subscription dependency without explicit owner approval.

## Core identities

- JARVIS Core: primary conversational assistant and policy coordinator.
- VISION Core: camera/image interpretation only while the user explicitly starts a camera or upload action.
- F.R.I.D.A.Y. Core: secondary health checks, diagnostics, backup verification and recovery guidance. It does not silently take over accounts or devices.
- ULTRON Defense: defensive detection and containment only: suspicious authentication patterns, brute-force attempts, unexpected device commands, replay attempts and abnormal request rates. No autonomous offensive actions, propagation, credential collection or self-replication.

These are logical roles, not separate privileged identities. Each service must receive only the minimum permissions it needs.

## Security objectives

1. Identity: passkeys/WebAuthn as the preferred sign-in method; short-lived, revocable sessions; re-authentication for sensitive actions.
2. Device trust: per-device identity, per-device permission scopes, revocation, expiry, last-seen monitoring and explicit target-side approval.
3. Transport and secrets: HTTPS only; secrets remain in Cloudflare secrets, never source files, browser storage, logs or AI prompts.
4. Data: minimize stored personal data; encrypt sensitive application data before persistence where key management is available; never claim D1-at-rest encryption is application-level encryption.
5. Abuse resistance: rate limits for login, pairing, command submission and verification; one-time expiring challenges; replay protection; strict input validation.
6. Monitoring: security event records with redaction; alert on repeated failures, unusual pairing, command abuse and session anomalies.
7. Containment: revoke sessions and device tokens, pause remote commands, require passkey re-authentication and preserve a redacted audit trail.
8. Recovery: tested backups, restore drills, schema migration checks and a documented owner-controlled recovery path.
9. Safety: calls, messages, payments, purchases, account changes, permission grants, destructive actions and remote device actions require explicit confirmation. No hidden microphone/camera monitoring or silent Android control.

## Required security gates

- Every protected API route must authenticate the owner or the exact paired device that owns the requested action.
- CORS is not authentication. Requests without an allowed Origin must not gain access merely because the request URL is same-origin.
- State-changing requests must use appropriate CSRF protection and strict origin checks.
- Device command records must bind source, target, command type, payload, expiry and response to authenticated identities; reject expired, replayed, unknown and unauthorized commands.
- Do not expose detailed health, device inventory, diagnostics or security events to unauthenticated clients.
- Never log raw session tokens, pairing codes, passkey challenges, passwords, API secrets or full sensitive payloads.
- Security events are evidence, not proof that a device is compromised. Avoid automatic destructive response; containment must be reversible and auditable.

## Delivery sequence

### Phase 1 — Security audit and regression tests
Review every route for authentication, authorization, origin/CSRF handling, input limits, rate limiting, secret handling and data exposure. Add tests for unauthenticated access, cross-device access, replay, expiry and malformed input before changing behavior.

### Phase 2 — Identity and session hardening
Harden passkey challenge lifecycle, session rotation/revocation, cookie policy, CSRF protections, owner re-authentication and recovery procedures.

### Phase 3 — Device trust and command safety
Introduce per-device permission scopes, target binding, command idempotency/replay protection, rate limits, approval expiry and a global remote-command kill switch.

### Phase 4 — ULTRON Defense monitoring
Add redacted security events, anomaly rules, owner-visible alerts, temporary throttling and reversible lockdown. No self-propagation or offensive countermeasures.

### Phase 5 — F.R.I.D.A.Y. reliability and recovery
Add health monitoring, backup verification, restore tests and recovery status. Keep backups encrypted and access restricted.

### Phase 6 — VISION privacy and access controls
Enforce explicit camera activation, visible capture state, minimal retention and user-controlled deletion. Vision output remains untrusted observations.

### Phase 7 — Security dashboard and final verification
Show security posture, recent redacted events, trusted devices, active sessions, permissions and recovery readiness. Report only controls that are actually implemented and tested.

## Honest security statement

No web application, phone or cloud service can be guaranteed unhackable. The goal is layered defense, least privilege, early detection, limited blast radius, fast revocation and tested recovery. A green CI/deploy check does not prove a system is penetration-tested or secure against every attacker.
