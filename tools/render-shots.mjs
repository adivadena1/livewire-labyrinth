// Capture the four submission screenshots from the real game in headless
// Chromium via the DevTools protocol pipe. The game must be served locally
// (node serve.ts --port 8123) and reachable as maze.local through the local
// SOCKS shim used by this workspace. Also reports any console errors.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HOME = homedir();
const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const profile = join(HOME, 'workspace/makefun/livewire-shots-profile');
mkdirSync(profile, { recursive: true });
mkdirSync(join(repo, 'screenshots'), { recursive: true });

const chrome = spawn(
  '/opt/hatch/bin/hatch-chromium-sandbox',
  [
    `--hatch-sandbox-proxy=socks5:${join(HOME, 'temporary/proxy-maze.sock')}`,
    `--user-data-dir=${profile}`,
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--hide-scrollbars',
    '--window-size=1280,480',
    '--remote-debugging-pipe',
    'about:blank',
  ],
  { stdio: ['ignore', 'pipe', 'pipe', 'pipe', 'pipe'] },
);

const writeFd = chrome.stdio[3];
const readFd = chrome.stdio[4];
let buffer = Buffer.alloc(0);
let nextId = 1;
const pending = new Map();
const waiters = [];
const consoleProblems = [];

readFd.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  let at;
  while ((at = buffer.indexOf(0)) >= 0) {
    const raw = buffer.subarray(0, at).toString('utf8');
    buffer = buffer.subarray(at + 1);
    if (!raw) continue;
    const msg = JSON.parse(raw);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
      continue;
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      consoleProblems.push(`exception: ${msg.params.exceptionDetails?.text ?? 'unknown'}`);
    }
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      consoleProblems.push(`log: ${msg.params.entry.text}`);
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      consoleProblems.push('console.error call');
    }
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (waiters[i].method === msg.method && waiters[i].sessionId === msg.sessionId) {
        waiters[i].resolve(msg);
        waiters.splice(i, 1);
      }
    }
  }
});

function send(method, params = {}, sessionId = undefined) {
  const id = nextId++;
  const msg = { id, method, params };
  if (sessionId) msg.sessionId = sessionId;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    writeFd.write(`${JSON.stringify(msg)}\0`);
  });
}
const waitEvent = (method, sessionId) =>
  new Promise((resolve) => waiters.push({ method, sessionId, resolve }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const targets = await send('Target.getTargets');
let targetId = targets.result.targetInfos.find((t) => t.type === 'page')?.targetId;
if (!targetId) {
  const created = await send('Target.createTarget', { url: 'about:blank' });
  targetId = created.result.targetId;
}
const attached = await send('Target.attachToTarget', { targetId, flatten: true });
const sessionId = attached.result.sessionId;
await send('Page.enable', {}, sessionId);
await send('Runtime.enable', {}, sessionId);
await send('Log.enable', {}, sessionId);
await send(
  'Emulation.setDeviceMetricsOverride',
  { width: 1280, height: 480, deviceScaleFactor: 1, mobile: false },
  sessionId,
);

const shots = [
  ['1-cover.jpg', 'cover'],
  ['2-play.jpg', 'play'],
  ['3-clear.jpg', 'clear'],
  ['4-complete.jpg', 'complete'],
];
for (const [name, shot] of shots) {
  await send('Page.navigate', { url: 'about:blank' }, sessionId);
  await sleep(250);
  const loaded = waitEvent('Page.loadEventFired', sessionId);
  await send('Page.navigate', { url: `http://maze.local:8123/?shot=${shot}` }, sessionId);
  await Promise.race([loaded, sleep(10000)]);
  await sleep(800);
  const info = await send(
    'Runtime.evaluate',
    {
      expression:
        "JSON.stringify({title: document.title, w: innerWidth, h: innerHeight, canvas: document.getElementById('game')?.width})",
      returnByValue: true,
    },
    sessionId,
  );
  const capture = await send(
    'Page.captureScreenshot',
    { format: 'jpeg', quality: 84, captureBeyondViewport: false },
    sessionId,
  );
  const data = capture.result?.data;
  if (!data) throw new Error(`no screenshot data for ${name}`);
  const bytes = Buffer.from(data, 'base64');
  writeFileSync(join(repo, 'screenshots', name), bytes);
  console.log(name, bytes.length, 'bytes', info.result?.result?.value ?? '');
}

// Plain load (start screen) as a console-error check.
const loaded = waitEvent('Page.loadEventFired', sessionId);
await send('Page.navigate', { url: 'http://maze.local:8123/' }, sessionId);
await Promise.race([loaded, sleep(10000)]);
await sleep(800);

console.log(
  consoleProblems.length === 0
    ? 'CONSOLE: no errors'
    : `CONSOLE ERRORS:\n${consoleProblems.join('\n')}`,
);
await send('Browser.close');
await sleep(400);
chrome.kill('SIGTERM');
if (consoleProblems.length > 0) process.exit(1);
