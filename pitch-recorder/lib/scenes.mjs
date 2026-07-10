import {
  pace,
  sleep,
  byText,
  asElement,
  clickEl,
  clickByText,
  waitForText,
  waitForTextGone,
  smoothScrollBy,
  scrollIntoView,
  moveCursorTo,
  typeSlowly,
  fillByLabelIfEmpty,
  setDateByLabel,
  selectByLabel,
  gotoTab,
  clickAllScanBadges,
  countScanBadges,
  inputByLabel,
} from './actions.mjs';
import { signSignature } from './signature.mjs';
import { BASE_URL, DEMO_DATA, LABELS, TEST_IMAGES } from './config.mjs';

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

export async function scene01Landing(ctx) {
  await waitForText(ctx, LABELS.landingHeading, { timeout: 20000 });
  await ctx.page.evaluate(() => window.__pitch.show());
  await pace(ctx, 600);
  await smoothScrollBy(ctx, 220, 700);
  const card = await byText(ctx.page, 'a[href="/registrierung"] h3', 'Registrierung');
  if (card) {
    await moveCursorTo(ctx, card, { ms: 700 });
    await card.dispose();
  }
  await pace(ctx, 600);
}

export async function scene02EnterRegistration(ctx) {
  await clickLink(ctx, '/registrierung');
  await ctx.page.waitForSelector('#camera-upload-wrap', { timeout: 15000 });
  await pace(ctx, 450);
}

export async function scene03UploadScans(ctx) {
  // One visual click on the button, then all pages are staged back-to-back —
  // the upload zone is single-file (multiple=False), so each page goes through
  // the hidden input, but nothing waits on the server in between: the drop
  // handler kicks off each upload immediately, so the chips pop in together.
  const uploadButton = await byText(ctx.page, '#camera-upload-wrap span', LABELS.takePhoto);
  if (uploadButton) {
    await scrollIntoView(ctx, uploadButton);
    const { x, y } = await moveCursorTo(ctx, uploadButton, { ms: 600 });
    await ctx.page.evaluate((x, y) => window.__pitch.ripple(x, y), x, y);
    await uploadButton.dispose();
  }
  const stage = async (img) => {
    const input = await ctx.page.$('#camera-upload-wrap input[type="file"]');
    if (!input) throw new Error('hidden upload input not found');
    await input.uploadFile(img);
    await input.dispose();
  };
  for (const img of TEST_IMAGES) {
    await stage(img);
    await sleep(200); // let the dropzone consume the change event before restaging
  }
  // Then wait for the full chip row; re-stage any page whose change event got
  // swallowed by a mid-render frame.
  for (const [i, img] of TEST_IMAGES.entries()) {
    const chip = `mutterpass-seite-${i + 1}.jpeg`;
    try {
      await waitForText(ctx, chip, { timeout: 8000 });
    } catch {
      ctx.log(`  chip "${chip}" missing — restaging`);
      await stage(img);
      await waitForText(ctx, chip, { timeout: 15000 });
    }
  }
  await pace(ctx, 450);
}

export async function scene04Extraction(ctx) {
  await clickByText(ctx, 'button', LABELS.processImages, { mode: 'startsWith', after: 200 });
  await waitForText(ctx, LABELS.ocrReading, { timeout: 15000 });
  ctx.marks.ocrStartMs = Date.now();
  ctx.log('  OCR running…');

  // Gentle cursor drift while the real OCR call runs (compressed in post).
  const driftUntilGone = async () => {
    for (let i = 0; i < 120; i++) {
      const reading = await ctx.page.evaluate(
        (t) => document.body.innerText.includes(t),
        LABELS.ocrReading
      );
      if (!reading) return;
      await ctx.page.evaluate((i) => {
        const cx = window.innerWidth / 2 + Math.sin(i / 2.5) * window.innerWidth * 0.1;
        const cy = window.innerHeight / 2 + Math.cos(i / 3.2) * window.innerHeight * 0.1;
        window.__pitch.move(cx, cy, 1400);
      }, i);
      await sleep(1500);
    }
    throw new Error('OCR did not finish within 3 minutes');
  };
  await driftUntilGone();
  ctx.marks.ocrEndMs = Date.now();

  await waitForTextGone(ctx, LABELS.ocrReading, { timeout: 5000 });
  const badges = await countScanBadges(ctx.page);
  ctx.log(`  OCR done in ${((ctx.marks.ocrEndMs - ctx.marks.ocrStartMs) / 1000).toFixed(1)}s, ${badges} Scan badge(s) visible`);
  if (badges === 0) ctx.log('  WARNING: no Scan badges after OCR — extraction may have failed');
  await pace(ctx, 600);
}

