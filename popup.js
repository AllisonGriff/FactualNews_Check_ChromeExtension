/**
 * Toolbar popup: score for the active tab, risk flags, and the per-site badge toggle.
 */
"use strict";

const panels = {
  loading: document.querySelector("#panel-loading"),
  unsupported: document.querySelector("#panel-unsupported"),
  error: document.querySelector("#panel-error"),
  result: document.querySelector("#panel-result"),
};

const domainNode = document.querySelector("#domain");
const scoreNode = document.querySelector("#score");
const statusNode = document.querySelector("#status");
const headlineNode = document.querySelector("#headline");
const summaryNode = document.querySelector("#summary");
const flagsNode = document.querySelector("#flags");
const factorsNode = document.querySelector("#factors");
const whyWrap = document.querySelector("#why-wrap");
const authorWrap = document.querySelector("#author-wrap");
const authorEvaluationNode = document.querySelector("#author-evaluation");
const sourcesNode = document.querySelector("#sources");
const sourcesWrap = document.querySelector("#sources-wrap");
const enabledNode = document.querySelector("#enabled");
const overlayEnabledNode = document.querySelector("#overlay-enabled");
const refreshNode = document.querySelector("#refresh");
const listenNode = document.querySelector("#listen");
const listenStatusNode = document.querySelector("#listen-status");
const disclosureNode = document.querySelector("#check-disclosure");
const disclosureResultNode = document.querySelector("#disclosure-result");
const aiWritingNode = document.querySelector("#check-ai-writing");
const aiWritingResultNode = document.querySelector("#ai-writing-result");
const claimInput = document.querySelector("#claim-input");
const claimSite = document.querySelector("#claim-site");
const searchClaimNode = document.querySelector("#search-claim");
const claimSearchStatusNode = document.querySelector("#claim-search-status");

let currentDomain = "";
let checking = false;
let currentResult = null;
let currentSpeech = null;
let currentPageUrl = "";
let currentTabId = null;
let disclosureRequest = 0;
let aiRequest = 0;
let aiWorker = null;
let aiBusy = false;
let cancelAIPending = null;

aiWritingNode.addEventListener("click", async () => {
  if (aiBusy || !currentTabId || !currentPageUrl) return;
  const request = ++aiRequest;
  const tabId = currentTabId;
  const pageUrl = currentPageUrl;
  aiBusy = true;
  aiWritingNode.setAttribute("aria-disabled", "true");
  aiWritingResultNode.textContent = "Reading the article and loading the local detector. This may take a while.";
  try {
    const tab = await chrome.tabs.get(tabId);
    if (tab.url !== pageUrl) throw new Error("page-changed");
    await chrome.scripting.executeScript({ target: { tabId }, files: ["extract.js"] });
    const [injected] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => globalThis.fndExtractArticleForAI(),
    });
    const article = injected?.result;
    const currentTab = await chrome.tabs.get(tabId);
    if (request !== aiRequest) return;
    if (!article || article.url !== pageUrl || currentTab.url !== pageUrl) throw new Error("page-changed");
    if (article.status === "unavailable") {
      aiWritingResultNode.textContent = "Inconclusive: readable article text could not be found.";
      return;
    }
    if (article.status === "too-short") {
      aiWritingResultNode.textContent = "Inconclusive: fewer than 100 readable words were found.";
      return;
    }
    if (article.status === "unsupported-language") {
      aiWritingResultNode.textContent = "Inconclusive: this experimental detector only supports English.";
      return;
    }
    if (article.status !== "ok" || typeof article.text !== "string") throw new Error("invalid-article");
    aiWritingResultNode.textContent = "Checking the article locally. Keep the popup open until the result appears.";
    const score = await runLocalAIDetector(article.text, request);
    const checkedTab = await chrome.tabs.get(tabId);
    if (request !== aiRequest) return;
    if (checkedTab.url !== pageUrl) throw new Error("page-changed");
    const result = score >= 0.5 ? "Possible AI writing detected." : "No strong AI writing indicators detected.";
    aiWritingResultNode.textContent = `${result} This is an experimental estimate based on the beginning of the article.${article.languageKnown ? "" : " The page did not specify its language."}`;
  } catch (error) {
    if (request !== aiRequest) return;
    aiWritingResultNode.textContent = error.message === "page-changed"
      ? "The page changed. Select Check again before checking for AI writing."
      : "The local detector could not run. Check that its files are installed, then try again.";
  } finally {
    if (request === aiRequest) {
      aiBusy = false;
      aiWritingNode.removeAttribute("aria-disabled");
    }
  }
});

