// Automated recording of the full demo choreography against the live
// Mutterpass portal: Registrierung (OCR → submit → PDF) first, then the
// pregnancy timeline (SSW autofilled from the scan), an Ultraschall booking
// through the task dialog onto the prefilled /termin form, and the Kind finale.
//
//   node record-demo.mjs                 # full recorded take (headless, 1440p)
//   node record-demo.mjs --dry-run       # headful, no recording, 2x pacing
//   node record-demo.mjs --scenes=5      # run a scene subset
//   node record-demo.mjs --speed=1.5     # pacing multiplier
//   node record-demo.mjs --skip-preflight
//
// Scene subsets skip earlier scenes' state (SSW, uploads, OCR session), so they
// are mainly for selector debugging.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer';
import { PuppeteerScreenRecorder } from 'puppeteer-screen-recorder';

import { BASE_URL, VIEWPORT, FPS, FFMPEG_PATH, OUT_DIR, DEMO_ACCOUNT, DEMO_LABELS } from './lib/config.mjs';
import { preflight } from './lib/preflight.mjs';
import { installOverlay, DEMO_CURSOR_STYLE } from './lib/overlay.mjs';
import { SCENES } from './lib/scenes-demo.mjs';
import { postprocess } from './lib/postprocess.mjs';
import { resetDemoAccount } from './lib/account.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Pre-recording UI login (not captured): the portal keeps auth in per-session
// server state, so the logged-in header chip must be produced in this session
// before the recorder starts.
async function loginViaDialog(page, { email, password }) {
  await page.evaluate((label) => {
    const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
    [...document.querySelectorAll('button')]
      .find((b) => b.getClientRects().length > 0 && norm(b.textContent) === label)
      ?.click();
  }, DEMO_LABELS.authLogin);

  const emailInput = await page.waitForSelector(
    `input[placeholder="${DEMO_LABELS.authEmailPlaceholder}"]`,
    { visible: true, timeout: 10000 }
  );
  await emailInput.type(email, { delay: 15 });
  const pwInput = await page.$(`input[placeholder="${DEMO_LABELS.authPasswordPlaceholder}"]`);
  await pwInput.type(password, { delay: 15 });
  await sleep(600); // flush the 300 ms debounced inputs

  // The submit is the only "Anmelden" button with w-full (header + mode pill
  // carry the same text while the dialog is open).
  await page.evaluate((label) => {
    const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
    [...document.querySelectorAll('button')]
      .find(
        (b) =>
          b.getClientRects().length > 0 &&
          norm(b.textContent) === label &&
          typeof b.className === 'string' &&
          b.className.includes('w-full')
      )
      ?.click();
  }, DEMO_LABELS.authLogin);

  await page.waitForFunction(
    (email, placeholder) =>
      !document.querySelector(`input[placeholder="${placeholder}"]`) &&
      document.body.innerText.includes(email),
    { timeout: 15000 },
    email,
    DEMO_LABELS.authEmailPlaceholder
  );
  // Let the 4s "Angemeldet als …" toast expire before the first recorded frame.
  await page
    .waitForFunction(() => !document.body.innerText.includes('Angemeldet'), { timeout: 8000 })
    .catch(() => {});
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    // Park the cursor mid-screen while hidden — the overlay starts at (0,0),
    // so the first recorded move would otherwise glide in from the top-left corner.
    window.__pitch.teleport(window.innerWidth * 0.5, window.innerHeight * 0.35);
    window.__pitch.hide();
  });
  console.log(`logged in as ${email}`);
}

const FINAL_DEST = '/home/marius/Studium/HIP/demo/registration-demo.mp4';

const argv = process.argv.slice(2);
const has = (flag) => argv.includes(flag);
const val = (name, fallback) => {
  const arg = argv.find((a) => a.startsWith(`--${name}=`));
  return arg ? arg.split('=')[1] : fallback;
};

const dryRun = has('--dry-run');
const speed = parseFloat(val('speed', dryRun ? '2' : '1'));
const sceneSpec = val('scenes', '');

