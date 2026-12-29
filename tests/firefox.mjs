// Steuert Firefox für tests/browser.mjs. Diese Datei und .github/workflows/test.yml sind in allen Büchern identisch:
// in fastapi_book ändern, dann scripts/copy-shared.sh ausführen.
// Braucht Node ab Version 22, Firefox und Internet (Pyodide und CheerpJ kommen vom CDN).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const BOOK = new URL('../book/', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const PORT = 8123;
const DEBUG_PORT = 9223;

const server = createServer(async ({ url, headers }, response) => {
  try {
    const file = join(BOOK, decodeURIComponent(new URL(url, 'http://x').pathname));
    const data = await readFile(file);
    const type = { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' };
    // CheerpJ lädt jar-Dateien in Teilen, wie bei GitHub Pages.
    const range = headers.range?.match(/^bytes=(\d+)-(\d*)$/);
    if (range) {
      const from = Number(range[1]);
      const part = data.subarray(from, range[2] ? Number(range[2]) + 1 : undefined);
      response.writeHead(206, { ...type, 'content-length': part.length, 'content-range': `bytes ${from}-${from + part.length - 1}/${data.length}` }).end(part);
    } else {
      response.writeHead(200, { ...type, 'content-length': data.length, 'accept-ranges': 'bytes' }).end(data);
    }
  } catch {
    response.writeHead(404).end();
  }
}).listen(PORT, '127.0.0.1');

// Firefox wird über WebDriver BiDi gesteuert.
const profile = await mkdtemp(join(tmpdir(), 'firefox-'));
const firefox = spawn('firefox', ['--headless', '--no-remote', '--profile', profile, `--remote-debugging-port=${DEBUG_PORT}`, 'about:blank'], { stdio: 'ignore' });

const connect = async () => {
  for (let i = 0; i < 60; i++) {
    const socket = new WebSocket(`ws://127.0.0.1:${DEBUG_PORT}/session`);
    const open = await new Promise((resolve) => {
      socket.onopen = () => resolve(true);
      socket.onerror = () => resolve(false);
    });
    if (open) return socket;
    await sleep(500);
  }
  throw new Error('Firefox startet nicht.');
};

const start = async () => {
  const socket = await connect();
  const pending = new Map();
  let id = 0;
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    pending.get(message.id)?.(message);
    pending.delete(message.id);
  };
  const send = async (method, params) => {
    const message = await new Promise((resolve) => {
      pending.set(++id, resolve);
      socket.send(JSON.stringify({ id, method, params }));
    });
    if (message.type === 'error') throw new Error(`${method}: ${message.message}`);
    return message.result;
  };
  await send('session.new', { capabilities: {} });
  const { context } = (await send('browsingContext.getTree', {})).contexts[0];

  // Führt eine Funktion in der Seite aus. Argumente und Ergebnis gehen als JSON hin und zurück.
  const inPage = async (fn, ...args) => {
    const expression = `JSON.stringify((${fn})(...${JSON.stringify(args)}) ?? null)`;
    const result = await send('script.evaluate', { expression, target: { context }, awaitPromise: false });
    if (result.type !== 'success') throw new Error(result.exceptionDetails.text);
    return JSON.parse(result.result.value);
  };
  const open = (page) => send('browsingContext.navigate', { context, url: `http://127.0.0.1:${PORT}/${page}`, wait: 'complete' });
  const press = (...keys) => send('input.performActions', {
    context,
    actions: [{ type: 'key', id: 'keyboard', actions: keys.flatMap((value) => [{ type: 'keyDown', value }, { type: 'keyUp', value }]) }],
  });
  const click = (x, y) => send('input.performActions', {
    context,
    actions: [{ type: 'pointer', id: 'mouse', actions: [{ type: 'pointerMove', x, y }, { type: 'pointerDown', button: 0 }, { type: 'pointerUp', button: 0 }] }],
  });
  const until = async (expected, fn, ...args) => {
    let actual;
    for (let i = 0; i < 300; i++) {
      actual = await inPage(fn, ...args);
      if (expected.test(actual)) return;
      await sleep(200);
    }
    assert.match(String(actual), expected);
  };

  const setCode = (selector, code) => inPage((selector, code) => {
    const block = document.querySelector(selector);
    block.textContent = code;
    block.dispatchEvent(new Event('input', { bubbles: true }));
    block.focus();
    getSelection().selectAllChildren(block);
    getSelection().collapseToEnd();
  }, selector, code);
  const getCode = (selector) => inPage((selector) => document.querySelector(selector).innerText.trimEnd(), selector);
  const clickButton = (selector, title) => inPage((selector, title) => {
    document.querySelector(selector).parentElement.querySelector(`.buttons [title^="${title}"]`).click();
  }, selector, title);
  const visit = (address) => inPage((address) => {
    const form = document.querySelector('.http-address');
    form.querySelector('input').value = address;
    form.querySelector('button').click();
  }, address);
  const messages = () => [...document.querySelectorAll('.http-window')[0].querySelectorAll('.http-text')].map((e) => e.textContent).join('\n');
  const tab = () => document.querySelector('.http-tab').textContent;
  const terminal = () => document.querySelector('.http-browser > .py-output').textContent;

  return { open, press, click, inPage, until, setCode, getCode, clickButton, visit, messages, tab, terminal };
};

export const testBook = async (run) => {
  try {
    await run(await start());
    console.log('Alles in Ordnung.');
  } finally {
    firefox.kill('SIGKILL');
    server.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  process.exit();
};
