import test from "node:test";
import assert from "node:assert/strict";
import { isLocalSearchIntent, hasExplicitPlaceQualifier, requiresNearbyLocation, isCurrentInfoSearchIntent } from "../worker.js";

test("recognizes common local business searches", () => {
  for (const query of ["hotels", "best restaurants", "pharmacy near me", "petrol pumps", "dentist nearby"]) {
    assert.equal(isLocalSearchIntent(query), true, query);
  }
  assert.equal(isLocalSearchIntent("latest AI research"), false);
});

test("requires GPS for local searches without an explicit place", () => {
  assert.equal(requiresNearbyLocation("hotels"), true);
  assert.equal(requiresNearbyLocation("restaurants near me"), true);
  assert.equal(requiresNearbyLocation("hospitals nearby"), true);
  assert.equal(requiresNearbyLocation("hotels in Bengaluru"), false);
  assert.equal(requiresNearbyLocation("restaurants near MG Road"), false);
});

test("does not mistake vague relative location phrases for explicit places", () => {
  for (const query of ["hotels near me", "cafes nearby", "shops around me", "pharmacy in my area"]) {
    assert.equal(hasExplicitPlaceQualifier(query), false, query);
  }
});


test("routes current information questions to live web research, not news-only feeds", () => {
 for (const query of ["current weather in Bengaluru", "gold price today", "latest Android version", "traffic right now"]) assert.equal(isCurrentInfoSearchIntent(query), true, query);
 assert.equal(isCurrentInfoSearchIntent("latest technology news"), false);
 assert.equal(isCurrentInfoSearchIntent("explain photosynthesis"), false);
});
