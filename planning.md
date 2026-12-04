# NewsFacts Chrome Extension — Next Steps Checklist

## 1. Core functionality hardening
- [ ] Verify the extension works reliably on a range of news sites, not just a few test pages
- [ ] Confirm the badge appears only on actual article pages and not on homepages, search results, or social media pages
- [ ] Improve extraction logic for pages that do not use standard Open Graph or article metadata
- [ ] Add fallback headline/summary extraction for sites with unusual DOM structures

## 2. Scoring and credibility logic
- [x] Expand the domain trust list beyond the current starter set
- [ ] Add more signal types such as author reputation, publication history, and content style analysis
  - [x] Implement author registry lookup and reviewed-record scoring
  - [ ] Add publication history and broader content style signals
- [ ] Tune scoring thresholds to reduce false positives and false negatives
- [x] Add a clearer explanation for why a score was assigned
- [ ] Separate article-level risk signals from domain-level trust signals more explicitly

### Possible AI-generated content detection
- [ ] Compare available text detectors using independent evidence for accuracy, false positives, false negatives, language support, and performance on edited or AI-assisted writing. Choose a detector and document its input requirements, cost, and limitations.
- [ ] Decide whether detection runs locally or uses an external service. If it uses a service, explain what text is sent, the provider and its retention policy, and request the reader's consent before sending it. Add only the permissions needed for the chosen approach.
- [ ] Extract the article body from supported pages, excluding navigation, advertising, and unrelated content where practical. Handle inaccessible, short, missing, unsupported-language, and unusually formatted articles as inconclusive.
- [ ] Add an optional **Check for possible AI use** control in the popup, with loading, error, retry, and inconclusive states. Keep keyboard and screen-reader access clear.
- [ ] Present detector findings as a tentative indication of possible AI use, identify the detector, and explain its limits. Do not assert that an author used AI or that a story is false. Keep this finding separate from the existing credibility score.
- [ ] Find explicit publisher disclosures and show the relevant passage and its location separately from the detector result. Say when no disclosure was found without treating that as evidence of human authorship.
- [ ] Offer an editable claim search using the existing fact-check links so readers can investigate independently. Explain that search results may address a different claim or context.
- [ ] Consider a later image check for validated Content Credentials, with clear states for missing, invalid, and verified credentials. Do not treat credentials as proof that an image's claims are true.
- [ ] Evaluate the feature on a labeled set of human-written, AI-generated, AI-assisted, edited, multilingual, short, factual, false, and satire examples. Measure false positives and false negatives, and check privacy, performance, and behavior on real Chrome pages before release.

## 3. UX and interface improvements
- [ ] Refine the popup layout so it is clearer and more readable on smaller screens
- [x] Improve the inline credibility badge design for visibility without being intrusive
- [ ] Add support for collapsed/expanded details with better visual hierarchy
- [x] Add a lightweight “learn more” or “why this result?” explanation flow
- [x] Ensure the Hide on this site feature is easy to understand and discover

### Accessibility and visual improvements

Implement the priority 1 items in this order: button contrast, popup height and scrolling, then floating badge focus. Keep the toolbar popup; the user does not want a separate browser window. No scoring, author-registry, database, dependency, or new-permission changes are expected. The repository currently has no UI test suite, so validate the finished interactions in Chrome.

#### Priority 1: Check again button contrast — overall implementation risk: Low
- [ ] Change only the **Check again** button background in `popup.css`; keep white text at 4.5:1 contrast or better across the entire button, including hover and focus states. The current light gradient endpoint is about 3.04:1; the existing dark teal is about 5.47:1 against white.
- [ ] Avoid changing the shared `--accent` color or globally styling every `button`: those changes could affect checkboxes, the header, and the new height controls. Regression risk: Low for shared colors; Medium for new controls inheriting global button styles.
- [ ] Validate normal, hover, focus, and disabled states in Chrome and recalculate contrast after the final color is chosen.

#### Priority 1: Popup height and scrolling — overall implementation risk: Medium
- [ ] Keep the adjustable content height and add keyboard-operable **Shorter** and **Taller** controls in `popup.html`/`popup.js`. Put them outside panels hidden by `show()` so they remain available during loading, results, errors, and unsupported pages.
- [ ] Use one scrollable content area in `popup.css`. Clamp the height to the available viewport and Chrome's 600px action-popup limit; the current 580px frame maximum plus 28px of body padding can exceed that limit. If height is saved with `chrome.storage.local`, clamp the saved value each time the popup opens.
- [ ] Prevent clipping of the score, links, **Check again**, and site/overlay switches. Clipped or unreachable controls are a High-severity regression; scroll or focus jumps during shrinking are Medium; a poor saved height is Low.
- [ ] Validate every popup state, short and long headlines and author evidence, all controls, keyboard-only use, reopening with a saved height, 200% zoom, and narrow widths. Confirm no horizontal scrolling or unreachable content.

