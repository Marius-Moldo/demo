// Scene script for the restructured demo choreography on the live portal:
// Registrierung (OCR → submit → PDF) first, then the pregnancy timeline with
// the SSW already autofilled from the scan, an Ultraschall booking via the
// task-detail dialog, and the Kind finale.

import {
  pace,
  sleep,
  byText,
  asElement,
  clickEl,
  clickByText,
  waitForText,
  smoothScrollBy,
  scrollIntoView,
  moveCursorTo,
  typeSlowly,
  fillByLabelIfEmpty,
  gotoTab,
  inputByLabel,
} from './actions.mjs';
import { signSignature } from './signature.mjs';
import { playPdfScene } from './pdfscene.mjs';
import { scene03UploadScans } from './scenes.mjs';
import { LABELS, DEMO_ACCOUNT, DEMO_LABELS as L, DEMO_STORY as STORY } from './config.mjs';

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

// yes_no_row toggle: label span → sibling container → its toggle button.
async function toggleYesNo(ctx, rowText, opts = {}) {
  const el = await asElement(
    ctx.page,
    (rowText) => {
      const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
      const span = [...document.querySelectorAll('span')].find(
        (s) => s.getClientRects().length > 0 && norm(s.textContent) === norm(rowText)
      );
      return span ? span.parentElement.querySelector('button') : null;
    },
    rowText
  );
  if (!el) throw new Error(`toggleYesNo: row "${rowText}" not found`);
  await clickEl(ctx, el, opts);
  await el.dispose();
}

// Landing card hover + click (cards are a[href] with an h3 title).
async function clickLandingCard(ctx, href, title) {
  const card = await byText(ctx.page, `a[href="${href}"] h3`, title);
  if (card) {
    await scrollIntoView(ctx, card);
    await moveCursorTo(ctx, card, { ms: 1000 });
    await card.dispose();
    await pace(ctx, 250);
  }
  await clickLink(ctx, href, { ms: 250, after: 300 });
}

/* 1. landing → "Registrierung" card → upload UI */
export async function scene01LandingToRegistration(ctx) {
  await waitForText(ctx, L.landingHeading, { timeout: 20000 });
  await ctx.page.evaluate(() => window.__pitch.show());
  await pace(ctx, 1100);
  await clickLandingCard(ctx, '/registrierung', L.cardRegistration);
  await ctx.page.waitForSelector('#camera-upload-wrap', { timeout: 15000 });
  await pace(ctx, 1300);
}

/* 2. upload scans — identical beats to the old pitch (chips pop in one by one) */
export const scene02UploadScans = scene03UploadScans;

/* 3. OCR extraction — enriched demo fixture answers near-instantly, but the
   scene tolerates the real backend path (minutes) too. Completion signal is the
   success bar ("4 Seite(n) verarbeitet, N Feld(er) übernommen"); scanned fields
   get a green review border, there are no confirm badges anymore. */
export async function scene03Extraction(ctx) {
  const marker = () =>
    ctx.page.evaluate(() => {
      const t = document.body.innerText;
      if (t.includes('Feld(er) übernommen')) return 'done';
      if (t.includes('Mutterpass wird gelesen')) return 'reading';
      if (/fehlgeschlagen|nicht erreichbar|kein Mutterpass-Feld/.test(t)) return 'error';
      return '';
    });

  ctx.marks.ocrStartMs = Date.now();
  let state = '';
  // The click can be swallowed by a mid-render frame — re-click until the
  // processing state (or the instant fixture result) actually shows up.
  for (let attempt = 0; attempt < 3 && !state; attempt++) {
    if (attempt > 0) ctx.log(`  process click attempt ${attempt + 1}`);
    await clickByText(ctx, 'button', LABELS.processImages, { mode: 'startsWith', after: 200 });
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      state = await marker();
      if (state) break;
      await sleep(300);
    }
  }
  if (state === 'reading' || state === '') {
    await ctx.page.waitForFunction(
      (t) => document.body.innerText.includes(t),
      { timeout: 240000 },
      'Feld(er) übernommen'
    );
    state = 'done';
  }
  if (state === 'error') {
    const err = await ctx.page.evaluate(() => document.body.innerText.slice(0, 2000));
    throw new Error(`OCR failed on the portal side:\n${err}`);
  }
  ctx.marks.ocrEndMs = Date.now();
  ctx.log(
    `  OCR done in ${((ctx.marks.ocrEndMs - ctx.marks.ocrStartMs) / 1000).toFixed(1)}s`
  );
  await pace(ctx, 600);
  // Glance down the autofilled form like the mock's fillPanel beat.
  await smoothScrollBy(ctx, 500, 900);
  await pace(ctx, 800);
}

/* 4. Patientendaten: type mobil + e-mail + Hausarzt card (scan fills the rest).
   The e-mail matters later: the Ultraschall booking prefills /termin from it. */
