/**
 * Injects the floating credibility badge into the current page.
 */
"use strict";

if (!globalThis.__FND_STARTED) {
  globalThis.__FND_STARTED = true;
  init().catch((error) => {
    console.warn("[NewsFacts]", error);
  });
}

async function init() {
  const host = createHost();
  let shadow = null;
  let expanded = false;
  const cssText = await loadCss();
  let lastResult = null;
  let lastUrl = "";
  let settledKey = "";
  let settledEnabled = true;
  let domain = "";
  let enabled = true;
  let overlayEnabled = true;
  let runId = 0;
  let lastPageFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  document.addEventListener("focusin", (event) => {
    if (event.target instanceof HTMLElement && event.target !== host && !host.contains(event.target)) {
      lastPageFocus = event.target;
    }
  }, true);

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "EXTRACT") {
      sendResponse({ ok: true, page: globalThis.fndExtractPage() });
      return;
    }
    if (message?.type === "GET_STATE") {
      sendResponse({ ok: true, domain, enabled, result: lastResult });
      return;
    }
    if (message?.type === "SHOW_RESULT" && message.result) {
      if (enabled && shouldShow(message.result)) {
        lastResult = message.result;
        domain = message.result.domain || domain;
        paint();
      } else {
        removeHost();
      }
      sendResponse({ ok: true });
    }
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.overlayEnabled) {
      overlayEnabled = changes.overlayEnabled.newValue !== false;
      if (!overlayEnabled) {
        removeHost();
      } else if (enabled && lastResult && shouldShow(lastResult)) {
        paint();
      } else {
        run();
      }
    }
    if (changes.disabledDomains && domain) {
      const disabled = new Set(changes.disabledDomains.newValue || []);
      const nextEnabled = !disabled.has(domain);
      if (nextEnabled === enabled) return;
      enabled = nextEnabled;
      if (!enabled) {
        settledEnabled = false;
        runId += 1;
        removeHost();
        return;
      }
      run();
    }
  });

  const settings = await chrome.storage.local.get({ overlayEnabled: true });
  overlayEnabled = settings.overlayEnabled !== false;

  watchNavigation(() => run());
  await run();

  async function run() {
    const id = ++runId;
    try {
      const page = globalThis.fndExtractPage();
      const key = `${page.url}|${page.headline}`;
      if (key === settledKey && enabled === settledEnabled) return;
      if (page.url !== lastUrl) expanded = false;
      lastUrl = page.url;

      const access = await chrome.runtime.sendMessage({ type: "GET_ENABLED", domain: page.domain });
      if (id !== runId || !access?.ok) return;

      domain = access.domain;
      enabled = access.enabled;
      if (!enabled) {
        removeHost();
        settledKey = key;
        settledEnabled = false;
        return;
      }

      const response = await chrome.runtime.sendMessage({ type: "ANALYZE", page });
      if (id !== runId || !response?.ok) return;

      lastResult = response.result;
      settledKey = key;
      settledEnabled = true;
      if (!shouldShow(lastResult)) {
        removeHost();
        return;
      }
      paint();
    } catch (error) {
      console.warn("[NewsFacts]", error);
    }
  }

  function paint(requestedFocusKey = null) {
    if (!lastResult || !enabled || !overlayEnabled) return;
    if (!host.isConnected) document.documentElement.appendChild(host);
    if (!shadow) {
      shadow = host.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = cssText;
      shadow.appendChild(style);
    }

    const focused = shadow.activeElement;
    const focusKey = requestedFocusKey || focused?.dataset.focusKey || null;
    const wrap = shadow.querySelector(".fnd-wrap") || document.createElement("div");
    const previousCard = wrap.querySelector(".fnd-card");
    const previousScrollTop = previousCard?.scrollTop || 0;
    wrap.className = "fnd-wrap";
    wrap.replaceChildren();
    const handlers = {
      onToggle: () => {
        expanded = !expanded;
        paint(expanded ? "shrink" : "pill");
      },
      onHide: async () => {
        enabled = false;
        settledEnabled = false;
        runId += 1;
        removeHost();
        await chrome.runtime.sendMessage({ type: "SET_ENABLED", domain, enabled: false });
      },
    };
    wrap.appendChild(expanded ? buildExpanded(lastResult, handlers) : buildPill(lastResult, handlers.onToggle));
    if (!wrap.isConnected) shadow.appendChild(wrap);
    const nextCard = wrap.querySelector(".fnd-card");
    if (nextCard && previousCard) nextCard.scrollTop = previousScrollTop;
    if (focusKey) {
      const target = [...wrap.querySelectorAll("[data-focus-key]")].find(
        (element) => element.dataset.focusKey === focusKey
      ) || wrap.querySelector(expanded ? '[data-focus-key="shrink"]' : '[data-focus-key="pill"]');
      target?.focus({ preventScroll: true });
      if (nextCard?.contains(target)) {
        const cardRect = nextCard.getBoundingClientRect();
        const targetRect = target.getBoundingClientRect();
        if (targetRect.top < cardRect.top) nextCard.scrollTop -= cardRect.top - targetRect.top;
        else if (targetRect.bottom > cardRect.bottom) nextCard.scrollTop += targetRect.bottom - cardRect.bottom;
      }
    }
  }

  function removeHost() {
    const badgeHadFocus = Boolean(shadow?.activeElement);
    host.remove();
    if (!badgeHadFocus) return;

    if (lastPageFocus?.isConnected && lastPageFocus !== host) {
      lastPageFocus.focus({ preventScroll: true });
      if (document.activeElement === lastPageFocus) return;
    }

    // A temporary tab stop gives keyboard users a safe landing on pages that
    // did not have a focused element before the badge appeared.
    const page = document.body || document.documentElement;
    const previousTabIndex = page.getAttribute("tabindex");
    page.setAttribute("tabindex", "-1");
    page.focus({ preventScroll: true });
    if (previousTabIndex == null) page.removeAttribute("tabindex");
    else page.setAttribute("tabindex", previousTabIndex);
  }
}