export async function scene05PatientData(ctx) {
  await clickAllScanBadges(ctx);
  await fillByLabelIfEmpty(ctx, LABELS.labelMobile, DEMO_DATA.mobile);

  // Hausarzt card: h4 heading → card container → its three inputs in order.
  const gpCard = await asElement(ctx.page, (heading) => {
    const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
    const h4 = [...document.querySelectorAll('h4')].find(
      (h) => h.getClientRects().length > 0 && norm(h.textContent) === heading
    );
    return h4 ? h4.parentElement.parentElement : null;
  }, LABELS.gpHeading);
  if (!gpCard) throw new Error('Hausarzt card not found');
  await scrollIntoView(ctx, gpCard);
  const inputs = await gpCard.$$('input');
  if (inputs.length < 3) throw new Error(`Hausarzt card has ${inputs.length} inputs, expected 3`);
  const values = [DEMO_DATA.gp.name, DEMO_DATA.gp.address, DEMO_DATA.gp.phone];
  for (const [i, input] of inputs.slice(0, 3).entries()) {
    await typeSlowly(ctx, input, values[i]);
    await input.dispose();
  }
  await gpCard.dispose();
}

export async function scene06Anamnese(ctx) {
  await gotoTab(ctx, LABELS.tabAnamnese);
  await clickAllScanBadges(ctx);
  await selectByLabel(ctx, LABELS.labelInsurance, DEMO_DATA.insuranceStatus);
}

export async function scene07Pregnancy(ctx) {
  await gotoTab(ctx, LABELS.tabPregnancy);
  await clickAllScanBadges(ctx);
  await setDateByLabel(ctx, LABELS.labelLastPeriod, DEMO_DATA.lastPeriodIso);
}

export async function scene08Consent(ctx) {
  await gotoTab(ctx, LABELS.tabConsent);

  // Toggle "Hausärztin / Hausarzt in die Erklärung aufnehmen" to Ja.
  const gpToggle = await asElement(ctx.page, (rowText) => {
    const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
    const span = [...document.querySelectorAll('span')].find(
      (s) => s.getClientRects().length > 0 && norm(s.textContent) === rowText
    );
    if (!span) return null;
    // yes_no_row: outer div(label span, div(badge, Ja/Nein, toggle button))
    return span.parentElement.querySelector('button');
  }, LABELS.consentIncludeGp);
  if (!gpToggle) throw new Error('Hausarzt consent toggle not found');
  await clickEl(ctx, gpToggle, { after: 500 });
  await gpToggle.dispose();

  // Add a provider row and make it a Hebamme.
  await clickByText(ctx, 'button', LABELS.addInstitution, { after: 600 });
  const rowSelect = await asElement(ctx.page, () => {
    const selects = [...document.querySelectorAll('select')].filter((s) =>
      [...s.options].some((o) => o.value === 'Hebamme')
    );
    return selects[selects.length - 1] ?? null;
  });
  if (!rowSelect) throw new Error('consent provider row select not found');
  await scrollIntoView(ctx, rowSelect);
  await moveCursorTo(ctx, rowSelect);
  await rowSelect.select(LABELS.midwifeOption);
  await sleep(450 / ctx.speed + 150);

  const rowCard = await asElement(
    ctx.page,
    (sel) => sel.closest('.p-5'),
    rowSelect
  );
  await rowSelect.dispose();
  if (!rowCard) throw new Error('consent provider row container not found');
  // Row grid order: type select, name, phone, address — all four fields must be
  // filled for the entry to appear in the declaration document.
  const rowInputs = await rowCard.$$('input');
  if (rowInputs.length < 3) throw new Error('provider row inputs not found');
  const rowValues = [DEMO_DATA.midwife.name, DEMO_DATA.midwife.phone, DEMO_DATA.midwife.address];
  for (const [i, input] of rowInputs.slice(0, 3).entries()) {
    await typeSlowly(ctx, input, rowValues[i]);
    await input.dispose();
  }
  await rowCard.dispose();

  // Glance at the live declaration, then open the sign-to-draw dialog and sign.
  await smoothScrollBy(ctx, 500, 800);
  await pace(ctx, 450);
  await clickByText(ctx, 'button', LABELS.signButton, { mode: 'exact', after: 500 });
  await signSignature(ctx);
  await pace(ctx, 400);
  const btns = await ctx.page.evaluate(() =>
    [...document.querySelectorAll('button')]
      .filter((b) => b.getClientRects().length > 0)
      .map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim())
  );
  ctx.log('  DEBUG visible buttons: ' + JSON.stringify(btns));
  await clickByText(ctx, 'button', LABELS.signDone, { mode: 'exact', after: 400 });
  await waitForText(ctx, LABELS.signedBadge, { timeout: 8000 });
  await pace(ctx, 600);
}

