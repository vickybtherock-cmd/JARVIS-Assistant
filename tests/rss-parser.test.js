import test from "node:test";
import assert from "node:assert/strict";
import { decodeXml, rssTag, rssItems, validHttpUrl, parseRssSearchResults, normalizeSearchQuery } from "../worker.js";

test("reads RSS items with namespace prefixes and attributes", () => {
  const xml = `<?xml version="1.0"?><rss><channel>
    <news:item data-id="1">
      <news:title><![CDATA[AI &amp; India]]></news:title>
      <news:link>https://example.com/story</news:link>
      <news:source url="https://example.com">Example News</news:source>
    </news:item>
  </channel></rss>`;
  const items = rssItems(xml);
  assert.equal(items.length, 1);
  assert.equal(decodeXml(rssTag(items[0], "title")), "AI & India");
  assert.equal(decodeXml(rssTag(items[0], "link")), "https://example.com/story");
  assert.equal(decodeXml(rssTag(items[0], "source")), "Example News");
});

test("reads ordinary RSS item tags without namespaces", () => {
  const xml = "<rss><channel><item><title>Plain title</title><description>Some &amp; text</description></item></channel></rss>";
  const items = rssItems(xml);
  assert.equal(items.length, 1);
  assert.equal(decodeXml(rssTag(items[0], "title")), "Plain title");
  assert.equal(decodeXml(rssTag(items[0], "description")), "Some & text");
});

test("matches tag names case-insensitively and preserves inner text", () => {
  const item = "<ITEM><Title>Mixed Case</Title><PubDate>Thu, 24 Dec 2026 12:00:00 GMT</PubDate></ITEM>";
  assert.equal(rssItems(item).length, 1);
  assert.equal(rssTag(item, "title"), "Mixed Case");
  assert.equal(rssTag(item, "pubDate"), "Thu, 24 Dec 2026 12:00:00 GMT");
});

test("decodes XML entities and strips embedded HTML", () => {
  assert.equal(decodeXml("<![CDATA[<p>Tom &amp; Jerry &#39;news&#39;</p>]]>"), "Tom & Jerry 'news'");
  assert.equal(decodeXml("A &lt; B &gt; C &quot;ok&quot; &#x1F680;"), 'A < B > C "ok" 🚀');
});

test("rejects unsafe or non-HTTP article links", () => {
  assert.equal(validHttpUrl("https://example.com/article"), true);
  assert.equal(validHttpUrl("http://example.com/article"), true);
  assert.equal(validHttpUrl("javascript:alert(1)"), false);
  assert.equal(validHttpUrl("not a url"), false);
});

test("preserves escaped comparison symbols in ordinary text", () => {
  assert.equal(decodeXml("A &lt; B &gt; C"), "A < B > C");
  assert.equal(decodeXml("Use &amp;lt; literally"), "Use &lt; literally");
});

test("does not crash on invalid numeric XML character references", () => {
  assert.equal(decodeXml("bad &#99999999; and &#xD800; refs"), "bad &#99999999; and &#xD800; refs");
  assert.equal(decodeXml("valid &#65; and &#x1F680; refs"), "valid A and 🚀 refs");
});

test("parses general Bing web RSS results without requiring publication dates", () => {
  const xml = `<rss><channel>
    <item><title>Resort hotel near Bengaluru</title><link>https://example.com/resort</link><description>Hotel details</description></item>
    <item><title>Unsafe link</title><link>javascript:alert(1)</link><description>Ignore</description></item>
  </channel></rss>`;
  const results = parseRssSearchResults(xml);
  assert.equal(results.length, 1);
  assert.equal(results[0].title, "Resort hotel near Bengaluru");
  assert.equal(results[0].source, "Bing Web");
  assert.equal(results[0].published, null);
});

test("keeps numeric and near-me terms in normalized search queries", () => {
  assert.equal(normalizeSearchQuery("search 5 hotels near me under 5000"), "5 hotels near me under 5000");
});

test("parses Atom entries and href links for web search", () => {
  const xml = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom">
    <entry><title>Resort near Bengaluru</title><link rel="alternate" href="https://example.com/resort"/>
    <summary>Resort listing and details</summary><updated>2026-12-25T10:00:00Z</updated></entry>
  </feed>`;
  const results = parseRssSearchResults(xml, "Google Web");
  assert.equal(results.length, 1);
  assert.equal(results[0].title, "Resort near Bengaluru");
  assert.equal(results[0].url, "https://example.com/resort");
  assert.equal(results[0].description, "Resort listing and details");
  assert.equal(results[0].source, "Google Web");
});


test("prefers Atom alternate article links over self and enclosure links", () => {
  const xml = '<feed><entry><title>Actual article</title>' +
    '<link rel="self" href="https://example.com/feed/entry/42"/>' +
    '<link rel="enclosure" href="https://example.com/audio.mp3"/>' +
    '<link rel="alternate" type="text/html" href="https://example.com/article/42"/>' +
    '<summary>Article summary</summary></entry></feed>';
  const results = parseRssSearchResults(xml, "Google Web");
  assert.equal(results.length, 1);
  assert.equal(results[0].url, "https://example.com/article/42");
});
