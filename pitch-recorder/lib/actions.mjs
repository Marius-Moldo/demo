import { ensureOverlay } from './overlay.mjs';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// All cinematic pauses go through pace() so --speed scales the whole take.
export const pace = (ctx, ms) => sleep(ms / ctx.speed);

async function asElement(page, pageFn, ...args) {
  const handle = await page.evaluateHandle(pageFn, ...args);
  const el = handle.asElement();
  if (!el) {
    await handle.dispose();
    return null;
  }
  return el;
}

// Find the smallest visible element matching `selector` whose normalized text
// starts with / includes / equals `text`.
export async function byText(page, selector, text, { mode = 'includes', index = 0 } = {}) {
  return asElement(
    page,
    (selector, text, mode, index) => {
      const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
      const want = norm(text);
      const matches = [...document.querySelectorAll(selector)]
        .filter((el) => el.getClientRects().length > 0)
        .filter((el) => {
          const t = norm(el.textContent);
          if (mode === 'exact') return t === want;
          if (mode === 'startsWith') return t.startsWith(want);
          return t.includes(want);
        })
        .sort((a, b) => norm(a.textContent).length - norm(b.textContent).length);
      return matches[index] ?? null;
    },
    selector,
    text,
    mode,
    index
  );
}

export async function waitForText(ctx, text, { timeout = 15000 } = {}) {
  await ctx.page.waitForFunction(
    (t) => document.body && document.body.innerText.includes(t),
    { timeout },
    text
  );
}

export async function waitForTextGone(ctx, text, { timeout = 15000 } = {}) {
  await ctx.page.waitForFunction(
    (t) => document.body && !document.body.innerText.includes(t),
    { timeout },
    text
  );
}

// Eased window scroll so camera movement looks deliberate, not snapped.
// The target is clamped to the scrollable range BEFORE the easing math runs
// (a sentinel like -1e6 would otherwise make the ease hit the clamp in a few
// frames — an instant snap), and long jumps get proportionally more time so a
// return to the top reads as a glide.
async function smoothScrollToY(ctx, y, ms = 700) {
  await ctx.page.evaluate(
    (y, ms, speed) =>
      new Promise((res) => {
        const startY = window.scrollY;
        const maxY = Math.max(
          0,
          (document.scrollingElement ?? document.body).scrollHeight - window.innerHeight
        );
        const dy = Math.max(0, Math.min(y, maxY)) - startY;
        if (Math.abs(dy) < 4) return res();
        const dur = Math.max(ms, Math.min(1500, 350 + Math.abs(dy) * 0.45)) / speed;
        const t0 = performance.now();
        const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
        const step = (now) => {
          const p = Math.min(1, (now - t0) / dur);
          window.scrollTo(0, startY + dy * ease(p));
          p < 1 ? requestAnimationFrame(step) : res();
        };
        requestAnimationFrame(step);
      }),
    y,
    ms,
    ctx.speed
  );
}

export async function smoothScrollBy(ctx, dy, ms = 700) {
  const y = await ctx.page.evaluate(() => window.scrollY);
  await smoothScrollToY(ctx, y + dy, ms);
}

// Scroll so the element sits in the upper-middle of the viewport — but leave
// the camera alone when it is already comfortably visible, so successive
// nearby targets don't make the page jiggle up and down.
export async function scrollIntoView(ctx, el, ms = 700) {
  const target = await el.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    if (rect.top >= window.innerHeight * 0.08 && rect.bottom <= window.innerHeight * 0.85) {
      return -1;
    }
    const ideal = window.scrollY + rect.top - window.innerHeight * 0.38;
    return Math.max(0, ideal);
  });
  if (target < 0) return;
  await smoothScrollToY(ctx, target, ms);
}

