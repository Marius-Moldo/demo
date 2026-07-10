// Reference-screenshot capture of the live Mutterpass portal.
//
//   node capture-screenshots.mjs                 # headless, writes PNGs to ../reference-screenshots
//   node capture-screenshots.mjs --headful       # watch it run
//   node capture-screenshots.mjs --skip-preflight
//
// These PNGs are *reference material* for hand-building the new walkthrough
// demo (demo/registration-demo.html); they are not embedded anywhere.
//
// It reuses the pitch-recorder harness (config/actions/scenes/signature) and
// only swaps video recording for page.screenshot() calls, adding captures for
// the two transient "money shots" the recorder never freezes: the mid-OCR scan
// overlay and the signature modal.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

import { BASE_URL, VIEWPORT, DEMO_DATA, LABELS } from './lib/config.mjs';
import { preflight } from './lib/preflight.mjs';
import { installOverlay } from './lib/overlay.mjs';
import {
  scene01Landing,
  scene02EnterRegistration,
  scene03UploadScans,
  scene05PatientData,
  scene06Anamnese,
  scene07Pregnancy,
  scene10PregnancyPage,
} from './lib/scenes.mjs';
import {
  sleep,
  pace,
  asElement,
  clickEl,
  clickByText,
  waitForText,
  waitForTextGone,
  smoothScrollBy,
  scrollIntoView,
  moveCursorTo,
  typeSlowly,
} from './lib/actions.mjs';
import { signSignature } from './lib/signature.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);

const REF_DIR = path.resolve(HERE, '../reference-screenshots');
fs.mkdirSync(REF_DIR, { recursive: true });

let shotN = 0;
async function shot(page, name, { full = true } = {}) {
  // Drop the fake cursor so reference frames are clean, then let it fade out.
  await page.evaluate(() => {
    try {
      window.__pitch && window.__pitch.hide();
    } catch (e) {}
  });
  await sleep(280);
  const n = String(++shotN).padStart(2, '0');
  const file = path.join(REF_DIR, `${n}-${name}.png`);
  await page.screenshot({ path: file, fullPage: full });
  console.log(`  shot → ${path.relative(process.cwd(), file)}`);
}

// scenes.mjs keeps clickLink private; re-implement the same "first visible <a>
// with this href" click for the closing pregnancy/child beats.
async function clickLink(ctx, href, opts = {}) {
  const el = await asElement(
    ctx.page,
    (href) =>
      [...document.querySelectorAll(`a[href="${href}"]`)].find(
        (a) => a.getClientRects().length > 0
      ) ?? null,
    href
  );
  if (!el) throw new Error(`no visible link to ${href}`);
  await clickEl(ctx, el, { after: 500, ...opts });
  await el.dispose();
}

if (!has('--skip-preflight')) {
  try {
    await preflight();
  } catch (err) {
    console.warn('preflight warning (continuing):', err.message);
  }
}

const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pitch-capture-profile-'));
const browser = await puppeteer.launch({
  headless: !has('--headful'),
  userDataDir,
  args: [
    `--window-size=${VIEWPORT.width},${VIEWPORT.height}`,
    '--force-device-scale-factor=1',
    '--hide-scrollbars',
    '--no-sandbox',
    '--lang=de-DE',
  ],
});