function selectScenes(spec) {
  if (!spec) return SCENES;
  const wanted = new Set();
  for (const part of spec.split(',')) {
    const m = part.match(/^(\d+)-(\d+)$/);
    if (m) for (let i = +m[1]; i <= +m[2]; i++) wanted.add(i);
    else wanted.add(+part);
  }
  return SCENES.filter((s) => wanted.has(s.n));
}

const scenes = selectScenes(sceneSpec);
if (!scenes.length) {
  console.error(`no scenes match --scenes=${sceneSpec}`);
  process.exit(1);
}

if (!has('--skip-preflight')) await preflight();
// Always reset the demo account — a leftover draft/submission from a previous
// take would be restored on login and prefill the form.
await resetDemoAccount();

// Fresh throwaway profile → fresh Reflex client token → blank form every take.
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-recorder-profile-'));

const browser = await puppeteer.launch({
  headless: !dryRun || has('--headless'),
  userDataDir,
  args: [
    `--window-size=${VIEWPORT.width},${VIEWPORT.height}`,
    '--force-device-scale-factor=1',
    '--hide-scrollbars',
    '--no-sandbox',
    '--lang=de-DE',
  ],
});

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const rawFile = path.join(OUT_DIR, `registration-demo-${stamp}.mp4`);

let recorder = null;
let exitCode = 0;

try {
  const page = await browser.newPage();
  await page.setViewport({ ...VIEWPORT, deviceScaleFactor: 1 });
  await page.setExtraHTTPHeaders({ 'Accept-Language': 'de-DE,de;q=0.9' });

  const ctx = {
    page,
    speed,
    // Cursor/typing rhythm of final_registration_demo.html.
    defaults: { moveMs: 900, moveClickMs: 800, clickAfterMs: 360, typeCps: 42 },
    marks: { recordStartMs: 0, ocrStartMs: 0, ocrEndMs: 0 },
    log: (msg) => console.log(msg),
  };

  await page.goto(BASE_URL, { waitUntil: 'networkidle2', timeout: 30000 });
  await installOverlay(page, DEMO_CURSOR_STYLE);
  await loginViaDialog(page, DEMO_ACCOUNT);

  if (!dryRun) {
    recorder = new PuppeteerScreenRecorder(page, {
      fps: FPS,
      ffmpeg_Path: FFMPEG_PATH,
      videoFrame: { width: VIEWPORT.width, height: VIEWPORT.height },
      videoCrf: 18,
      videoCodec: 'libx264',
      // veryfast keeps CPU/RAM pressure low — this machine currently crashes
      // heavy processes (failing RAM suspected); slow encoding lost two takes.
      videoPreset: 'veryfast',
      videoBitrate: 0,
      autopad: { color: '#ffffff' },
      recordDurationLimit: 480,
    });
    await recorder.start(rawFile);
  }
  ctx.marks.recordStartMs = Date.now();

  for (const scene of scenes) {
    const t0 = Date.now();
    console.log(`scene ${scene.n} (${scene.name})…`);
    await scene.fn(ctx);
    console.log(`scene ${scene.n} done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  }

  if (recorder) {
    await recorder.stop();
    recorder = null;
    console.log(`raw take: ${rawFile}`);
    // No OCR time-lapse for the demo cut — remux + copy only.
    await postprocess(rawFile, { waitStart: 0, waitEnd: 0 }, {
      timelapse: false,
      destPath: FINAL_DEST,
      maxFinalSeconds: 300,
    });
  } else {
    const total = (Date.now() - ctx.marks.recordStartMs) / 1000;
    console.log(`dry-run finished in ${total.toFixed(1)}s at ${speed}x`);
    console.log(`estimated final length at 1x: ~${(total * speed).toFixed(0)}s`);
  }
} catch (err) {
  exitCode = 1;
  console.error('take failed:', err);
  if (recorder) {
    try { await recorder.stop(); } catch {}
  }
} finally {
  await browser.close();
  fs.rmSync(userDataDir, { recursive: true, force: true });
}

process.exit(exitCode);
