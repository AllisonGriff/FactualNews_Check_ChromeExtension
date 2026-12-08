import { env, pipeline } from '@huggingface/transformers';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { summarize } from './metrics.mjs';

const MODEL = 'hbhanushali/fakespot-ai-detector-onnx';
const MODEL_REVISION = 'e2fddfefe101446f4626061424e156c9058092e0';
const DATASET = 'brianjabarian/DetectionAI';
const DATASET_REVISION = '5610637e3df52e107e642ed151e7f842b15f79d2';
const GENERATOR = 'gpt-4.1-2025-04-14';
const THRESHOLD = 0.5; // Research baseline only, not calibrated for use on real articles.
const LIMIT = Number(process.env.NEWSFACTS_PER_CLASS || 20);
if (!Number.isInteger(LIMIT) || LIMIT < 1 || LIMIT > 100) throw new Error('NEWSFACTS_PER_CLASS must be an integer from 1 to 100');
env.cacheDir = new URL('./.cache/models/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
if (process.argv.includes('--offline')) env.allowRemoteModels = false;
const dataDir = new URL('./data/', import.meta.url);
await mkdir(dataDir, { recursive: true });

async function json(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} fetching ${url}`);
  return response.json();
}

async function loadExamples() {
  const url = `https://raw.githubusercontent.com/${DATASET}/${DATASET_REVISION}/all_json/100_ai_generated_text_only_files/generated_output_${GENERATOR}.json`;
  const data = await json(url);
  if (!Array.isArray(data)) throw new Error('Unexpected dataset structure');
  const news = data.filter(row => row.genre === 'news' && typeof row.text === 'string' && typeof row.ai_generated?.[GENERATOR] === 'string').slice(0, LIMIT);
  if (news.length !== LIMIT) throw new Error(`Expected ${LIMIT} news pairs, received ${news.length}`);
  return news.flatMap((row, index) => {
    const sourceId = `news-${index + 1}`;
    return [
      { id: `${sourceId}-human`, sourceId, label: 'human', text: row.text, generator: 'human', domain: 'news' },
      { id: `${sourceId}-ai`, sourceId, label: 'ai', text: row.ai_generated[GENERATOR], generator: GENERATOR, domain: 'news' },
    ];
  });
}

let examples;
if (process.argv.includes('--offline')) {
  examples = JSON.parse(await readFile(new URL('examples.json', dataDir), 'utf8'));
} else {
  examples = await loadExamples();
  await writeFile(new URL('examples.json', dataDir), JSON.stringify(examples, null, 2));
}
if (!examples.length || new Set(examples.map(x => x.id)).size !== examples.length) throw new Error('Empty dataset or duplicate example IDs');
console.log(`Loading quantized detector for ${examples.length} samples...`);
const detector = await pipeline('text-classification', MODEL, { dtype: 'q8', revision: MODEL_REVISION });
const results = [];
for (const [index, item] of examples.entries()) {
  // The pinned tokenizer has model_max_length 512; the pipeline truncates longer inputs.
  const output = await detector(item.text, { top_k: null });
  const predictions = Array.isArray(output[0]) ? output[0] : output;
  const ai = predictions.find(value => value.label.toLowerCase() === 'ai');
  if (!ai || !Number.isFinite(ai.score)) throw new Error(`No AI score for ${item.id}: ${JSON.stringify(predictions)}`);
  results.push({ id: item.id, sourceId: item.sourceId, label: item.label, generator: item.generator, words: item.text.trim().split(/\s+/).length, textSha256: createHash('sha256').update(item.text).digest('hex'), aiScore: ai.score });
  console.log(`${index + 1}/${examples.length} ${item.label} ${ai.score.toFixed(3)}`);
}
const report = { createdAt: new Date().toISOString(), model: MODEL, modelRevision: MODEL_REVISION, modelVariant: 'q8', dataset: DATASET, datasetRevision: DATASET_REVISION, selection: 'first matching news pairs, dataset-labeled human and GPT-4.1', threshold: THRESHOLD, truncation: 'First 512 tokens only', limitations: ['Exploratory non-random sample', 'Dataset labels and dates not independently verified', 'Potential training overlap not assessed', 'No AI-assisted or human-edited AI examples', 'Not representative of current news or AI systems', 'Threshold is not calibrated'], summary: summarize(results, THRESHOLD), results };
await writeFile(new URL('results.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report.summary, null, 2));
