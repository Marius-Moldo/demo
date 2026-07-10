import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import {
  FFMPEG_PATH,
  MAX_FINAL_SECONDS,
  OCR_TIMELAPSE_TARGET_SECONDS,
  PRESENTATION_DIR,
} from './config.mjs';

const run = promisify(execFile);

async function probeDuration(file) {
  const { stdout } = await run('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    file,
  ]);
  return parseFloat(stdout.trim());
}

// Time-lapse the OCR wait segment [waitStart, waitEnd] (seconds into the raw
// recording) so it takes ~OCR_TIMELAPSE_TARGET_SECONDS in the final cut.
// opts.timelapse=false skips the compression (demo recording shows the real wait);
// opts.destPath/maxFinalSeconds override the pitch defaults.
export async function postprocess(rawFile, { waitStart, waitEnd }, opts = {}) {
  const {
    timelapse = true,
    destPath = path.join(PRESENTATION_DIR, 'registration-pitch.mp4'),
    maxFinalSeconds = MAX_FINAL_SECONDS,
  } = opts;
  const finalFile = rawFile.replace(/\.mp4$/, '-final.mp4');
  const waitDur = waitEnd - waitStart;
  const factor = waitDur > 0 ? waitDur / OCR_TIMELAPSE_TARGET_SECONDS : 1;

  if (!timelapse || !(waitDur > 0) || factor <= 1.15) {
    console.log('postprocess: no OCR segment worth compressing — re-muxing only');
    await run(FFMPEG_PATH, ['-y', '-i', rawFile, '-c', 'copy', '-movflags', '+faststart', finalFile]);
  } else {
    console.log(
      `postprocess: compressing OCR wait ${waitStart.toFixed(1)}s–${waitEnd.toFixed(1)}s ` +
      `(${waitDur.toFixed(1)}s) by ${factor.toFixed(1)}x`
    );
    const filter =
      `[0:v]trim=0:${waitStart.toFixed(3)},setpts=PTS-STARTPTS[a];` +
      `[0:v]trim=${waitStart.toFixed(3)}:${waitEnd.toFixed(3)},setpts=(PTS-STARTPTS)/${factor.toFixed(4)}[b];` +
      `[0:v]trim=${waitEnd.toFixed(3)},setpts=PTS-STARTPTS[c];` +
      `[a][b][c]concat=n=3:v=1:a=0[out]`;
    await run(FFMPEG_PATH, [
      '-y', '-i', rawFile,
      '-filter_complex', filter,
      '-map', '[out]',
      '-an',
      '-c:v', 'libx264', '-crf', '18', '-preset', 'slow', '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      finalFile,
    ], { maxBuffer: 64 * 1024 * 1024 });
  }

  const duration = await probeDuration(finalFile);
  console.log(`postprocess: final video ${duration.toFixed(1)}s → ${finalFile}`);
  if (duration > maxFinalSeconds) {
    console.error(
      `postprocess: WARNING — final cut is ${duration.toFixed(1)}s, exceeds the ` +
      `${maxFinalSeconds}s target. Tighten pacing and re-record.`
    );
  }

  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.copyFileSync(finalFile, destPath);
  console.log(`postprocess: copied to ${destPath}`);
  return { finalFile, duration, dest: destPath };
}
