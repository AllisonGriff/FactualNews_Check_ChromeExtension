import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const assets = resolve(root, '../../detector/assets');
const revision = 'e2fddfefe101446f4626061424e156c9058092e0';
const repo = 'hbhanushali/fakespot-ai-detector-onnx';
const cache = resolve(root, '.cache/models', repo, revision);
const modelFiles = ['config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/model_quantized.onnx'];
const expectedHash = '281ef30951446c20ef87a2dc3f37d8c68d17a241fee6b57adc13b78d162cd563';

for (const file of modelFiles) {
  const destination = resolve(assets, 'models/fakespot', file);
  await mkdir(dirname(destination), { recursive: true });
  let bytes;
  try {
    bytes = await readFile(resolve(cache, file));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const url = `https://huggingface.co/${repo}/resolve/${revision}/${file}`;
    console.log(`Downloading ${file}...`);
    const response = await fetch(url, { signal: AbortSignal.timeout(300000) });
    if (!response.ok) throw new Error(`Could not download ${file}: HTTP ${response.status}`);
    bytes = Buffer.from(await response.arrayBuffer());
  }
  if (file.endsWith('.onnx') && createHash('sha256').update(bytes).digest('hex') !== expectedHash) {
    throw new Error('Model checksum does not match the expected pinned file.');
  }
  await writeFile(destination, bytes);
  console.log(`Prepared ${file}`);
}
const vendor = resolve(assets, 'vendor');
await mkdir(vendor, { recursive: true });
for (const file of ['transformers.min.js', 'ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm']) {
  await copyFile(resolve(root, 'node_modules/@huggingface/transformers/dist', file), resolve(vendor, file));
}
await copyFile(resolve(root, 'node_modules/onnxruntime-web/dist/ort.bundle.min.mjs'), resolve(vendor, 'ort.bundle.min.mjs'));
console.log('Local detector assets are ready. Reload the extension in Chrome.');
