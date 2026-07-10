import fs from 'node:fs';
import {
  BASE_URL,
  OCR_HEALTH_URL,
  BACKEND_HEALTH_URL,
  SERVICES_HINT,
  FFMPEG_PATH,
  OUT_DIR,
  TEST_IMAGES,
} from './config.mjs';

async function check(name, url, hint) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    console.log(`  ok   ${name} (${url})`);
    return true;
  } catch (err) {
    console.error(`  FAIL ${name} (${url}): ${err.message}`);
    if (hint) console.error(`       ${hint}`);
    return false;
  }
}

export async function preflight() {
  console.log('Preflight checks:');
  const results = await Promise.all([
    check('portal', `${BASE_URL}/ping`, 'The Reflex portal must already be running — do NOT start a second instance.'),
    check('ocr service', OCR_HEALTH_URL, `Run: ${SERVICES_HINT}`),
    check('registration backend', BACKEND_HEALTH_URL, `Run: ${SERVICES_HINT}`),
  ]);

  let ok = results.every(Boolean);

  if (!fs.existsSync(FFMPEG_PATH)) {
    console.error(`  FAIL ffmpeg not found at ${FFMPEG_PATH}`);
    ok = false;
  } else {
    console.log(`  ok   ffmpeg (${FFMPEG_PATH})`);
  }

  for (const img of TEST_IMAGES) {
    if (!fs.existsSync(img)) {
      console.error(`  FAIL test image missing: ${img}`);
      ok = false;
    }
  }
  console.log(`  ok   ${TEST_IMAGES.length} test images`);

  fs.mkdirSync(OUT_DIR, { recursive: true });

  if (!ok) throw new Error('Preflight failed — fix the issues above and retry.');
  console.log('Preflight passed.\n');
}
