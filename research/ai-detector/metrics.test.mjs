import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarize } from './metrics.mjs';

test('calculates both kinds of errors at the stated threshold', () => {
  const result = summarize([{ label: 'human', aiScore: 0.8 }, { label: 'human', aiScore: 0.1 }, { label: 'ai', aiScore: 0.49 }, { label: 'ai', aiScore: 0.5 }]);
  assert.deepEqual(result, { human: 2, ai: 2, falsePositive: 1, falseNegative: 1, accuracy: 0.5, falsePositiveRate: 0.5, falseNegativeRate: 0.5 });
});

test('does not invent rates for empty classes and rejects malformed scores', () => {
  assert.equal(summarize([]).accuracy, null);
  assert.equal(summarize([{ label: 'human', aiScore: 0 }]).falseNegativeRate, null);
  assert.throws(() => summarize([{ label: 'ai', aiScore: NaN }]));
  assert.throws(() => summarize([{ label: 'mixed', aiScore: 0.5 }]));
});