function runLocalAIDetector(text, id) {
  return new Promise((resolve, reject) => {
    if (!aiWorker) aiWorker = new Worker(chrome.runtime.getURL("detector/worker.js"), { type: "module" });
    const worker = aiWorker;
    const finish = () => {
      clearTimeout(timer);
      cancelAIPending = null;
      worker.onmessage = null;
      worker.onerror = null;
    };
    const timer = setTimeout(() => {
      finish();
      worker.terminate();
      if (aiWorker === worker) aiWorker = null;
      reject(new Error("detector-timeout"));
    }, 120000);
    cancelAIPending = () => {
      finish();
      reject(new Error("detector-cancelled"));
    };
    worker.onmessage = ({ data }) => {
      if (data?.id !== id) return;
      finish();
      if (data.ok && Number.isFinite(data.score)) resolve(data.score);
      else reject(new Error("detector-error"));
    };
    worker.onerror = () => {
      finish();
      worker.terminate();
      if (aiWorker === worker) aiWorker = null;
      reject(new Error("detector-error"));
    };
    worker.postMessage({ type: "detect", id, text });
  });
}

function resetAICheck() {
  aiRequest++;
  if (cancelAIPending) cancelAIPending();
  aiBusy = false;
  aiWritingNode.removeAttribute("aria-disabled");
  aiWritingResultNode.textContent = "";
  if (aiWorker) aiWorker.terminate();
  aiWorker = null;
}

claimInput.addEventListener("input", () => {
  searchClaimNode.disabled = !claimInput.value.trim();
  claimSearchStatusNode.textContent = "";
});

searchClaimNode.addEventListener("click", async () => {
  const claim = claimInput.value.trim();
  if (!claim) return;
  const query = encodeURIComponent(claim);
  const destinations = {
    factcheck: `https://www.factcheck.org/?s=${query}`,
    politifact: `https://www.politifact.com/search/?q=${query}`,
    snopes: `https://www.snopes.com/search/?q=${query}`,
  };
  const url = destinations[claimSite.value];
  if (!url) return;
  searchClaimNode.disabled = true;
  claimSearchStatusNode.textContent = "Opening search…";
  try {
    await chrome.tabs.create({ url });
    claimSearchStatusNode.textContent = "Search opened in a new tab.";
  } catch (_error) {
    claimSearchStatusNode.textContent = "Could not open the search. Try again.";
  } finally {
    searchClaimNode.disabled = !claimInput.value.trim();
  }
});

disclosureNode.addEventListener("click", async () => {
  if (!currentTabId || !currentPageUrl) return;
  const request = ++disclosureRequest;
  const tabId = currentTabId;
  const pageUrl = currentPageUrl;
  disclosureNode.disabled = true;
  disclosureResultNode.textContent = "Checking this article…";
  try {
    const tab = await chrome.tabs.get(tabId);
    if (tab.url !== pageUrl) throw new Error("page-changed");
    await chrome.scripting.executeScript({ target: { tabId }, files: ["extract.js"] });
    const [injected] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => globalThis.fndCheckDisclosure(),
    });
    const result = injected?.result;
    const currentTab = await chrome.tabs.get(tabId);
    if (request !== disclosureRequest) return;
    if (!result || result.url !== pageUrl || currentTab.url !== pageUrl) throw new Error("page-changed");
    disclosureResultNode.replaceChildren();
    if (result.status === "unavailable") {
      disclosureResultNode.textContent = "The article text could not be found. The disclosure check is inconclusive.";
    } else if (result.status === "not-found") {
      disclosureResultNode.textContent = "No possible AI disclosure was found in the article text that could be read.";
    } else {
      const intro = document.createElement("p");
      intro.textContent = "Possible AI-related statement in the article. Read it in context to determine what it means:";
      disclosureResultNode.appendChild(intro);
      result.statements.forEach((statement) => {
        const quote = document.createElement("blockquote");
        quote.textContent = statement;
        disclosureResultNode.appendChild(quote);
      });
    }
  } catch (error) {
    if (request !== disclosureRequest) return;
    disclosureResultNode.textContent = error.message === "page-changed"
      ? "The page changed. Select Check again before checking disclosures."
      : "Could not check the article. Try again.";
  } finally {
    if (request === disclosureRequest) disclosureNode.disabled = false;
  }
});

const speechAvailable = "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
if (!speechAvailable) {
  listenNode.disabled = true;
  listenStatusNode.textContent = "Speech playback is unavailable in this browser.";
}