function createHost() {
  const host = document.createElement("div");
  host.id = "fake-news-detector-root";
  host.setAttribute("role", "complementary");
  host.setAttribute("aria-label", "NewsFacts credibility estimate");
  [
    ["position", "fixed"],
    ["bottom", "calc(12px + env(safe-area-inset-bottom, 0px))"],
    ["right", "calc(12px + env(safe-area-inset-right, 0px))"],
    ["z-index", "2147483647"],
    ["margin", "0"],
    ["padding", "0"],
    ["border", "none"],
    ["background", "transparent"],
    ["display", "block"],
    ["width", "max-content"],
    ["max-width", "calc(100vw - 24px - env(safe-area-inset-right, 0px) - env(safe-area-inset-left, 0px))"],
    ["color-scheme", "light"],
  ].forEach(([property, value]) => host.style.setProperty(property, value, "important"));

  host.addEventListener("mousedown", (event) => event.stopPropagation());
  host.addEventListener("click", (event) => event.stopPropagation());
  return host;
}

function watchNavigation(onChange) {
  let token = "";
  window.setInterval(() => {
    const page = globalThis.fndExtractPage();
    const next = `${page.url}|${page.headline}|${page.looksLikeArticle}`;
    if (next === token) return;
    token = next;
    onChange();
  }, 1500);
}

function buildPill(result, onToggle) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `fnd-pill fnd-${result.status}`;
  button.dataset.focusKey = "pill";
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-label", result.score == null
    ? `News check: ${result.label}. Open credibility details.`
    : `News check: credibility estimate ${result.score} out of 100. ${result.label}. Open details.`);
  const copy = document.createElement("span");
  copy.className = "fnd-pill-copy";
  copy.append(
    textSpan("fnd-pill-kicker", "NewsFacts"),
    textSpan("fnd-pill-label", pillLabel(result))
  );
  const chevron = document.createElement("span");
  chevron.className = "fnd-pill-chevron";
  chevron.setAttribute("aria-hidden", "true");
  button.append(dot(result.status), copy, chevron);
  button.addEventListener("click", onToggle);
  return button;
}