export async function scene09Submit(ctx) {
  await gotoTab(ctx, LABELS.tabSummary);
  await smoothScrollBy(ctx, 600, 900);
  await pace(ctx, 500);
  await clickByText(ctx, 'button', LABELS.finishButton, { after: 300 });
  await waitForText(ctx, LABELS.savedToast, { timeout: 20000 });
  ctx.log('  submit confirmed by success toast');
  await pace(ctx, 1500);
}

export async function scene10PregnancyPage(ctx) {
  await clickLink(ctx, '/', { after: 600 });
  await waitForText(ctx, LABELS.landingHeading, { timeout: 15000 });
  await clickLink(ctx, '/schwangerschaft', { after: 700 });

  // Week not derived from the form — set it on the hero, then step it.
  const weekInput = await asElement(
    ctx.page,
    () =>
      [...document.querySelectorAll('input[type="number"]')].find(
        (i) => i.getClientRects().length > 0
      ) ?? null
  );
  if (weekInput) {
    const current = await weekInput.evaluate((n) => n.value);
    if (!current) await typeSlowly(ctx, weekInput, DEMO_DATA.pregnancyWeek);
    await weekInput.dispose();
    await pace(ctx, 600);
  }

  const plusButton = await asElement(ctx.page, () => {
    const svg = [...document.querySelectorAll('svg.lucide-plus')].find(
      (s) => s.getClientRects().length > 0
    );
    return svg ? svg.closest('button') : null;
  });
  if (plusButton) {
    await clickEl(ctx, plusButton, { after: 900 });
    await plusButton.dispose();
  }

  // Tick the first task card checkbox.
  const checkbox = await asElement(
    ctx.page,
    (label) =>
      [...document.querySelectorAll(`button[aria-label="${label}"]`)].find(
        (b) => b.getClientRects().length > 0
      ) ?? null,
    LABELS.markDone
  );
  if (checkbox) {
    await clickEl(ctx, checkbox, { after: 800 });
    await checkbox.dispose();
  } else {
    ctx.log('  no checkable task card found — skipping checkbox beat');
  }
  await smoothScrollBy(ctx, 400, 800);
  await pace(ctx, 600);
}

export async function scene11KindFinale(ctx) {
  await ctx.page.evaluate(() => window.scrollTo(0, 0));
  await clickLink(ctx, '/', { after: 600 });
  await waitForText(ctx, LABELS.landingHeading, { timeout: 15000 });
  await clickByText(ctx, 'button', LABELS.toggleAfterBirth, { after: 700 });
  await clickLink(ctx, '/kind', { after: 800 });
  await waitForText(ctx, 'U1', { timeout: 15000 });
  await smoothScrollBy(ctx, 700, 1400);
  await pace(ctx, 600);
  await ctx.page.evaluate(() => window.__pitch.hide());
  await pace(ctx, 1000);
}

export const SCENES = [
  { n: 1, name: 'landing', fn: scene01Landing },
  { n: 2, name: 'enter-registration', fn: scene02EnterRegistration },
  { n: 3, name: 'upload-scans', fn: scene03UploadScans },
  { n: 4, name: 'ai-extraction', fn: scene04Extraction },
  { n: 5, name: 'patient-data', fn: scene05PatientData },
  { n: 6, name: 'anamnese', fn: scene06Anamnese },
  { n: 7, name: 'pregnancy-tab', fn: scene07Pregnancy },
  { n: 8, name: 'consent', fn: scene08Consent },
  { n: 9, name: 'submit', fn: scene09Submit },
  { n: 10, name: 'pregnancy-page', fn: scene10PregnancyPage },
  { n: 11, name: 'kind-finale', fn: scene11KindFinale },
];
