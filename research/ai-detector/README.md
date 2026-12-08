# AI detector research prototype

This standalone evaluation tests a quantized third-party export of the Apache 2.0-licensed [Fakespot RoBERTa AI text detector](https://huggingface.co/fakespot-ai/roberta-base-ai-text-detection-v1), which is also used by the extension's optional local check. We have not trained our own model. The [export](https://huggingface.co/hbhanushali/fakespot-ai-detector-onnx) is pinned to a revision but has not been verified for parity with the original model.

## Run

In this directory, with Node.js installed:

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run evaluate
```

The first evaluation downloads a model, tokenizer and labeled research data. Downloads and dependencies are stored under `.cache/`, `data/`, and `node_modules/`, which are excluded from version control. Inference runs locally and does not transmit the samples to a detector service. To reuse already downloaded inputs and model files without network access, run:

```powershell
node evaluate.mjs --offline
```

The default selects 20 pairs. Set `$env:NEWSFACTS_PER_CLASS = '50'` before a fresh online run to select a different number, up to 100; offline mode always uses the existing cached examples. Results are written to `results.json` without storing full article text. The cached sample text is not included in the repository; check the underlying rights before redistribution or training use.

## Method and limits

The test uses the first matching news pairs from the publicly available [DetectionAI research data](https://github.com/brianjabarian/DetectionAI), at a pinned revision. Each pair consists of a passage labeled human and a GPT-4.1-generated version of the same topic. We did not independently verify publication dates, labels, provenance, usage rights, or whether this model's training data overlaps these samples. They are non-random and are not a held-out test for our project.

The model classifies only the first 512 tokens of each passage. A score of 0.5 or above is counted as AI for this exploratory measurement; this threshold is not calibrated. We report errors by class as well as overall accuracy. Results do not establish performance on today's articles, longer articles, other languages, other AI models, edited AI text, or human/AI collaboration. A score is not proof of authorship, disclosure, or truth.

Before relying on the extension's experimental check, collect rights-reviewed, independently labeled samples covering multiple publishers (including New Zealand), dates, generators, lengths and editing conditions. Keep related source passages in the same partition and reserve publishers and generators unseen during development for final testing. Measure false positives and false negatives, uncertainty, speed, and accessibility; compare against other detectors on exactly the same samples. Do not calibrate on the final test set. Fine-tuning has not started.

The extension's browser runtime can return different scores from this Node.js evaluation. In one local check, `news-22-human` scored about 0.690 in Node.js and 0.783 in the browser; both are false positives at 0.5. The detector remains experimental and these exploratory scores should not be interpreted as real-world accuracy estimates.

On another computer, clone or pull this repository, install Node.js, open PowerShell in `research/ai-detector`, and run `npm.cmd ci` followed by `npm.cmd run prepare-extension`. The preparation script downloads the pinned model and copies the browser runtime into the ignored `detector/assets/` directory. Then open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select the repository folder. The model is about 125 MB, so the first setup needs internet access and enough disk space. Subsequent scans run locally. To share a ready-to-install build, run the preparation step before creating a ZIP and include `detector/assets/`; exclude research caches, downloaded test data, and `node_modules`.