listenNode.addEventListener("click", () => {
  if (currentSpeech) {
    stopListening();
    return;
  }
  if (!currentResult || !speechAvailable) return;

  const utterance = new SpeechSynthesisUtterance(analysisNarration(currentResult));
  utterance.lang = "en-US";
  currentSpeech = utterance;
  listenNode.textContent = "Stop listening";
  listenStatusNode.textContent = "Playing analysis.";
  utterance.onend = () => finishListening(utterance);
  utterance.onerror = (event) => {
    if (currentSpeech !== utterance) return;
    finishListening(utterance);
    if (event.error !== "canceled" && event.error !== "interrupted") {
      listenStatusNode.textContent = "Could not play the analysis. Check your device's speech settings and try again.";
    }
  };
  try {
    window.speechSynthesis.speak(utterance);
  } catch (_error) {
    finishListening(utterance);
    listenStatusNode.textContent = "Could not play the analysis. Check your device's speech settings and try again.";
  }
});

function finishListening(utterance) {
  if (currentSpeech !== utterance) return;
  currentSpeech = null;
  listenNode.textContent = "Listen to analysis";
  listenStatusNode.textContent = "";
}

function stopListening() {
  if (!currentSpeech) return;
  const utterance = currentSpeech;
  finishListening(utterance);
  window.speechSynthesis.cancel();
}

function analysisNarration(result) {
  const parts = [
    "NewsFacts analysis.",
    result.domain ? `Site: ${result.domain}.` : "",
    result.headline ? `Headline: ${result.headline}.` : "",
    result.score == null ? result.label : `Credibility estimate: ${result.score} out of 100. ${result.label}.`,
    result.summary,
  ];
  if (result.factors?.length) {
    parts.push("Why this score: Starts at 50.");
    result.factors.forEach((factor) => {
      const direction = factor.impact > 0 ? "plus" : "minus";
      parts.push(`${direction} ${Math.abs(factor.impact)} points: ${factor.label}. ${factor.explanation || "This is one limited signal and does not verify the article's claims."}`);
    });
  }
  if (result.flags?.length) {
    parts.push(`Risk flags: ${result.flags.map((flag) => flag.label).join(". ")}.`);
  } else {
    parts.push("No major risk flags.");
  }
  if (result.authorEvaluation?.message) {
    parts.push(`Author track record: ${result.authorEvaluation.message}`);
    if (result.authorEvaluation.evidence) parts.push(`Evidence: ${result.authorEvaluation.evidence}`);
    if (result.authorEvaluation.reviewedAt) parts.push(`Reviewed: ${result.authorEvaluation.reviewedAt}.`);
  }
  const sources = (result.sources || []).filter((source) => isSafeSource(source.url));
  if (sources.length) parts.push(`Check the story using the links to ${sources.map((source) => source.name).join(", ")}.`);
  parts.push("Use this estimate as a starting point for fact-checking.");
  return parts.filter(Boolean).join(" ");
}

window.addEventListener("pagehide", stopListening);
window.addEventListener("pagehide", resetAICheck);

enabledNode.addEventListener("change", async () => {
  if (!currentDomain) return;
  enabledNode.disabled = true;
  try {
    await chrome.runtime.sendMessage({
      type: "SET_ENABLED",
      domain: currentDomain,
      enabled: enabledNode.checked,
    });
  } finally {
    enabledNode.disabled = false;
  }
});

overlayEnabledNode.addEventListener("change", async () => {
  overlayEnabledNode.disabled = true;
  try {
    await chrome.storage.local.set({ overlayEnabled: overlayEnabledNode.checked });
  } finally {
    overlayEnabledNode.disabled = false;
  }
});

refreshNode.addEventListener("click", () => {
  if (!checking) load(true);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.disabledDomains && currentDomain) {
    const disabled = new Set(changes.disabledDomains.newValue || []);
    enabledNode.checked = !disabled.has(currentDomain);
  }
  if (changes.overlayEnabled) {
    overlayEnabledNode.checked = changes.overlayEnabled.newValue !== false;
  }
});

chrome.storage.local.get({ overlayEnabled: true }).then(({ overlayEnabled }) => {
  overlayEnabledNode.checked = overlayEnabled !== false;
});

load(false);