function buildExpanded(result, handlers) {
  const card = document.createElement("section");
  card.className = `fnd-card fnd-${result.status}`;
  card.setAttribute("aria-label", "Credibility details");

  const header = document.createElement("div");
  header.className = "fnd-header";
  const title = document.createElement("div");
  title.className = "fnd-title";
  title.textContent = "NewsFacts";
  const shrink = document.createElement("button");
  shrink.type = "button";
  shrink.className = "fnd-text-btn";
  shrink.dataset.focusKey = "shrink";
  shrink.setAttribute("aria-expanded", "true");
  shrink.setAttribute("aria-label", "Collapse credibility details");
  shrink.textContent = "Shrink";
  shrink.addEventListener("click", handlers.onToggle);
  header.append(title, shrink);

  const scoreRow = document.createElement("div");
  scoreRow.className = "fnd-score-row";
  if (result.score == null) {
    scoreRow.appendChild(textSpan("fnd-neutral-label", result.label));
  } else {
    scoreRow.append(
      textSpan("fnd-score", `${result.score}/100`),
      badge(result)
    );
  }

  const domain = textSpan("fnd-domain", result.domain || "");
  const summary = document.createElement("p");
  summary.className = "fnd-summary";
  summary.textContent = result.summary;

  card.append(header, scoreRow, domain, summary);
  if (result.authorEvaluation?.message) {
    const authorEvaluation = document.createElement("p");
    authorEvaluation.className = "fnd-author-evaluation";
    authorEvaluation.textContent = [
      result.authorEvaluation.message,
      result.authorEvaluation.evidence ? `Evidence: ${result.authorEvaluation.evidence}` : "",
      result.authorEvaluation.reviewedAt ? `Reviewed: ${result.authorEvaluation.reviewedAt}` : "",
    ]
      .filter(Boolean)
      .join(" ");
    card.appendChild(authorEvaluation);
  }
  if (result.headline) card.appendChild(quoted("fnd-headline", result.headline));
  card.appendChild(flagBlock(result.flags));
  if (result.factors?.length) card.appendChild(factorBlock(result.factors));
  if (result.sources?.length) card.appendChild(sourceBlock(result.sources));

  const hide = document.createElement("button");
  hide.type = "button";
  hide.className = "fnd-text-btn fnd-hide";
  hide.dataset.focusKey = "hide";
  hide.textContent = "Hide on this site";
  hide.addEventListener("click", handlers.onHide);

  const note = document.createElement("p");
  note.className = "fnd-note";
  note.textContent = "Use this estimate as a starting point for fact-checking.";

  card.append(hide, note);
  card.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      handlers.onToggle();
    }
  });
  return card;
}

function flagBlock(flags) {
  const block = document.createElement("div");
  block.appendChild(heading("Risk flags"));
  const list = document.createElement("ul");
  list.className = "fnd-list";
  if (!flags?.length) {
    list.appendChild(item("No major risk flags."));
  } else {
    flags.forEach((flag) => list.appendChild(item(flag.label)));
  }
  block.appendChild(list);
  return block;
}

function factorBlock(factors) {
  const block = document.createElement("div");
  block.appendChild(heading("Why this score"));
  const list = document.createElement("ul");
  list.className = "fnd-list";
  const base = document.createElement("li");
  base.textContent = "Starts at 50";
  list.appendChild(base);
  factors.forEach((factor) => {
    const row = document.createElement("li");
    const impact = document.createElement("span");
    impact.className = factor.impact > 0 ? "fnd-up" : "fnd-down";
    impact.textContent = formatImpact(factor.impact);
    row.append(impact, document.createTextNode(` ${factor.label}`));
    if (factor.explanation) {
      const explanation = document.createElement("span");
      explanation.className = "fnd-factor-explanation";
      explanation.textContent = factor.explanation;
      row.appendChild(explanation);
    }
    list.appendChild(row);
  });
  block.appendChild(list);
  return block;
}

