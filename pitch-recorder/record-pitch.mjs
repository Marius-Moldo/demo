// Automated pitch-video recording of the live Mutterpass portal.
//
//   node record-pitch.mjs                 # full recorded take (headless, 1440p)
//   node record-pitch.mjs --dry-run       # headful, no recording, 2x pacing
//   node record-pitch.mjs --scenes=8      # run a scene subset (e.g. iterate on the signature)
//   node record-pitch.mjs --speed=1.5     # pacing multiplier
//   node record-pitch.mjs --skip-preflight
//
// Scene subsets skip earlier scenes' state: --scenes=5-9 works only after OCR
// ran in the same session, so subsets are mainly for selector debugging.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer';
import { PuppeteerScreenRecorder } from 'puppeteer-screen-recorder';

import { BASE_URL, VIEWPORT, FPS, FFMPEG_PATH, OUT_DIR } from './lib/config.mjs';
import { preflight } from './lib/preflight.mjs';
import { installOverlay } from './lib/overlay.mjs';
import { SCENES } from './lib/scenes.mjs';
import { postprocess } from './lib/postprocess.mjs';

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

// Fresh throwaway profile → fresh Reflex client token → blank form every take.
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pitch-recorder-profile-'));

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
const rawFile = path.join(OUT_DIR, `registration-pitch-${stamp}.mp4`);

let recorder = null;
let exitCode = 0;

try {
  const page = await browser.newPage();
  await page.setViewport({ ...VIEWPORT, deviceScaleFactor: 1 });
  await page.setExtraHTTPHeaders({ 'Accept-Language': 'de-DE,de;q=0.9' });

  const ctx = {
    page,
    speed,
    marks: { recordStartMs: 0, ocrStartMs: 0, ocrEndMs: 0 },
    log: (msg) => console.log(msg),
  };

  await page.goto(BASE_URL, { waitUntil: 'networkidle2', timeout: 30000 });
  await installOverlay(page);

  if (!dryRun) {
    recorder = new PuppeteerScreenRecorder(page, {
      fps: FPS,
      ffmpeg_Path: FFMPEG_PATH,
      videoFrame: { width: VIEWPORT.width, height: VIEWPORT.height },
      videoCrf: 18,
      videoCodec: 'libx264',
      videoPreset: 'slow',
      videoBitrate: 0,
      autopad: { color: '#ffffff' },
      recordDurationLimit: 360,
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
    const { recordStartMs, ocrStartMs, ocrEndMs } = ctx.marks;
    const waitStart = ocrStartMs > 0 ? (ocrStartMs - recordStartMs) / 1000 : 0;
    const waitEnd = ocrEndMs > 0 ? (ocrEndMs - recordStartMs) / 1000 : 0;
    console.log(`raw take: ${rawFile}`);
    await postprocess(rawFile, { waitStart, waitEnd });
  } else {
    const total = (Date.now() - ctx.marks.recordStartMs) / 1000;
    const ocrWait = (ctx.marks.ocrEndMs - ctx.marks.ocrStartMs) / 1000;
    const estimated = (total - Math.max(0, ocrWait)) * speed + 5;
    console.log(`dry-run finished in ${total.toFixed(1)}s at ${speed}x`);
    if (ctx.marks.ocrEndMs > 0) {
      console.log(
        `estimated final-cut length at 1x with OCR time-lapse: ~${estimated.toFixed(0)}s ` +
        `(target ≤ 75s)`
      );
    }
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
