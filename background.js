/**
 * Service worker: runs the analyzer and remembers recent scores.
 * Disabled-domain choices are stored here so the popup and the page stay in sync.
 */
"use strict";

importScripts("analyzer.js");


const CACHE_TTL_MS = 30 * 60 * 1000;
const CACHE_LIMIT = 80;
const SCORE_CACHE_VERSION = 4;
const AUTHOR_REGISTRY_URL =
  "https://raw.githubusercontent.com/AllisonGriff/FactualNews_Check_ChromeExtension/master/author-registry.json";
const AUTHOR_REGISTRY_TTL_MS = 6 * 60 * 60 * 1000;
const AUTHOR_REGISTRY_MAX_BYTES = 2 * 1024 * 1024;
let bundledRegistryPromise;

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message.type !== "string") return;

  const jobs = {
    ANALYZE: () => analyzeCached(message.page, Boolean(message.bypassCache)),
    GET_ENABLED: () => getEnabled(message.domain),
    SET_ENABLED: () => setEnabled(message.domain, Boolean(message.enabled)),
  };

  const job = jobs[message.type];
  if (!job) return;

  job()
    .then((payload) => sendResponse({ ok: true, ...payload }))
    .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "Request failed" }));

  return true;
});

async function analyzeCached(page, bypassCache) {
  if (!page || typeof page.url !== "string" || !page.url) {
    throw new Error("Missing page details");
  }

  const domain = FNDAnalyzer.normalizeDomain(page.domain || page.url);
  const cacheKey = [
    SCORE_CACHE_VERSION,
    stripTracking(page.url),
    String(page.headline || "").slice(0, 160),
    String(page.author || "").slice(0, 120),
    String(page.authorUrl || "").slice(0, 500),
  ].join("|");

  if (!bypassCache) {
    const cached = await readCache(cacheKey);
    if (cached) return { result: cached };
  }

  const authorLookup = await lookupAuthor(page, bypassCache);
  const result = FNDAnalyzer.analyze({ ...page, domain, authorLookup });
  await writeCache(cacheKey, result);
  return { result };
}

async function lookupAuthor(page, bypassCache) {
  const name = String(page.author || "").replace(/\s+/g, " ").trim();
  if (!name) return { status: "not-found" };

  const authorUrl = normalizeAuthorUrl(page.authorUrl);
  const domain = FNDAnalyzer.normalizeDomain(page.domain || page.url);
  const bundled = await readBundledAuthorRegistry();
  let matches = findAuthorMatches(bundled, name, authorUrl, domain);
  if (!matches.length) {
    const registry = await readAuthorRegistry(bypassCache);
    if (!registry) return { status: "unavailable" };
    matches = findAuthorMatches(registry, name, authorUrl, domain);
  }

  // Ambiguous identities are treated as unlisted rather than guessed.
  if (matches.length !== 1) return { status: "not-found" };
  const record = matches[0];
  return {
    status: "found",
    name: record.name,
    scoreAdjustment: record.scoreAdjustment,
    summary: record.summary,
    evidence: record.evidence,
    reviewedAt: record.reviewedAt,
  };
}

function findAuthorMatches(registry, name, authorUrl, domain) {
  const records = (registry?.authors || []).filter(isValidAuthorRecord);
  if (authorUrl) {
    const profileMatches = records.filter((record) =>
      (record.profileUrls || []).some((url) => normalizeAuthorUrl(url) === authorUrl)
    );
    if (profileMatches.length) return profileMatches;
  }

  const normalizedName = normalizeAuthorName(name);
  return records.filter((record) => {
    const nameMatches = [record.name, ...(record.aliases || [])].some((value) => normalizeAuthorName(value) === normalizedName);
    const publisherMatches = (record.publisherDomains || []).some((value) => domainMatches(domain, value));
    return nameMatches && publisherMatches;
  });
}

function readBundledAuthorRegistry() {
  bundledRegistryPromise ??= fetch(chrome.runtime.getURL("author-registry.json"))
    .then(async (response) => {
      if (!response.ok) return null;
      const registry = await response.json();
      return isValidRegistry(registry) ? registry : null;
    })
    .catch(() => null);
  return bundledRegistryPromise;
}

