/**
 * Pulls the few page signals the analyzer needs.
 * Runs in the extension's isolated world, not as a page script.
 */
(function initExtract(root) {
  "use strict";

  function meta(selector) {
    return document.querySelector(selector)?.getAttribute("content")?.trim() || "";
  }

  function clean(value, max) {
    return String(value || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, max);
  }

  function looksLikeArticle() {
    const ogType = meta('meta[property="og:type"]').toLowerCase();
    if (ogType.includes("article")) return true;
    if (meta('meta[property="article:published_time"]')) return true;
    if (document.querySelector('article h1, [itemtype*="NewsArticle" i], [itemtype*="Article" i]')) {
      return true;
    }

    const blocks = document.querySelectorAll('script[type="application/ld+json"]');
    for (const block of blocks) {
      const text = block.textContent || "";
      if (/NewsArticle|ReportageNewsArticle|"@type"\s*:\s*"Article"/i.test(text)) return true;
    }
    return false;
  }

  function structuredAuthor() {
    const blocks = document.querySelectorAll('script[type="application/ld+json"]');
    for (const block of blocks) {
      try {
        const root = JSON.parse(block.textContent || "null");
        const found = findAuthor(root);
        if (found?.name || found?.url) return found;
      } catch (_error) {
        // Ignore invalid structured metadata and keep checking the page.
      }
    }
    return { name: "", url: "" };
  }

  function findAuthor(value) {
    if (Array.isArray(value)) {
      for (const item of value) {
        const found = findAuthor(item);
        if (found?.name || found?.url) return found;
      }
      return null;
    }
    if (!value || typeof value !== "object") return null;

    const author = value.author;
    const candidate = Array.isArray(author) ? author[0] : author;
    if (candidate && typeof candidate === "object") {
      const name = typeof candidate.name === "string" ? candidate.name : "";
      const rawUrl = candidate.url || candidate["@id"] || "";
      const url = typeof rawUrl === "string" ? rawUrl : "";
      if (name || url) return { name, url };
    } else if (typeof candidate === "string") {
      return { name: candidate, url: "" };
    }

    for (const child of Object.values(value)) {
      const found = findAuthor(child);
      if (found?.name || found?.url) return found;
    }
    return null;
  }

  function fndExtractPage() {
    const jsonAuthor = structuredAuthor();
    const authorLink =
      document.querySelector('link[rel~="author"][href], a[rel~="author"][href]')?.href ||
      document.querySelector('[itemprop="author"] [itemprop="url"]')?.href ||
      document.querySelector('[itemprop="author"] [itemprop="url"]')?.getAttribute("content") ||
      "";
    const headline =
      meta('meta[property="og:title"]') ||
      meta('meta[name="twitter:title"]') ||
      document.querySelector("article h1, h1")?.innerText ||
      document.title ||
      "";

    const author =
      meta('meta[name="author"]') ||
      jsonAuthor.name ||
      meta('meta[property="article:author"]') ||
      document.querySelector('[rel="author"], [itemprop="author"]')?.innerText ||
      "";

    return {
      url: location.href,
      domain: location.hostname,
      headline: clean(headline, 300),
      description: clean(
        meta('meta[name="description"]') || meta('meta[property="og:description"]'),
        500
      ),
      author: clean(author, 120),
      authorUrl: clean(
        toAbsoluteUrl(meta('meta[property="article:author:url"]') || jsonAuthor.url || authorLink),
        500
      ),
      published: clean(
        meta('meta[property="article:published_time"]') ||
          document.querySelector("time[datetime]")?.getAttribute("datetime") ||
          "",
        80
      ),
      isHttps: location.protocol === "https:",
      looksLikeArticle: looksLikeArticle(),
    };
  }

  function toAbsoluteUrl(value) {
    try {
      return value ? new URL(value, location.href).href : "";
    } catch (_error) {
      return "";
    }
  }

  root.fndExtractPage = fndExtractPage;
})(typeof globalThis !== "undefined" ? globalThis : this);
