// Launches an isolated headless Chrome profile and checks real extension worker inference.
import { spawn } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const extension = resolve('../..');
const profile = resolve('.cache', `chrome-smoke-${process.pid}`);
const chrome = process.env.NEWSFACTS_CHROME || resolve('.cache/browsers/chromium-1187/chrome-win/chrome.exe');
await mkdir(profile, { recursive: true });
const browser = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${profile}`, '--remote-debugging-port=0', `--disable-extensions-except=${extension}`, `--load-extension=${extension}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
const delay = ms => new Promise(resolveDelay => setTimeout(resolveDelay, ms));
let socket;
try {
  let port;
  for (let i = 0; i < 100 && !port; i++) {
    if (browser.exitCode !== null) throw new Error(`Chrome exited with ${browser.exitCode}`);
    try { port = (await readFile(resolve(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; } catch { await delay(200); }
  }
  if (!port) throw new Error('Chrome remote debugging did not start');
  const base = `http://127.0.0.1:${port}`;
  let extensionId;
  let extensionWorker;
  for (let i = 0; i < 50 && !extensionId; i++) {
    const targets = await (await fetch(`${base}/json/list`)).json();
    const sw = targets.find(target => target.type === 'service_worker' && target.url.endsWith('/background.js'));
    extensionId = sw?.url.match(/^chrome-extension:\/\/([^/]+)/)?.[1];
    extensionWorker = sw;
    if (sw) console.log(`Extension service worker: ${sw.url}`);
    if (!extensionId) await delay(200);
  }
  if (!extensionId) throw new Error('Chrome did not load the unpacked extension');
  const workerSocket = new WebSocket(extensionWorker.webSocketDebuggerUrl);
  await new Promise((ok, fail) => { workerSocket.onopen = ok; workerSocket.onerror = fail; });
  await delay(1000);
  const workerManifest = await new Promise((ok, fail) => {
    workerSocket.onmessage = event => { const data = JSON.parse(event.data); if (data.id === 1) ok(data); };
    workerSocket.onerror = fail;
    workerSocket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: 'chrome.runtime.getManifest().name', returnByValue: true } }));
  });
  if (workerManifest.result?.result?.value !== 'NewsFacts') throw new Error(`Chrome loaded a different extension: ${JSON.stringify(workerManifest)}`);
  workerSocket.close();
  const target = await (await fetch(`${base}/json/new?about:blank`, { method: 'PUT' })).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, fail) => { socket.onopen = ok; socket.onerror = fail; });
  let nextId = 1;
  const pending = new Map();
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (!pending.has(message.id)) return;
    const { ok, fail } = pending.get(message.id);
    pending.delete(message.id);
    message.error ? fail(new Error(message.error.message)) : ok(message.result);
  };
  function send(method, params = {}) {
    const id = nextId++;
    return new Promise((ok, fail) => { pending.set(id, { ok, fail }); socket.send(JSON.stringify({ id, method, params })); });
  }
  await send('Runtime.enable');
  await send('Page.navigate', { url: `chrome-extension://${extensionId}/popup.html` });
  let ready = false;
  for (let i = 0; i < 50 && !ready; i++) {
    const status = await send('Runtime.evaluate', { expression: "Boolean(globalThis.chrome?.runtime?.getURL)", returnByValue: true });
    ready = status.result.value === true;
    if (!ready) await delay(200);
  }
  if (!ready) {
    const status = await send('Runtime.evaluate', { expression: '({url: location.href, text: document.body?.innerText})', returnByValue: true });
    throw new Error(`Extension popup did not finish loading: ${JSON.stringify(status.result.value)}`);
  }
  const examples = JSON.parse(await readFile('data/examples.json', 'utf8'));
  const samples = ['news-22-human', 'news-1-human', 'news-1-ai'].map(id => examples.find(item => item.id === id));
  if (samples.some(sample => !sample)) throw new Error('Cached test samples missing');
  const expression = `new Promise((resolve, reject) => {
    const worker = new Worker(chrome.runtime.getURL('detector/worker.js'), {type:'module'});
    const timeout = setTimeout(() => reject(new Error('Worker timed out')), 90000);
    const samples = ${JSON.stringify(samples.map(sample => ({ id: sample.id, text: sample.text })))};
    const answers = [];
    worker.onerror = e => { clearTimeout(timeout); reject(new Error(e.message)); };
    worker.onmessage = e => {
      answers.push(e.data);
      if (answers.length === samples.length || !e.data.ok) { clearTimeout(timeout); worker.terminate(); resolve(answers); return; }
      const next = samples[answers.length]; worker.postMessage({type:'detect', id:next.id, text:next.text});
    };
    worker.postMessage({type:'detect',id:samples[0].id,text:samples[0].text});
  })`;
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, timeout: 100000 });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  const values = result.result.value;
  if (values?.length !== 3 || values.some(value => !value.ok || !Number.isFinite(value.score)) || values[0].score < 0.5 || values[1].score >= 0.5 || values[2].score < 0.5) throw new Error(`Unexpected worker results: ${JSON.stringify(values)}`);
  console.log(`Browser inference passed: ${JSON.stringify(values)}`);
} finally {
  socket?.close();
  browser.kill();
}
