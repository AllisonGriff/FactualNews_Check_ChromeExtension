import { createServer } from 'node:http';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const examples = JSON.parse(await readFile('data/examples.json', 'utf8'));
const article = examples.find(item => item.id === 'news-1-human')?.text;
if (!article) throw new Error('Run the research evaluation first to cache the test examples');
const escape = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const server = createServer((req, res) => {
  const short = req.url === '/short';
  const french = req.url === '/french';
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><html lang="${french ? 'fr' : 'en'}"><head><meta property="og:type" content="article"><title>Test article</title></head><body><article><h1>Test article</h1><p>${escape(short ? 'A short article.' : article)}</p></article></body></html>`);
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}`;
const source = resolve('../..');
const extension = resolve('.cache', `popup-extension-${process.pid}`);
await mkdir(extension, { recursive: true });
for (const name of ['popup.html', 'popup.css', 'popup.js', 'manifest.json', 'background.js', 'analyzer.js', 'author-registry.json', 'extract.js', 'content.js', 'content.css', 'icons', 'detector']) {
  await cp(resolve(source, name), resolve(extension, name), { recursive: true });
}
// A standalone popup tab is not a toolbar click and does not grant activeTab.
// The isolated test copy has explicit access only to its local test server.
const manifestPath = resolve(extension, 'manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
manifest.permissions.push('tabs');
manifest.host_permissions.push('http://127.0.0.1/*');
await writeFile(manifestPath, JSON.stringify(manifest));
let context;
try {
  context = await chromium.launchPersistentContext(resolve('.cache', `popup-smoke-${process.pid}`), {
    executablePath: resolve('.cache/browsers/chromium-1187/chrome-win/chrome.exe'),
    headless: true,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  let worker = context.serviceWorkers().find(item => item.url().endsWith('/background.js'));
  if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 15000 });
  const id = new URL(worker.url()).host;
  const tab = await context.newPage();
  await tab.goto(`${base}/article`);
  const popup = await context.newPage();
  await tab.bringToFront();
  await popup.goto(`chrome-extension://${id}/popup.html`);
  try {
    await popup.locator('#panel-result').waitFor({ state: 'visible', timeout: 12000 });
  } catch (error) {
    console.log('Popup state:', await popup.locator('body').innerText());
    console.log('Tabs:', await popup.evaluate(() => chrome.tabs.query({ active: true, currentWindow: true })));
    throw error;
  }
  await popup.locator('#check-ai-writing').focus();
  await popup.keyboard.press('Enter');
  assert.equal(await popup.evaluate(() => document.activeElement.id), 'check-ai-writing');
  await popup.waitForFunction(() => /No strong AI writing indicators detected\.|Possible AI writing detected\./.test(document.querySelector('#ai-writing-result').textContent), { timeout: 90000 });
  console.log('Popup article detection:', await popup.locator('#ai-writing-result').innerText());
  assert.match(await popup.locator('#ai-writing-result').innerText(), /No strong AI writing indicators detected/);

  await tab.goto(`${base}/short`);
  await tab.bringToFront();
  await popup.locator('#refresh').click();
  await popup.locator('#panel-result').waitFor({ state: 'visible' });
  await popup.locator('#check-ai-writing').click();
  await popup.waitForFunction(() => document.querySelector('#ai-writing-result').textContent.includes('fewer than 100 readable words'));
  console.log('Short article:', await popup.locator('#ai-writing-result').innerText());

  await tab.goto(`${base}/french`);
  await tab.bringToFront();
  await popup.locator('#refresh').click();
  await popup.locator('#panel-result').waitFor({ state: 'visible' });
  await popup.locator('#check-ai-writing').click();
  await popup.waitForFunction(() => document.querySelector('#ai-writing-result').textContent.includes('only supports English'));
  console.log('Unsupported language:', await popup.locator('#ai-writing-result').innerText());

  await tab.goto(`${base}/article`);
  await tab.bringToFront();
  await popup.locator('#refresh').click();
  await popup.waitForFunction(() => document.querySelector('#refresh').getAttribute('aria-disabled') !== 'true');
  await popup.locator('#check-ai-writing').click();
  await popup.waitForFunction(() => document.querySelector('#ai-writing-result').textContent.includes('Checking the article locally'));
  await tab.goto(`${base}/short`);
  await popup.waitForFunction(() => document.querySelector('#ai-writing-result').textContent.includes('The page changed'), { timeout: 90000 });
  console.log('Navigation:', await popup.locator('#ai-writing-result').innerText());
} finally {
  await context?.close();
  await new Promise(ok => server.close(ok));
}