export async function scene04PatientData(ctx) {
  await fillByLabelIfEmpty(ctx, L.labelMobile, STORY.mobil);
  await fillByLabelIfEmpty(ctx, L.labelEmail, DEMO_ACCOUNT.email);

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
  // Rapid-fire beat: minimal cursor hops, very fast typing, and no debounce
  // wait between the fields — the Hausarzt is a side character, the audience
  // only needs to see that he gets added.
  const values = [STORY.gp.name, STORY.gp.address, STORY.gp.phone];
  for (const [i, input] of inputs.slice(0, 3).entries()) {
    await typeSlowly(ctx, input, values[i], {
      cps: 220,
      ms: 180,
      after: 30,
      settle: 0,
      debounceMs: i === 2 ? 450 : 0,
    });
    await input.dispose();
  }
  await gpCard.dispose();
  await pace(ctx, 300);
  // Finish the tab the natural way: "Weiter" → next tab.
  await clickByText(ctx, 'button', L.nextButton, { mode: 'exact', after: 500 });
}

/* 5. Anamnese: just arrived via "Weiter" — glance at the top, then jump
   straight to the consent tab (scan already filled everything here). */
export async function scene05AnamneseGlance(ctx) {
  await smoothScrollBy(ctx, -1e6, 600); // to top (clamped)
  await pace(ctx, 1500);
  await clickByText(ctx, 'button', L.tabConsentLabel, { after: 450 });
}

/* 6. Einverständnis: include both doctors, view the declaration, sign. */
export async function scene06Consent(ctx) {
  await waitForText(ctx, LABELS.consentIncludeGp, { timeout: 10000 });
  await pace(ctx, 500);
  await toggleYesNo(ctx, L.consentIncludeGyn, { ms: 800, after: 800 });
  await toggleYesNo(ctx, LABELS.consentIncludeGp, { ms: 700, after: 600 });
  await smoothScrollBy(ctx, 500, 800);
  await pace(ctx, 1200);
  await clickByText(ctx, 'button', LABELS.signButton, { mode: 'exact', after: 500 });
  // The pad reports the drawing to the backend via its on_end event; wait for
  // the in-dialog "Unterschrift erfasst" badge before closing, redraw once if
  // the stroke got lost (can happen under recorder load).
  for (let attempt = 0; attempt < 2; attempt++) {
    await signSignature(ctx);
    try {
      await waitForText(ctx, LABELS.signedBadge, { timeout: 6000 });
      break;
    } catch {
      ctx.log('  signature not registered — redrawing');
    }
  }
  await waitForText(ctx, LABELS.signedBadge, { timeout: 6000 });
  await pace(ctx, 500);
  await clickByText(ctx, 'button', LABELS.signDone, { mode: 'exact', after: 400 });
  await pace(ctx, 900);
}

/* 7. Zusammenfassung + submit */
export async function scene07Submit(ctx) {
  await gotoTab(ctx, LABELS.tabSummary);
  await smoothScrollBy(ctx, 600, 900);
  await pace(ctx, 1600);
  // Wait until the finish button is actually enabled (it is gated on the
  // required fields), then click — retry if the toast doesn't confirm.
  await ctx.page.waitForFunction(
    (label) => {
      const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
      const btn = [...document.querySelectorAll('button')].find(
        (b) => b.getClientRects().length > 0 && norm(b.textContent).includes(label)
      );
      return btn && !btn.disabled;
    },
    { timeout: 15000 },
    LABELS.finishButton
  );
  let confirmed = false;
  for (let attempt = 0; attempt < 3 && !confirmed; attempt++) {
    if (attempt > 0) ctx.log(`  submit click attempt ${attempt + 1}`);
    await clickByText(ctx, 'button', LABELS.finishButton, { ms: 900, after: 300 });
    confirmed = await ctx.page
      .waitForFunction(
        (t) => document.body.innerText.includes(t),
        { timeout: 12000 },
        LABELS.savedToast
      )
      .then(() => true)
      .catch(() => false);
  }
  if (!confirmed) throw new Error('submit not confirmed by success toast');
  ctx.log('  submit confirmed by success toast');
  await pace(ctx, 1100);
}

/* 8. mock finale of the registration: the PDF lands at the practice */
export async function scene08PdfScene(ctx) {
  await playPdfScene(ctx);
  await pace(ctx, 300);
}

/* 9. portal → "Ihre Schwangerschaft": the SSW hero is already set from the
   scan (fixture ss_festgestellt_ssw → schwangerschaftswoche). Linger 1 s,
   flip to the bureaucratic timeline for 2 s, then back to the medical
   appointment overview. */