async function center(el) {
  const box = await el.boundingBox();
  if (!box) throw new Error('element has no bounding box (not visible?)');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

export async function moveCursorTo(ctx, el, { ms, settle = 80 } = {}) {
  await ensureOverlay(ctx.page);
  const { x, y } = await center(el);
  const scaledMs = (ms ?? ctx.defaults?.moveMs ?? 600) / ctx.speed;
  await ctx.page.evaluate(
    (x, y, ms) => {
      window.__pitch.show();
      window.__pitch.move(x, y, ms);
    },
    x,
    y,
    scaledMs
  );
  // Track with the real mouse so :hover styles fire along the way.
  const steps = 6;
  for (let i = 1; i <= steps; i++) {
    await ctx.page.mouse.move(x, y);
    await sleep(scaledMs / steps);
  }
  await sleep(settle / ctx.speed);
  return { x, y };
}

export async function clickEl(ctx, el, opts = {}) {
  await scrollIntoView(ctx, el, opts.scrollMs ?? 550);
  const moveMs = opts.ms ?? ctx.defaults?.moveClickMs ?? ctx.defaults?.moveMs;
  const { x, y } = await moveCursorTo(ctx, el, { ...opts, ms: moveMs });
  await ctx.page.evaluate((x, y) => window.__pitch.ripple(x, y), x, y);
  await ctx.page.mouse.click(x, y, { delay: 40 });
  await pace(ctx, opts.after ?? ctx.defaults?.clickAfterMs ?? 180);
}

export async function clickByText(ctx, selector, text, opts = {}) {
  const el = await byText(ctx.page, selector, text, opts);
  if (!el) throw new Error(`clickByText: no visible "${selector}" containing "${text}"`);
  await clickEl(ctx, el, opts);
  await el.dispose();
}

// Type into an already-located element with a visible cadence, then wait out
// the portal's 300 ms input debounce before the next interaction. Pass
// debounceMs: 0 when the next interaction is more typing — only the last field
// of a burst needs the flush.
export async function typeSlowly(ctx, el, text, { cps, debounceMs, ...clickOpts } = {}) {
  await clickEl(ctx, el, { after: 120, ...clickOpts });
  const rate = cps ?? ctx.defaults?.typeCps ?? 26;
  await ctx.page.keyboard.type(text, { delay: 1000 / rate / ctx.speed });
  await sleep((debounceMs ?? 450) / ctx.speed + 150);
}

// Find the input/select that belongs to a form_label(...) by its German text.
export async function inputByLabel(page, labelText) {
  return asElement(
    page,
    (labelText) => {
      const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
      const want = norm(labelText);
      const label = [...document.querySelectorAll('label')].find(
        (l) => l.getClientRects().length > 0 && norm(l.textContent).startsWith(want)
      );
      if (!label || !label.parentElement) return null;
      return label.parentElement.querySelector('input, select, textarea');
    },
    labelText
  );
}

export async function fillByLabelIfEmpty(ctx, labelText, value, opts = {}) {
  const el = await inputByLabel(ctx.page, labelText);
  if (!el) throw new Error(`fillByLabelIfEmpty: no input under label "${labelText}"`);
  const current = await el.evaluate((n) => n.value);
  if (current && current.trim() !== '') {
    ctx.log(`  field "${labelText}" already filled ("${current}") — skipping`);
    await el.dispose();
    return;
  }
  await typeSlowly(ctx, el, value, opts);
  await el.dispose();
}

// React-safe programmatic value set (date inputs are unreliable to keyboard-type
// across locales): use the native setter so React's onChange fires.
export async function setValueNatively(ctx, el, value) {
  await scrollIntoView(ctx, el);
  await moveCursorTo(ctx, el);
  await el.evaluate((node, value) => {
    const proto =
      node.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(node, value);
    node.dispatchEvent(new Event('input', { bubbles: true }));
    node.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
  await sleep(450 / ctx.speed + 150);
}

export async function setDateByLabel(ctx, labelText, isoValue) {
  const el = await inputByLabel(ctx.page, labelText);
  if (!el) throw new Error(`setDateByLabel: no input under label "${labelText}"`);
  const current = await el.evaluate((n) => n.value);
  if (current && current.trim() !== '') {
    ctx.log(`  date "${labelText}" already filled ("${current}") — skipping`);
  } else {
    await setValueNatively(ctx, el, isoValue);
  }
  await el.dispose();
}

export async function selectByLabel(ctx, labelText, value) {
  const el = await inputByLabel(ctx.page, labelText);
  if (!el) throw new Error(`selectByLabel: no select under label "${labelText}"`);
  const current = await el.evaluate((n) => n.value);
  if (current && current.trim() !== '') {
    ctx.log(`  select "${labelText}" already set ("${current}") — skipping`);
  } else {
    await scrollIntoView(ctx, el);
    await moveCursorTo(ctx, el);
    await el.select(value);
    await sleep(450 / ctx.speed + 150);
  }
  await el.dispose();
}

// Registration wizard tab switch by visible tab label.
export async function gotoTab(ctx, label) {
  await smoothScrollToY(ctx, 0, 500);
  await clickByText(ctx, 'button', label, { after: 450 });
}

// After a route change the mock hard-cuts the cursor to a neutral spot instead
// of gliding across the new page.
export async function teleportCursor(ctx, xFrac = 0.5, yFrac = 0.15) {
  await ensureOverlay(ctx.page);
  await ctx.page.evaluate(
    (xf, yf) => {
      window.__pitch.teleport(window.innerWidth * xf, window.innerHeight * yf);
      window.__pitch.show();
    },
    xFrac,
    yFrac
  );
}

// Pill/radio button scoped to its question: find the label whose text starts
// with labelText, then the button under the same parent whose text is exactly
// pillText. Needed because "ja"/"nein"/"Allgemein/ GKV" repeat across groups.
export async function clickPillByLabel(ctx, labelText, pillText, opts = {}) {
  const el = await asElement(
    ctx.page,
    (labelText, pillText) => {
      const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
      const label = [...document.querySelectorAll('label, span')].find(
        (l) => l.getClientRects().length > 0 && norm(l.textContent).startsWith(norm(labelText))
      );
      if (!label) return null;
      let scope = label.parentElement;
      for (let depth = 0; scope && depth < 4; depth++) {
        const pill = [...scope.querySelectorAll('button')].find(
          (b) => b.getClientRects().length > 0 && norm(b.textContent) === norm(pillText)
        );
        if (pill) return pill;
        scope = scope.parentElement;
      }
      return null;
    },
    labelText,
    pillText
  );
  if (!el) throw new Error(`clickPillByLabel: no "${pillText}" pill under "${labelText}"`);
  await clickEl(ctx, el, opts);
  await el.dispose();
}

// Task-card action button scoped by the card's h4 title (the pregnancy
// timeline repeats identical button labels across many cards).
export async function clickTaskAction(ctx, cardTitle, buttonText, opts = {}) {
  const el = await asElement(
    ctx.page,
    (cardTitle, buttonText) => {
      const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
      const h4 = [...document.querySelectorAll('h4, h3')].find(
        (h) => h.getClientRects().length > 0 && norm(h.textContent) === norm(cardTitle)
      );
      if (!h4) return null;
      let scope = h4.parentElement;
      for (let depth = 0; scope && depth < 6; depth++) {
        const action = [...scope.querySelectorAll('button, a')].find(
          (b) => b.getClientRects().length > 0 && norm(b.textContent).includes(norm(buttonText))
        );
        if (action) return action;
        scope = scope.parentElement;
      }
      return null;
    },
    cardTitle,
    buttonText
  );
  if (!el) throw new Error(`clickTaskAction: no "${buttonText}" on card "${cardTitle}"`);
  await clickEl(ctx, el, opts);
  await el.dispose();
}

// Autofill wave: one in-page rAF loop scrolls at constant velocity toward the
// submit button while the topmost unfilled plan step fills as soon as its
// element enters the upper `band` of the viewport, with ≥ minGapMs between
// fills so the cascade stays readable. Steps: {kind: 'input'|'select', label,
// value} (native setter + events), {kind: 'pill', label, pill} and
// {kind: 'consent', label} (programmatic click). Elements are re-queried at
// fill time, so mid-scroll reflows cannot break the wave.
export async function autofillWave(
  ctx,
  plan,
  { scrollMs = 9000, band = 0.55, minGapMs = 320, endButton = 'Anfrage absenden' } = {}
) {
  await ctx.page.evaluate(
    async (plan, scrollMs, band, minGapMs, endButton) => {
      const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
      const findLabel = (t) =>
        [...document.querySelectorAll('label, span')].find(
          (l) => l.getClientRects().length > 0 && norm(l.textContent).startsWith(norm(t))
        );
      const resolve = (step) => {
        if (step.kind === 'consent') {
          return (
            [...document.querySelectorAll('button')].find(
              (b) =>
                b.getClientRects().length > 0 && norm(b.textContent).includes(norm(step.label))
            ) ?? null
          );
        }
        const label = findLabel(step.label);
        if (!label) return null;
        if (step.kind === 'pill') {
          let scope = label.parentElement;
          for (let d = 0; scope && d < 4; d++) {
            const pill = [...scope.querySelectorAll('button')].find(
              (b) => b.getClientRects().length > 0 && norm(b.textContent) === norm(step.pill)
            );
            if (pill) return pill;
            scope = scope.parentElement;
          }
          return null;
        }
        return label.parentElement?.querySelector('input, select, textarea') ?? null;
      };
      const fill = (step, el) => {
        if (step.kind === 'pill' || step.kind === 'consent') {
          el.click();
          return;
        }
        if (el.value && el.value.trim() !== '') return;
        const proto =
          el.tagName === 'SELECT'
            ? window.HTMLSelectElement.prototype
            : window.HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, step.value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      // Live end target — reflows shift it, so re-read every frame.
      const endTarget = () => {
        const btn = [...document.querySelectorAll('button')].find(
          (b) => b.getClientRects().length > 0 && norm(b.textContent) === endButton
        );
        if (!btn) return document.body.scrollHeight - window.innerHeight;
        const r = btn.getBoundingClientRect();
        return Math.max(0, window.scrollY + r.bottom - window.innerHeight * 0.85);
      };

      let next = 0;
      let lastFill = -Infinity;
      const y0 = window.scrollY;
      const t0 = performance.now();
      const velocity = Math.max(0.02, (endTarget() - y0) / scrollMs);
      const deadline = t0 + scrollMs + plan.length * minGapMs + 4000;

      await new Promise((res) => {
        const tick = (now) => {
          const target = endTarget();
          const y = Math.min(y0 + velocity * (now - t0), target);
          window.scrollTo(0, y);
          if (next < plan.length && now - lastFill >= minGapMs) {
            const el = resolve(plan[next]);
            if (el) {
              const r = el.getBoundingClientRect();
              // Anything at or above the band fills — including fields that
              // already scrolled past, so the wave can never fall behind.
              if (r.top + r.height / 2 < window.innerHeight * band) {
                fill(plan[next], el);
                next++;
                lastFill = now;
              }
            } else {
              next++; // unresolvable step — skip rather than stall the wave
            }
          }
          if (y >= target && next >= plan.length) return res();
          if (now > deadline) {
            // Failsafe: never hang the take — flush whatever is left instantly.
            while (next < plan.length) {
              const el = resolve(plan[next]);
              if (el) fill(plan[next], el);
              next++;
            }
            return res();
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    },
    plan,
    scrollMs / ctx.speed,
    band,
    minGapMs / ctx.speed,
    endButton
  );
  // Flush the 300 ms input debounces before anything validates the state.
  await sleep(700 / ctx.speed + 200);
}

// Fill the freshly added table row: for each placeholder take the LAST visible
// matching input (OCR may have added earlier rows with the same placeholders).
export async function fillLastRowByPlaceholders(ctx, placeholders, values, opts = {}) {
  for (const [i, ph] of placeholders.entries()) {
    const el = await asElement(
      ctx.page,
      (ph) => {
        const matches = [...document.querySelectorAll(`input[placeholder="${ph}"]`)].filter(
          (input) => input.getClientRects().length > 0
        );
        return matches[matches.length - 1] ?? null;
      },
      ph
    );
    if (!el) throw new Error(`fillLastRowByPlaceholders: no input with placeholder "${ph}"`);
    await typeSlowly(ctx, el, values[i], opts);
    await el.dispose();
  }
}

function scanBadgeFinder() {
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  return (
    [...document.querySelectorAll('button')].find(
      (b) =>
        b.getClientRects().length > 0 &&
        typeof b.className === 'string' &&
        b.className.includes('bg-amber-50') &&
        norm(b.textContent) === 'Scan'
    ) ?? null
  );
}

// Click every amber "Scan ✓" review badge on the current tab, top to bottom.
// The list shrinks as each click confirms a field, so re-query per iteration.
export async function clickAllScanBadges(ctx, { max = 25, beat = 120 } = {}) {
  let clicked = 0;
  for (let i = 0; i < max; i++) {
    const el = await asElement(ctx.page, scanBadgeFinder);
    if (!el) break;
    await clickEl(ctx, el, { ms: 260, settle: 40, scrollMs: 320, after: beat });
    await el.dispose();
    clicked++;
  }
  ctx.log(`  accepted ${clicked} Scan badge(s)`);
  return clicked;
}

export async function countScanBadges(page) {
  return page.evaluate(() => {
    const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
    return [...document.querySelectorAll('button')].filter(
      (b) =>
        b.getClientRects().length > 0 &&
        typeof b.className === 'string' &&
        b.className.includes('bg-amber-50') &&
        norm(b.textContent) === 'Scan'
    ).length;
  });
}

export { asElement };