function sourceBlock(sources) {
  const block = document.createElement("div");
  block.appendChild(heading("Check the story"));
  const list = document.createElement("ul");
  list.className = "fnd-links";
  sources.forEach((source) => {
    if (!isSafeSource(source.url)) return;
    const row = document.createElement("li");
    const link = document.createElement("a");
    link.href = source.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.dataset.focusKey = `source:${source.url}`;
    link.textContent = source.name;
    row.appendChild(link);
    list.appendChild(row);
  });
  block.appendChild(list);
  return block;
}

function shouldShow(result) {
  return Boolean(result) && result.kind !== "neutral" && result.kind !== "platform";
}

function pillLabel(result) {
  const status = {
    high: "High",
    caution: "Caution",
    risk: "Risk",
    satire: "Satire",
  }[result.status] || result.label;
  return result.score == null ? status : `${result.score}/100 · ${status}`;
}

function badge(result) {
  const node = document.createElement("span");
  node.className = `fnd-badge fnd-${result.status}`;
  node.append(dot(result.status), document.createTextNode(result.label));
  return node;
}

function dot(status) {
  const node = document.createElement("span");
  node.className = `fnd-dot fnd-${status}`;
  node.setAttribute("aria-hidden", "true");
  return node;
}

function heading(label) {
  const node = document.createElement("h2");
  node.textContent = label;
  return node;
}

function item(label) {
  const node = document.createElement("li");
  node.textContent = label;
  return node;
}

function textSpan(className, value) {
  const node = document.createElement("span");
  node.className = className;
  node.textContent = value;
  return node;
}

function quoted(className, value) {
  const node = document.createElement("p");
  node.className = className;
  node.textContent = `${String.fromCharCode(0x201c)}${value}${String.fromCharCode(0x201d)}`;
  return node;
}

function formatImpact(impact) {
  return impact > 0 ? `+${impact}` : String(impact);
}

function isSafeSource(url) {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      ["www.factcheck.org", "factcheck.org", "www.politifact.com", "politifact.com", "www.snopes.com", "snopes.com"].includes(
        parsed.hostname
      )
    );
  } catch (_error) {
    return false;
  }
}

async function loadCss() {
  try {
    const response = await fetch(chrome.runtime.getURL("content.css"));
    if (!response.ok) throw new Error("CSS request failed");
    return await response.text();
  } catch (_error) {
    return fallbackCss();
  }
}

function fallbackCss() {
  return `
    .fnd-pill, .fnd-card { font: 16px/1.4 Segoe UI, Arial, sans-serif; background: #fffcf7; color: #4a2e27; border: 2px solid #e7d5c0; border-radius: 16px; }
    .fnd-pill { box-sizing: border-box; display: flex; align-items: center; gap: 8px; min-height: 44px; max-width: 100%; padding: 6px 10px; border-radius: 999px; }
    .fnd-pill-copy { display: grid; line-height: 1.15; text-align: left; }
    .fnd-pill-kicker { color: #735c50; font-size: 11px; }
    .fnd-pill-label { font-size: 14px; font-weight: 700; }
    .fnd-dot { width: 9px; height: 9px; flex: none; border-radius: 50%; background: #71364c; }
    .fnd-pill-chevron { width: 7px; height: 7px; border-right: 2px solid currentColor; border-top: 2px solid currentColor; transform: rotate(135deg); }
    .fnd-card { box-sizing: border-box; width: min(340px, calc(100vw - 32px)); max-width: 100%; padding: 14px; }
    a { color: #71364c; }
    button:focus-visible, a:focus-visible { outline: 3px solid #71364c; outline-offset: 2px; }
  `;
}
