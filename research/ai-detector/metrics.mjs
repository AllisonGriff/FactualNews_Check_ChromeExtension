export function summarize(rows, threshold = 0.5) {
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) throw new Error('Threshold must be between 0 and 1');
  const counts = { human: 0, ai: 0, falsePositive: 0, falseNegative: 0 };
  for (const row of rows) {
    if (!['human', 'ai'].includes(row.label) || !Number.isFinite(row.aiScore) || row.aiScore < 0 || row.aiScore > 1) throw new Error('Invalid result');
    counts[row.label]++;
    if (row.label === 'human' && row.aiScore >= threshold) counts.falsePositive++;
    if (row.label === 'ai' && row.aiScore < threshold) counts.falseNegative++;
  }
  return {
    ...counts,
    accuracy: rows.length ? (rows.length - counts.falsePositive - counts.falseNegative) / rows.length : null,
    falsePositiveRate: counts.human ? counts.falsePositive / counts.human : null,
    falseNegativeRate: counts.ai ? counts.falseNegative / counts.ai : null,
  };
}