let exitCode = 0;
try {
  const page = await browser.newPage();
  await page.setViewport({ ...VIEWPORT, deviceScaleFactor: 1 });
  await page.setExtraHTTPHeaders({ 'Accept-Language': 'de-DE,de;q=0.9' });
  await page.goto(BASE_URL, { waitUntil: 'networkidle2', timeout: 30000 });
  await installOverlay(page);

  // speed=1 matches the proven recorder timings (react-signature-canvas needs
  // the slower pen cadence to register strokes); the OCR wait dominates anyway.
  const ctx = { page, speed: 1, marks: {}, log: (m) => console.log(m) };

  // ── Landing ────────────────────────────────────────────────────────────
  console.log('landing…');
  await scene01Landing(ctx);
  await shot(page, 'landing-pregnancy');

  // ── Registration: empty upload panel ───────────────────────────────────
  console.log('registration / upload…');
  await scene02EnterRegistration(ctx);
  await shot(page, 'registration-upload-empty');

  // ── Registration: four staged scans ─────────────────────────────────────
  await scene03UploadScans(ctx);
  await shot(page, 'upload-staged');

  // ── OCR: freeze the scan overlay, then the auto-filled result ────────────
  console.log('OCR extraction…');
  await clickByText(ctx, 'button', LABELS.processImages, { mode: 'startsWith', after: 200 });
  await waitForText(ctx, LABELS.ocrReading, { timeout: 15000 });
  await shot(page, 'ocr-scanning', { full: false });
  for (let i = 0; i < 120; i++) {
    const reading = await page.evaluate(
      (t) => document.body.innerText.includes(t),
      LABELS.ocrReading
    );
    if (!reading) break;
    await sleep(1500);
  }
  await waitForTextGone(ctx, LABELS.ocrReading, { timeout: 5000 });
  await shot(page, 'ocr-result-scan-badges'); // green banner + amber "Scan" badges

  // ── Tab 1: Patientendaten (accept badges, fill contact + GP) ─────────────
  console.log('patient data…');
  await scene05PatientData(ctx);
  await shot(page, 'tab-patientendaten');

  // ── Tab 2: Anamnese ──────────────────────────────────────────────────────
  console.log('anamnese…');
  await scene06Anamnese(ctx);
  await shot(page, 'tab-anamnese');

  // ── Tab 3: Schwangerschaft ───────────────────────────────────────────────
  console.log('schwangerschaft…');
  await scene07Pregnancy(ctx);
  await shot(page, 'tab-schwangerschaft');

  // ── Tab 4: Einverständnis (consent declaration + signature modal) ────────
  // Inlined from scene08Consent so the transient signature modal is frozen.
  console.log('consent + signature…');
  await clickByText(ctx, 'button', LABELS.tabConsent, { after: 450 });

  const gpToggle = await asElement(ctx.page, (rowText) => {
    const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
    const span = [...document.querySelectorAll('span')].find(
      (s) => s.getClientRects().length > 0 && norm(s.textContent) === rowText
    );
    return span ? span.parentElement.querySelector('button') : null;
  }, LABELS.consentIncludeGp);
  if (gpToggle) {
    await clickEl(ctx, gpToggle, { after: 500 });
    await gpToggle.dispose();
  }

  await clickByText(ctx, 'button', LABELS.addInstitution, { after: 600 });
  const rowSelect = await asElement(ctx.page, () => {
    const selects = [...document.querySelectorAll('select')].filter((s) =>
      [...s.options].some((o) => o.value === 'Hebamme')
    );
    return selects[selects.length - 1] ?? null;
  });
  if (rowSelect) {
    await scrollIntoView(ctx, rowSelect);
    await moveCursorTo(ctx, rowSelect);
    await rowSelect.select(LABELS.midwifeOption);
    await sleep(450 / ctx.speed + 150);
    const rowCard = await asElement(ctx.page, (sel) => sel.closest('.p-5'), rowSelect);
    await rowSelect.dispose();
    if (rowCard) {
      const rowInputs = await rowCard.$$('input');
      const rowValues = [DEMO_DATA.midwife.name, DEMO_DATA.midwife.phone, DEMO_DATA.midwife.address];
      for (const [i, input] of rowInputs.slice(0, 3).entries()) {
        await typeSlowly(ctx, input, rowValues[i]);
        await input.dispose();
      }
      await rowCard.dispose();
    }
  }

  await smoothScrollBy(ctx, 500, 800);
  await shot(page, 'tab-einverstaendnis');

  await clickByText(ctx, 'button', LABELS.signButton, { mode: 'exact', after: 500 });
  await signSignature(ctx);
  await shot(page, 'signature-modal', { full: false });
  await clickByText(ctx, 'button', LABELS.signDone, { mode: 'exact', after: 400 });
  try {
    await waitForText(ctx, LABELS.signedBadge, { timeout: 8000 });
  } catch (e) {
    console.warn('  signed badge not confirmed — continuing to capture remaining screens');
  }

  // ── Tab 5: Zusammenfassung + submit success toast ────────────────────────
  console.log('summary + submit…');
  await clickByText(ctx, 'button', LABELS.tabSummary, { after: 450 });
  await smoothScrollBy(ctx, 250, 600);
  await shot(page, 'tab-zusammenfassung');
  await smoothScrollBy(ctx, 600, 900);
  await clickByText(ctx, 'button', LABELS.finishButton, { after: 300 });
  await waitForText(ctx, LABELS.savedToast, { timeout: 20000 });
  await shot(page, 'success-toast', { full: false });

  // ── Pregnancy tracker page ───────────────────────────────────────────────
  console.log('pregnancy page…');
  await scene10PregnancyPage(ctx);
  await shot(page, 'schwangerschaft-page');

  // ── Landing "Nach der Geburt" + child (U1–U9) page ───────────────────────
  console.log('after-birth + child page…');
  await page.evaluate(() => window.scrollTo(0, 0));
  await clickLink(ctx, '/', { after: 600 });
  await waitForText(ctx, LABELS.landingHeading, { timeout: 15000 });
  await clickByText(ctx, 'button', LABELS.toggleAfterBirth, { after: 700 });
  await shot(page, 'landing-after-birth');
  await clickLink(ctx, '/kind', { after: 800 });
  await waitForText(ctx, 'U1', { timeout: 15000 });
  await smoothScrollBy(ctx, 500, 1000);
  await shot(page, 'kind-page');

  console.log(`\n✓ captured ${shotN} reference screenshots → ${REF_DIR}`);
} catch (err) {
  exitCode = 1;
  console.error('capture failed:', err);
} finally {
  await browser.close();
  fs.rmSync(userDataDir, { recursive: true, force: true });
}

process.exit(exitCode);