export async function scene09PregnancyOverview(ctx) {
  // No hard scroll reset — clickEl glides the camera up to the home link.
  await clickLink(ctx, '/', { after: 600 });
  await waitForText(ctx, L.landingHeading, { timeout: 15000 });
  await pace(ctx, 500);
  await clickLandingCard(ctx, '/schwangerschaft', L.cardPregnancy);
  // Week-pill texts like "SSW 12-20" also contain "SSW 12", so wait for the
  // hero span whose exact text is the autofilled week.
  await ctx.page.waitForFunction(
    (heroText) => {
      const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
      return [...document.querySelectorAll('span')].some(
        (s) => s.getClientRects().length > 0 && norm(s.textContent) === heroText
      );
    },
    { timeout: 15000 },
    `${L.sswAbbr} ${STORY.ssw}`
  );
  ctx.log(`  SSW hero shows autofilled week ${STORY.ssw}`);
  await pace(ctx, 1000);
  await clickByText(ctx, 'button', L.timelineBureaucratic, { mode: 'exact', ms: 800, after: 400 });
  await pace(ctx, 2000);
  await clickByText(ctx, 'button', L.timelineMedical, { mode: 'exact', ms: 700, after: 400 });
  await pace(ctx, 700);
}

/* 10. Ultraschall-Screening I: open the task detail dialog, then book via
   "Termin vereinbaren" → /termin arrives prefilled from the registration.
   Only the top of the form is shown. */
export async function scene10UltraschallBooking(ctx) {
  const card = await byText(ctx.page, 'h4', L.taskUltrasound1, { mode: 'exact' });
  if (!card) throw new Error(`task card "${L.taskUltrasound1}" not found`);
  await clickEl(ctx, card, { ms: 900, after: 400 });
  await card.dispose();
  // The detail dialog is the fixed z-[101] panel above the card grid.
  await ctx.page.waitForFunction(
    () => !!document.querySelector('div[class*="z-[101]"]'),
    { timeout: 8000 }
  );
  await pace(ctx, 1800);
  // The card behind the dialog carries an identical "Termin vereinbaren"
  // button, so scope the lookup to the dialog panel.
  const bookBtn = await asElement(
    ctx.page,
    (label) => {
      const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
      const dlg = document.querySelector('div[class*="z-[101]"]');
      if (!dlg) return null;
      return (
        [...dlg.querySelectorAll('button')].find(
          (b) => b.getClientRects().length > 0 && norm(b.textContent).includes(norm(label))
        ) ?? null
      );
    },
    L.taskBookAppointment
  );
  if (!bookBtn) throw new Error('booking button not found in the task dialog');
  await clickEl(ctx, bookBtn, { ms: 700, after: 400 });
  await bookBtn.dispose();
  await waitForText(ctx, L.anfrageHeading, { timeout: 15000 });
  const surname = await inputByLabel(ctx.page, L.aptSurname);
  if (surname) {
    const value = await surname.evaluate((n) => n.value);
    ctx.log(`  /termin prefilled Nachname: "${value}"`);
    await surname.dispose();
  }
  // Stay on the top of the prefilled form — no scroll-through.
  await pace(ctx, 2500);
}

/* 11. after birth → Kind page → document view */
export async function scene11KindFinale(ctx) {
  await clickLink(ctx, '/', { after: 600 });
  await waitForText(ctx, L.landingHeading, { timeout: 15000 });
  await clickByText(ctx, 'button', LABELS.toggleAfterBirth, { ms: 800, after: 700 });
  await pace(ctx, 1500);
  const kindCard = await byText(ctx.page, 'a[href="/kind"] h3', '', { mode: 'startsWith' });
  if (kindCard) {
    await scrollIntoView(ctx, kindCard);
    await moveCursorTo(ctx, kindCard, { ms: 900 });
    await kindCard.dispose();
    await pace(ctx, 250);
  }
  await clickLink(ctx, '/kind', { ms: 250, after: 300 });
  await waitForText(ctx, 'U1', { timeout: 15000 });
  // The prefilled birthday speaks for itself — no cursor detour to it. Switch
  // to the documents view right away (the toggle is visible near the top), so
  // the camera never scrolls down and back up past the birthday field.
  await pace(ctx, 1000);
  await clickByText(ctx, 'button', L.kindDocsView, { mode: 'exact', ms: 700, after: 500 });
  await smoothScrollBy(ctx, 700, 1100);
  await pace(ctx, 2200);
  await ctx.page.evaluate(() => window.__pitch.hide());
  await pace(ctx, 1000);
}

export const SCENES = [
  { n: 1, name: 'landing-to-registration', fn: scene01LandingToRegistration },
  { n: 2, name: 'upload-scans', fn: scene02UploadScans },
  { n: 3, name: 'ocr-extraction', fn: scene03Extraction },
  { n: 4, name: 'patient-data', fn: scene04PatientData },
  { n: 5, name: 'anamnese-glance', fn: scene05AnamneseGlance },
  { n: 6, name: 'consent-signature', fn: scene06Consent },
  { n: 7, name: 'submit', fn: scene07Submit },
  { n: 8, name: 'pdf-scene', fn: scene08PdfScene },
  { n: 9, name: 'pregnancy-overview', fn: scene09PregnancyOverview },
  { n: 10, name: 'ultraschall-booking', fn: scene10UltraschallBooking },
  { n: 11, name: 'kind-finale', fn: scene11KindFinale },
];
