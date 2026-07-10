import { sleep, scrollIntoView, moveCursorTo } from './actions.mjs';

// Stylized two-stroke signature plus underline, defined in normalized canvas
// coordinates and smoothed so the pen path looks hand-drawn.

const STROKES = [
  // "M"-like initial
  [
    [0.07, 0.78], [0.09, 0.45], [0.11, 0.2], [0.14, 0.55], [0.17, 0.75],
    [0.2, 0.4], [0.22, 0.18], [0.25, 0.5], [0.27, 0.74],
  ],
  // flowing surname scrawl
  [
    [0.32, 0.6], [0.38, 0.3], [0.44, 0.66], [0.5, 0.32], [0.57, 0.62],
    [0.64, 0.3], [0.72, 0.58], [0.8, 0.35], [0.88, 0.5],
  ],
  // underline flourish
  [
    [0.3, 0.88], [0.55, 0.92], [0.86, 0.84],
  ],
];

function chaikin(points, iterations = 3) {
  let pts = points;
  for (let it = 0; it < iterations; it++) {
    const next = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[i + 1];
      next.push([0.75 * x1 + 0.25 * x2, 0.75 * y1 + 0.25 * y2]);
      next.push([0.25 * x1 + 0.75 * x2, 0.25 * y1 + 0.75 * y2]);
    }
    next.push(pts[pts.length - 1]);
    pts = next;
  }
  return pts;
}

export async function signSignature(ctx) {
  // The canvas lives inside the sign-to-draw modal, so it only exists once the
  // dialog is open — wait for it rather than probing once.
  await ctx.page
    .waitForSelector('#consent-signature-pad', { visible: true, timeout: 8000 })
    .catch(() => {});
  const canvas = await ctx.page.$('#consent-signature-pad');
  if (!canvas) throw new Error('signature canvas #consent-signature-pad not found (dialog not open?)');
  await scrollIntoView(ctx, canvas);
  await moveCursorTo(ctx, canvas);
  const box = await canvas.boundingBox();
  if (!box) throw new Error('signature canvas not visible');

  const toPage = ([nx, ny]) => ({
    x: box.x + nx * box.width,
    y: box.y + ny * box.height,
  });

  for (const stroke of STROKES) {
    const pts = chaikin(stroke, 2).map(toPage);
    const start = pts[0];
    await ctx.page.evaluate(
      (x, y, ms) => window.__pitch.move(x, y, ms),
      start.x, start.y, 220 / ctx.speed
    );
    await ctx.page.mouse.move(start.x, start.y);
    await sleep(230 / ctx.speed);
    await ctx.page.mouse.down();
    for (const p of pts) {
      await ctx.page.mouse.move(p.x, p.y);
      await ctx.page.evaluate((x, y) => window.__pitch.move(x, y, 12), p.x, p.y);
      await sleep(9 / ctx.speed);
    }
    await ctx.page.mouse.up();
    await sleep(160 / ctx.speed);
  }
  await canvas.dispose();
}
