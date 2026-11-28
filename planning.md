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

## 3. UX and interface improvements
- [ ] Refine the popup layout so it is clearer and more readable on smaller screens
- [ ] Improve the inline credibility badge design for visibility without being intrusive
- [ ] Add support for collapsed/expanded details with better visual hierarchy
- [x] Add a lightweight “learn more” or “why this result?” explanation flow
- [x] Ensure the Hide on this site feature is easy to understand and discover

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
