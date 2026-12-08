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

The result is rounded and kept between **0 and 100**. Scores of **76 or higher** are labeled “High confidence,” scores from **48 to 75** show “Caution,” and scores below **48** show “High misinformation risk.” These are labels for the extension's estimate, not probabilities that a story is true or false.

Some pages get a special result instead of an ordinary article score. Search and social platforms are marked as not being a news article; known satire sites are labeled satire; and pages that do not appear to be articles may show “No news article detected.” The analyzer may still provide a score for a listed domain even when an article is not detected.

### Author registry

NewsFacts reads an article's byline and, when available, the author's profile URL. Its background service worker first checks the [author registry](author-registry.json) bundled with the extension. If it finds no match, it checks a copy downloaded from this project's public GitHub `master` branch. The extension compares authors locally and does not send the page URL, headline, or byline to GitHub.

The lookup first tries an exact profile URL. If that does not match, it tries an exact author name or alias **together with** a listed publisher domain. It accepts a record only when exactly one author matches. A listed author's reviewed `scoreAdjustment` adds or subtracts up to 10 points, and the popup and expanded badge show the record's summary, evidence, and review date. A byline alone adds no points. If the author is missing from the registry or the match is ambiguous, the extension says there is not enough data to provide a fair evaluation and makes no author-based adjustment. If the registry cannot be reached and no cached copy exists, it shows an unavailable message instead.

The downloaded registry is cached for up to six hours, and article scores for up to 30 minutes. **Check again** in the popup recalculates the score and requests a fresh copy when the author has no bundled match. If a fresh download fails, the extension can use a previously cached registry from the same browser session.

To add an author locally, edit `author-registry.json` and reload the unpacked extension. Publish registry additions to the public `master` branch for installations that rely on the online lookup. Each record needs `name`, `profileUrls`, `publisherDomains`, an integer `scoreAdjustment` from -10 to +10, a plain-language `summary`, supporting `evidence`, and a `reviewedAt` date. `aliases` is optional. The `_comments` and `_fieldGuide` entries in the file explain each field; they are ignored by the extension. Avery Example and Morgan Sample are **fictional test examples** on reserved example domains. New authors can be added to the data file without changing extension code.

### How to use the result

The popup shows the score, category, and factors that changed the score. It can also link to searches on FactCheck.org, PolitiFact, and Snopes for the headline. Those links help you look for related fact-checks; NewsFacts does not retrieve their results or confirm that a match exists. For important claims, read the full article, check its evidence and original sources, and compare coverage from independent outlets.

In the popup's **AI and verification** section, **Check for possible AI writing** runs an experimental detector locally on the beginning of a readable English article. It does not send article text to a detection service or change the credibility score. The detector can misclassify both human and AI writing; its output is not proof of authorship, disclosure, or truth. It may be inconclusive for short, inaccessible, or non-English pages. Keep the popup open while it runs. **Check for AI disclosures** separately searches readable article text locally for possible AI-related statements. Review each excerpt in context. This is a limited text search, and it cannot determine whether undisclosed AI was used. The claim box lets you enter or paste a claim and open a search on a selected fact-checking site. Clicking a search link sends the entered claim to that site; NewsFacts does not retrieve or judge the results.

### Preparing the local detector

The detector uses a quantized, third-party export of the Apache 2.0-licensed [Fakespot RoBERTa model](https://huggingface.co/fakespot-ai/roberta-base-ai-text-detection-v1), run with Transformers.js and ONNX Runtime. Its approximately 125 MB model and runtime files are generated locally and are not checked into Git. On a new checkout, install Node.js, open PowerShell in `research/ai-detector`, and run:

```powershell
npm.cmd ci
npm.cmd run prepare-extension
```

The setup downloads the pinned model when it is not already cached and verifies its checksum. Reload the unpacked extension in `chrome://extensions` after preparation. Include `detector/assets/` when packaging the extension; a checkout without these generated assets will show an error if the detector is used. The [research guide](research/ai-detector/README.md) describes the limited baseline and how to reproduce it. Browser and Node.js scores can differ, including near the experimental threshold.

### Limitations

This is a lightweight heuristic: a set of transparent rules rather than a full fact-checking system. A familiar publisher can publish an error, and an unfamiliar domain is not automatically unreliable. Domain categories can be incomplete or outdated, page metadata can be missing or incorrect, and headline patterns can misread context. Treat the score as a prompt to investigate, not as a final judgment.
