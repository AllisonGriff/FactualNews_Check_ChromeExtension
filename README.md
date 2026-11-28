# NewsFacts Chrome Extension

NewsFacts gives a quick, rule-based estimate of a page's credibility. It is an educational aid, not a professional fact-check or a verdict on whether an individual claim is true.

## How articles and sources are evaluated

### What the extension reads

On the open page, NewsFacts looks for common article clues: the page title or headline, author, publication date, and signals that the page is an article. It reads these from standard metadata and page elements such as the HTML `<title>`, Open Graph and Twitter title fields, `<h1>`, `<time>`, and article markup. The extension uses these details to analyze the page in your browser; it does not fetch or verify the article's claims.

### How the score is built

The analyzer starts each page at **50 points**, then adds or subtracts points for a small set of rules:

- **Source domain:** A built-in starter list groups some domains into categories such as wire services and fact-checkers, established news organizations, sensational publishers, satire sites, and sites associated with misleading stories. Government, school, and university domains are also recognized by their address endings. Each category has a preset score impact. The list is limited and is not a complete or continuously updated ranking of publishers.
- **Headline wording:** Phrases commonly used in sensational headlines, all-capital headlines, and headlines with multiple exclamation marks can lower the score. The analyzer checks for specific patterns; it does not understand the story's meaning or detect every misleading writing style.
- **Page details:** A publication date adds a small amount. A missing headline or an unencrypted HTTP connection can lower the score. A byline does not improve the score by itself: the extension checks it against the author registry described below. These details are clues only; having them does not prove the reporting is accurate.

### Author registry

NewsFacts downloads `author-registry.json` from this project's public GitHub `master` branch and checks the byline in the browser. The file must be published there for the online lookup to work. Registry records are matched by an exact author profile URL when the article provides one, or by the exact author name together with a listed publisher domain. If the author is not listed or the identity is ambiguous, the extension says there is not enough information to provide a fair evaluation and makes no author-based score adjustment. If the registry cannot be reached, it says the lookup is unavailable and also makes no author-based adjustment.

The registry is a separately maintained `author-registry.json` data file, so adding or correcting an entry does not require changing the extension code. Each entry uses `name`, optional `aliases`, `profileUrls`, `publisherDomains`, `scoreAdjustment` (from -10 to +10), `summary`, `evidence`, and `reviewedAt` fields. Match by profile URL when possible; name matches need at least one publisher domain to avoid confusing people with the same name. Keep evidence specific and review records before adding them. The extension downloads and caches the registry, then compares the author locally. It does not send the page URL, headline, or byline to the registry host.

The result is rounded and kept between **0 and 100**. Scores of **76 or higher** are labeled “High confidence,” scores from **48 to 75** show “Caution,” and scores below **48** show “High misinformation risk.” These are labels for the extension's estimate, not probabilities that a story is true or false.

Some pages get a special result instead of an ordinary article score. Search and social platforms are marked as not being a news article; known satire sites are labeled satire; and pages that do not appear to be articles may show “No news article detected.” The analyzer may still provide a score for a listed domain even when an article is not detected.

### How to use the result

The popup shows the score, category, and factors that changed the score. It can also link to searches on FactCheck.org, PolitiFact, and Snopes for the headline. Those links help you look for related fact-checks; NewsFacts does not retrieve their results or confirm that a match exists. For important claims, read the full article, check its evidence and original sources, and compare coverage from independent outlets.

### Limitations

This is a lightweight heuristic: a set of transparent rules rather than a full fact-checking system. A familiar publisher can publish an error, and an unfamiliar domain is not automatically unreliable. Domain categories can be incomplete or outdated, page metadata can be missing or incorrect, and headline patterns can misread context. Treat the score as a prompt to investigate, not as a final judgment.
