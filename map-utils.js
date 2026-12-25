const MAP_MODES = new Set(["driving", "walking", "bicycling", "transit"]);

export function parseNavigationIntent(input) {
  let text = String(input || "").trim()
    .replace(/^(?:(?:hey\s+)?jarvis[,\s]*)/i, "")
    .replace(/^(?:please\s+)/i, "")
    .trim();

  const fromTo = text.match(/^(?:give me\s+)?(?:directions?|route)\s+from\s+(.+?)\s+to\s+(.+)$/i);
  if (fromTo) return { type: "directions", origin: fromTo[1].trim(), destination: fromTo[2].trim(), useCurrentLocation: false };

  const patterns = [
    /^(?:directions?|route|navigate|navigation)\s+(?:me\s+)?(?:to|for)\s+(.+)$/i,
    /^(?:take|guide)\s+me\s+to\s+(.+)$/i,
    /^how\s+do\s+i\s+get\s+to\s+(.+)$/i,
    /^how\s+to\s+reach\s+(.+)$/i,
    /^show\s+(?:me\s+)?(?:the\s+)?route\s+to\s+(.+)$/i
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1].trim()) return { type: "directions", origin: null, destination: match[1].trim(), useCurrentLocation: true };
  }

  const mapPatterns = [
    /^(?:show\s+)?(?:me\s+)?(?:the\s+)?map\s+of\s+(.+)$/i,
    /^show\s+(.+?)\s+on\s+(?:the\s+)?map$/i,
    /^(?:search|find)\s+(.+?)\s+on\s+(?:google\s+)?maps$/i
  ];
  for (const pattern of mapPatterns) {
    const match = text.match(pattern);
    if (match && match[1].trim()) return { type: "map", query: match[1].trim() };
  }
  return null;
}

export function buildGoogleMapsDirectionsUrl(destination, origin = null, mode = "driving") {
  const target = String(destination || "").trim();
  if (!target) throw new Error("A destination is required.");
  const url = new URL("https://www.google.com/maps/dir/");
  url.searchParams.set("api", "1");
  url.searchParams.set("destination", target);
  url.searchParams.set("travelmode", MAP_MODES.has(mode) ? mode : "driving");
  if (origin && typeof origin === "object" &&
      Number.isFinite(Number(origin.latitude)) && Number.isFinite(Number(origin.longitude))) {
    url.searchParams.set("origin", Number(origin.latitude) + "," + Number(origin.longitude));
  } else if (typeof origin === "string" && origin.trim()) {
    url.searchParams.set("origin", origin.trim());
  }
  return url.toString();
}

export function buildGoogleMapsSearchUrl(query) {
  const value = String(query || "").trim();
  if (!value) throw new Error("A map search query is required.");
  const url = new URL("https://www.google.com/maps/search/");
  url.searchParams.set("api", "1");
  url.searchParams.set("query", value);
  return url.toString();
}