async function load(bypassCache) {
  const previousPageUrl = currentPageUrl;
  checking = true;
  resetAICheck();
  disclosureRequest++;
  disclosureNode.disabled = false;
  disclosureResultNode.textContent = "";
  currentPageUrl = "";
  currentTabId = null;
  stopListening();
  if (bypassCache) {
    refreshNode.setAttribute("aria-disabled", "true");
    refreshNode.textContent = "Checking…";
  } else {
    show("loading");
  }

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !/^https?:\/\//i.test(tab.url || "")) {
      domainNode.textContent = "This tab cannot be checked";
      show("unsupported");
      return;
    }

    const page = await extractPage(tab.id);
    const [analysis, access] = await Promise.all([
      chrome.runtime.sendMessage({ type: "ANALYZE", page, bypassCache }),
      chrome.runtime.sendMessage({ type: "GET_ENABLED", domain: page.domain }),
    ]);

    if (!analysis?.ok || !access?.ok) throw new Error(analysis?.error || "Analysis failed");

    currentDomain = analysis.result.domain || access.domain;
    if (previousPageUrl !== page.url) {
      claimInput.value = "";
      searchClaimNode.disabled = true;
      claimSearchStatusNode.textContent = "";
    }
    currentPageUrl = page.url;
    currentTabId = tab.id;
    render(analysis.result, access.enabled);
    show("result");

    if (access.enabled) {
      chrome.tabs.sendMessage(tab.id, { type: "SHOW_RESULT", result: analysis.result }).catch(() => {});
    }
  } catch (_error) {
    domainNode.textContent = "Something went wrong";
    show("error");
  } finally {
    checking = false;
    refreshNode.removeAttribute("aria-disabled");
  }
}

async function extractPage(tabId) {
  try {
    const response = await chrome.tabs.sendMessage(tabId, { type: "EXTRACT" });
    if (response?.ok && response.page) return response.page;
  } catch (_error) {
    /* The content script is not on this page yet. Inject it below. */
  }

  await chrome.scripting.executeScript({ target: { tabId }, files: ["extract.js"] });
  const [injected] = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => globalThis.fndExtractPage(),
  });

  if (!injected?.result) throw new Error("Could not read this page");
  return injected.result;
}

function render(result, enabled) {
  currentResult = result;
  domainNode.textContent = result.domain || "Unknown site";
  panels.result.className = result.status;
  scoreNode.textContent = result.score == null ? "—" : `${result.score}/100`;
  statusNode.textContent = result.label;
  statusNode.className = `status ${result.status}`;
  summaryNode.textContent = result.summary;

  authorWrap.hidden = !result.authorEvaluation;
  const authorDetails = [
    result.authorEvaluation?.message,
    result.authorEvaluation?.evidence ? `Evidence: ${result.authorEvaluation.evidence}` : "",
    result.authorEvaluation?.reviewedAt ? `Reviewed: ${result.authorEvaluation.reviewedAt}` : "",
  ].filter(Boolean);
  authorEvaluationNode.textContent = authorDetails.join(" ");

  headlineNode.hidden = !result.headline;
  headlineNode.textContent = result.headline ? `“${result.headline}”` : "";

  fillList(flagsNode, result.flags?.length ? result.flags.map((flag) => flag.label) : ["No major risk flags."]);

  whyWrap.hidden = !result.factors?.length;
  factorsNode.replaceChildren();
  if (result.factors?.length) {
    const base = document.createElement("li");
    base.textContent = "Starts at 50";
    factorsNode.appendChild(base);
    result.factors.forEach((factor) => {
      const row = document.createElement("li");
      const impact = document.createElement("span");
      impact.className = factor.impact > 0 ? "up" : "down";
      impact.textContent = factor.impact > 0 ? `+${factor.impact}` : String(factor.impact);
      const detail = document.createElement("p");
      detail.className = "factor-explanation";
      detail.textContent = factor.explanation || "This is one limited signal in a rule-based estimate; it does not verify the article's claims.";
      row.append(impact, document.createTextNode(` ${factor.label}`), detail);
      factorsNode.appendChild(row);
    });
  }

  const links = (result.sources || []).filter((source) => isSafeSource(source.url));
  sourcesWrap.hidden = links.length === 0;
  sourcesNode.replaceChildren();
  links.forEach((source) => {
    const row = document.createElement("li");
    const anchor = document.createElement("a");
    anchor.href = source.url;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    anchor.textContent = source.name;
    row.appendChild(anchor);
    sourcesNode.appendChild(row);
  });

  enabledNode.checked = enabled;
  enabledNode.disabled = false;
}

function fillList(list, labels) {
  list.replaceChildren();
  labels.forEach((label) => {
    const row = document.createElement("li");
    row.textContent = label;
    list.appendChild(row);
  });
}

function show(name) {
  Object.entries(panels).forEach(([key, panel]) => {
    panel.hidden = key !== name;
  });
  const canRecheck = name === "result" || name === "error";
  if (!canRecheck && document.activeElement === refreshNode) domainNode.focus();
  refreshNode.hidden = !canRecheck;
  refreshNode.textContent = name === "error" ? "Try again" : "Check again";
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
