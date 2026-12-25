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


import { parseNavigationIntent, buildGoogleMapsDirectionsUrl, buildGoogleMapsSearchUrl } from "../map-utils.js";

test("parses current-location directions commands", () => {
  assert.deepEqual(parseNavigationIntent("Hey JARVIS, directions to Bengaluru airport"), {
    type: "directions", origin: null, destination: "Bengaluru airport", useCurrentLocation: true
  });
  assert.equal(parseNavigationIntent("take me to MG Road").destination, "MG Road");
  assert.equal(parseNavigationIntent("how do I get to the railway station").destination, "the railway station");
});

test("parses explicit origin and destination directions", () => {
  assert.deepEqual(parseNavigationIntent("directions from Bengaluru to Mysuru"), {
    type: "directions", origin: "Bengaluru", destination: "Mysuru", useCurrentLocation: false
  });
});

test("parses map lookup commands without stealing unrelated chat", () => {
  assert.equal(parseNavigationIntent("show map of Cubbon Park").query, "Cubbon Park");
  assert.equal(parseNavigationIntent("show MG Road on map").query, "MG Road");
  assert.equal(parseNavigationIntent("explain how maps work"), null);
});

test("builds safe Google Maps URLs and defaults invalid travel modes", () => {
  const url = new URL(buildGoogleMapsDirectionsUrl("Bengaluru Airport", { latitude: 12.97, longitude: 77.59 }, "walking"));
  assert.equal(url.origin, "https://www.google.com");
  assert.equal(url.searchParams.get("destination"), "Bengaluru Airport");
  assert.equal(url.searchParams.get("origin"), "12.97,77.59");
  assert.equal(url.searchParams.get("travelmode"), "walking");
  const fallback = new URL(buildGoogleMapsDirectionsUrl("Mysuru", null, "teleport"));
  assert.equal(fallback.searchParams.get("travelmode"), "driving");
  assert.equal(new URL(buildGoogleMapsSearchUrl("Cubbon Park")).searchParams.get("query"), "Cubbon Park");
  assert.throws(() => buildGoogleMapsDirectionsUrl(" "));
});
