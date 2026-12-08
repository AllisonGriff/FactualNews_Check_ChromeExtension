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

  function fndCheckDisclosure() {
    const statements = [];
    const pattern = /\b(?:this (?:article|story|report|piece)|this (?:content|text)|we)\b[^.!?]{0,160}\b(?:ai|artificial intelligence|chatgpt|generative ai)\b|\b(?:ai|artificial intelligence|chatgpt|generative ai)\b[^.!?]{0,160}\b(?:was used|was utilized|assisted|generated|written|created|produced)\b[^.!?]{0,100}\b(?:this (?:article|story|report|piece|content|text))\b/i;
    for (const node of getArticleTextRoots()) {
      if (node.closest('nav, footer, aside, [hidden], [aria-hidden="true"], [role="navigation"]')) continue;
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden" || !node.getClientRects().length) continue;
      const text = clean(node.innerText, 600);
      if (pattern.test(text)) {
        statements.push(text);
        if (statements.length === 3) break;
      }
    }
    if (!getArticleTextRoots().length) return { url: location.href, status: "unavailable" };
    return { url: location.href, status: statements.length ? "found" : "not-found", statements };
  }

  function getArticleTextRoots() {
    const selectors = [
      '[itemprop="articleBody"]',
      '[data-testid="article-body"]',
      'article',
      'main',
      '[role="main"]',
    ];
    for (const selector of selectors) {
      const root = document.querySelector(selector);
      if (root && root.querySelectorAll("p").length) return [...root.querySelectorAll("p")];
    }
    return [];
  }

  function structuredArticleText() {
    const blocks = document.querySelectorAll('script[type="application/ld+json"]');
    const read = (value) => {
      if (Array.isArray(value)) return value.map(read).filter(Boolean).join("\n\n");
      if (!value || typeof value !== "object") return "";
      const type = Array.isArray(value["@type"]) ? value["@type"].join(" ") : String(value["@type"] || "");
      if (/Article|NewsArticle|ReportageNewsArticle/i.test(type)) {
        const body = typeof value.articleBody === "string" ? value.articleBody : "";
        const description = typeof value.description === "string" ? value.description : "";
        return body || description;
      }
      for (const child of Object.values(value)) {
        const found = read(child);
        if (found) return found;
      }
      return "";
    };
    for (const block of blocks) {
      try {
        const text = read(JSON.parse(block.textContent || "null"));
        if (text) return text;
      } catch (_error) {
        // Ignore invalid metadata and continue with visible page text.
      }
    }
    return "";
  }

  function fndExtractArticleForAI() {
    const roots = getArticleTextRoots();
    const articleRoot = document.querySelector('[itemprop="articleBody"], [data-testid="article-body"], article, main, [role="main"]');
    const language = (articleRoot?.closest("[lang]")?.getAttribute("lang") || document.documentElement.lang || "").trim().toLowerCase();
    if (language && !/^en(?:-|$)/.test(language)) {
      return { url: location.href, status: "unsupported-language" };
    }

    const paragraphs = [];
    for (const node of roots) {
      if (node.closest('nav, footer, aside, [hidden], [aria-hidden="true"], [role="navigation"]')) continue;
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden" || !node.getClientRects().length) continue;
      const text = String(node.innerText || "").replace(/\s+/g, " ").trim();
      if (text) paragraphs.push(text);
    }
    const visibleText = paragraphs.join("\n\n");
    const metadataText = structuredArticleText();
    // Prefer visible article paragraphs; use structured article text if the site renders
    // its summary without paragraph elements (as some story aggregators do).
    const text = (visibleText || metadataText).slice(0, 20000).trim();
    if (!text) return { url: location.href, status: "unavailable" };
    const words = text.split(/\s+/).length;
    if (words < 100) return { url: location.href, status: "too-short" };
    return { url: location.href, status: "ok", text, languageKnown: Boolean(language) };
  }

  root.fndExtractPage = fndExtractPage;
  root.fndCheckDisclosure = fndCheckDisclosure;
  root.fndExtractArticleForAI = fndExtractArticleForAI;
})(typeof globalThis !== "undefined" ? globalThis : this);