#### Priority 1: Floating badge focus — overall implementation risk: Medium
- [ ] Update `paint()`, `buildPill()`, and `buildExpanded()` in `content.js` so opening, closing, or updating the badge does not discard the focused control. Keep a stable toggle with accurate `aria-expanded` state, or move focus deliberately to the expanded controls and back.
- [ ] Preserve `runId`, `shouldShow()`, **Hide on this site**, overlay settings, and `SHOW_RESULT` updates. Restore focus to the page only when focus was inside the badge as it disappears. Avoid new polling and duplicate event listeners.
- [ ] Guard against a High-severity regression where the badge no longer opens or hides; stale results and lost focus after navigation or settings changes are Medium risks.
- [ ] Validate Tab, Enter, Space, Escape, Shrink, Hide, source links, popup-triggered result updates, site navigation, and disabling/re-enabling the overlay. Check that keyboard focus never becomes trapped or lost.

#### Follow-up UI and UX improvements
- [ ] Announce completed results and errors with a short persistent screen-reader status message; keep the entire result panel out of the live region.
- [ ] Let users reveal a full headline instead of silently cutting it off after three lines. Display the score as an estimate out of 100 rather than a percentage that could imply a probability of truth.
- [ ] Put the result label, score, and one-sentence explanation first. Group source, article, and author details under clear expandable headings; keep **Check the story** links prominent and move display preferences below the analysis.
- [ ] Increase 12px supporting text to about 14px where space allows, strengthen keyboard focus indicators, and honor reduced-motion preferences in the popup as well as the badge.
- [ ] Add **Try again** to the error state. Consider an easy way to move or dismiss the compact badge if it covers a site's controls.
- [ ] After UI changes, review contrast, zoom and reflow, keyboard order, screen-reader announcements, and readability on real Chrome pages before treating accessibility work as complete.

## 4. Data quality and reliability
- [ ] Add test cases for core article extraction scenarios
- [ ] Add test cases for domain classification and risk scoring logic
- [ ] Validate behavior when a page is blocked, unavailable, or rendered in a non-standard way
- [ ] Handle empty or malformed metadata safely without crashing the extension
- [ ] Audit caching logic to avoid stale results across page updates and site changes

## 5. Privacy and security review
- [ ] Confirm the extension does not collect or transmit page data beyond the local browser session
- [ ] Review permissions to ensure only required APIs are requested
- [ ] Validate that content scripts do only minimal reads and no unsafe operations
- [ ] Check for potential issues around URL stripping, storage, and message handling

## 6. Launch readiness
- [x] Add clear extension descriptions and user-facing copy that explain the tool is heuristic and educational
- [x] Review legal/ethical wording so the tool is not presented as definitive fact-checking
- [ ] Prepare a simple setup guide for local testing and debugging
- [ ] Gather sample screenshots and examples for documentation and demos
- [ ] Decide whether to support additional browser targets beyond Chrome

## 7. Optional future enhancements
- [ ] Add real source verification from trusted fact-checking organizations
- [ ] Integrate a larger knowledge base or external API when appropriate
- [ ] Support a “compare article to source” workflow
- [ ] Add per-site user controls for more granular trust settings
- [ ] Explore a browser-action or side-panel experience for richer article analysis

## Suggested short-term milestone
- [ ] Validate the current extension manually on 10–20 representative news sites
- [ ] Fix the top extraction/scoring issues discovered during testing
- [ ] Improve visual clarity and confidence in badge behavior
- [ ] Add automated tests for the scoring engine and extract logic
- [ ] Prepare a beta release candidate with documented limitations

## Prioritized sprint plan

### Now (next 1–2 weeks)
- [ ] Test on 10–20 representative news articles and record failures in extraction, scoring, and badge display
- [ ] Fix broken extraction logic for pages without standard metadata or article schema
- [ ] Improve badge behavior so it only appears on likely article pages and does not appear on search, social, or homepage traffic
- [ ] Tune thresholds for misclassification in high-risk and trusted sources
- [ ] Add a small test suite for domain classification and headline scoring rules

### Next (2–4 weeks)
- [ ] Expand domain trust lists and add better source categories
- [ ] Improve the popup and badge UX with clearer labels, fewer distracting elements, and better readability
- [x] Add stronger explanations for score factors and risk flags
- [ ] Harden cache logic and ensure stale results do not persist across navigation changes
- [ ] Review permissions and privacy assumptions to confirm the extension remains minimal and respectful of user data

### Later (future roadmap)
- [ ] Add real-source verification or trusted fact-check source integration
- [ ] Support more advanced article analysis with author and publication context
- [ ] Explore optional side-panel or richer details experience beyond the floating badge
- [ ] Add user-configurable trust settings per site or source category
- [ ] Consider broader browser support or a beta release candidate for wider testing
