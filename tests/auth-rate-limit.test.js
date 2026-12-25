import test from "node:test";
import assert from "node:assert/strict";
import { isLoginRateLimited, isSessionExpired } from "../worker.js";

test("allows first login attempt and attempts below the limit", () => {
  assert.equal(isLoginRateLimited(null, 1000), false);
  assert.equal(isLoginRateLimited({ attempts: 4, window_started: 500 }, 1000), false);
});

test("blocks the sixth password attempt inside the 15 minute window", () => {
  assert.equal(isLoginRateLimited({ attempts: 5, window_started: 500 }, 1000), true);
});

test("resets the limit after 15 minutes and rejects invalid timestamps", () => {
  assert.equal(isLoginRateLimited({ attempts: 5, window_started: 100 }, 1000), false);
  assert.equal(isLoginRateLimited({ attempts: "bad", window_started: 100 }, 200), false);
  assert.equal(isLoginRateLimited({ attempts: 5, window_started: 300 }, 200), false);
});


test("sessions expire at the exact expiry second", () => {
  assert.equal(isSessionExpired(1000, 999), false);
  assert.equal(isSessionExpired(1000, 1000), true);
  assert.equal(isSessionExpired(1000, 1001), true);
});

test("invalid session expiry values fail closed", () => {
  for (const value of [null, undefined, "invalid", NaN, Infinity]) {
    assert.equal(isSessionExpired(value, 1000), true);
  }
});
