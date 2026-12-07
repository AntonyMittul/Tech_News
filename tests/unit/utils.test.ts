import { afterEach, describe, expect, it, vi } from "vitest";

import { canonicalizeUrl, clampLimit, decodeHtmlEntities, extractOgImage, fingerprintArticle, isValidImageUrl, publisherFromUrl, stripHtml } from "@/lib/ingestion/utils";

afterEach(() => vi.restoreAllMocks());

describe("ingestion utilities", () => {
  it("canonicalizes tracking parameters and fragments", () => {
    expect(canonicalizeUrl("https://example.com/story?utm_source=rss&id=7#comments")).toBe("https://example.com/story?id=7");
  });

  it("creates the same fingerprint for equivalent URLs", () => {
    expect(fingerprintArticle("A headline", "https://example.com/a?utm_medium=email")).toBe(
      fingerprintArticle(" a headline ", "https://example.com/a"),
    );
  });

  it("strips markup and decodes entities", () => {
    expect(stripHtml("<p>AI &amp; data</p>")).toBe("AI & data");
    expect(decodeHtmlEntities("&#x41;&#65; &quot;ok&quot;")).toBe('AA "ok"');
  });

  it("clamps provider limits", () => {
    expect(clampLimit(-3)).toBe(1);
    expect(clampLimit(999, 10)).toBe(10);
    expect(clampLimit(4.9)).toBe(4);
  });

  it("resolves publisher Open Graph images, including relative URLs", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(
      '<meta property="og:image" content="/images/story.jpg">',
      { status: 200 },
    )));
    await expect(extractOgImage("https://publisher.example/story")).resolves.toBe(
      "https://publisher.example/images/story.jpg",
    );
  });

  it("derives original publisher attribution from the canonical URL", () => {
    expect(publisherFromUrl("https://www.example.com/technology/story")).toEqual({ name: "Example", url: "https://www.example.com" });
    expect(isValidImageUrl("https://cdn.example.com/story.jpg")).toBe(true);
    expect(isValidImageUrl("javascript:alert(1)")).toBe(false);
  });
});