async function readAuthorRegistry(bypassCache) {
  const stored = await chrome.storage.session.get({ authorRegistry: null });
  const cached = stored.authorRegistry;
  const fresh = cached?.data && Date.now() - cached.savedAt <= AUTHOR_REGISTRY_TTL_MS;
  if (!bypassCache && fresh && isValidRegistry(cached.data)) return cached.data;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    let response;
    try {
      response = await fetch(AUTHOR_REGISTRY_URL, {
        cache: "no-store",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }
    if (!response.ok) throw new Error("Author registry request failed");
    const contentLength = Number(response.headers.get("content-length") || 0);
    if (contentLength > AUTHOR_REGISTRY_MAX_BYTES) throw new Error("Author registry is too large");
    const text = await response.text();
    if (text.length > AUTHOR_REGISTRY_MAX_BYTES) throw new Error("Author registry is too large");
    const data = JSON.parse(text);
    if (!isValidRegistry(data)) throw new Error("Author registry has an invalid format");
    await chrome.storage.session.set({ authorRegistry: { data, savedAt: Date.now() } });
    return data;
  } catch (_error) {
    return cached?.data && isValidRegistry(cached.data) ? cached.data : null;
  }
}

function isValidRegistry(registry) {
  return Boolean(registry && registry.version === 1 && Array.isArray(registry.authors));
}

function isValidAuthorRecord(record) {
  return Boolean(
    record &&
      typeof record.name === "string" &&
      record.name.trim() &&
      Array.isArray(record.aliases || []) &&
      Array.isArray(record.profileUrls || []) &&
      Array.isArray(record.publisherDomains || []) &&
      Number.isInteger(record.scoreAdjustment) &&
      record.scoreAdjustment >= -10 &&
      record.scoreAdjustment <= 10 &&
      typeof record.summary === "string" &&
      record.summary.trim() &&
      typeof record.evidence === "string" &&
      record.evidence.trim() &&
      typeof record.reviewedAt === "string" &&
      !Number.isNaN(Date.parse(record.reviewedAt))
  );
}

function normalizeAuthorName(value) {
  return String(value || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function normalizeAuthorUrl(value) {
  try {
    const url = new URL(String(value || ""));
    if (url.protocol !== "https:") return "";
    url.hash = "";
    url.search = "";
    url.pathname = url.pathname.replace(/\/+$/, "");
    return url.toString().replace(/\/$/, "");
  } catch (_error) {
    return "";
  }
}

function domainMatches(domain, expected) {
  const normalized = FNDAnalyzer.normalizeDomain(expected);
  return Boolean(normalized && (domain === normalized || domain.endsWith(`.${normalized}`)));
}

async function getEnabled(domain) {
  const normalized = FNDAnalyzer.normalizeDomain(domain);
  const disabled = await disabledSet();
  return { domain: normalized, enabled: !disabled.has(normalized) };
}

async function setEnabled(domain, enabled) {
  const normalized = FNDAnalyzer.normalizeDomain(domain);
  if (!/^[a-z0-9.-]{1,253}$/.test(normalized)) {
    throw new Error("Invalid domain");
  }

  const disabled = await disabledSet();
  if (enabled) disabled.delete(normalized);
  else disabled.add(normalized);

  await chrome.storage.local.set({ disabledDomains: [...disabled] });
  return { domain: normalized, enabled };
}

async function disabledSet() {
  const stored = await chrome.storage.local.get({ disabledDomains: [] });
  return new Set(stored.disabledDomains);
}

async function readCache(key) {
  const stored = await chrome.storage.session.get({ scoreCache: {} });
  const hit = stored.scoreCache[key];
  if (!hit) return null;
  if (Date.now() - hit.savedAt > CACHE_TTL_MS) return null;
  return hit.result;
}

async function writeCache(key, result) {
  const stored = await chrome.storage.session.get({ scoreCache: {} });
  const cache = stored.scoreCache;
  cache[key] = { result, savedAt: Date.now() };

  const keys = Object.keys(cache);
  if (keys.length > CACHE_LIMIT) {
    keys
      .sort((a, b) => cache[a].savedAt - cache[b].savedAt)
      .slice(0, keys.length - CACHE_LIMIT)
      .forEach((stale) => delete cache[stale]);
  }

  await chrome.storage.session.set({ scoreCache: cache });
}

function stripTracking(url) {
  try {
    const parsed = new URL(url);
    parsed.hash = "";
    ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbclid", "gclid"].forEach((key) => {
      parsed.searchParams.delete(key);
    });
    return parsed.toString();
  } catch (_error) {
    return url;
  }
}
