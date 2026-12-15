// `pnpm manual:export --tour <product>/<tour> --locale <en|es>`
//
// Builds and starts the manual, opens the tour's page at 1920×1080 with the
// browser's clock in hand, presses Play, and photographs the playback one
// frame at a time at 30 fps, piping the frames to ffmpeg with the clips
// `pnpm manual:narrate` wrote laid at each step's start. Writes
// `<tour>-<locale>.mp4` and `<tour>-<locale>.vtt` beside the clips, under
// `~/Movies/<product>/manual/<tour>/<locale>/` (PLAN-manual-tours §9), and
// prints the master's duration, size and loudness, and each step's drift
// from the timeline. Never into the repository; in no gate list; `--upload`
// waits on O10. The decisions live in `lib/export.ts`, unit-tested; this is the
// one place that drives a browser, runs ffmpeg and writes files.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { chromium, type Page } from '@playwright/test';

import {
  ExportError,
  FRAME,
  captions,
  clipsFor,
  clockAdvances,
  exportTimeline,
  ffmpegArgs,
  frameCount,
  loudnessArgs,
  parseExportArgs,
  parseLoudness,
  stepDrift,
  type ExportTimeline,
} from '../lib/export';
import { NarrateError, narrationLines } from '../lib/narrate';
import { timeline } from '../lib/playback';
import { PRODUCT } from '../lib/product';

const app = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = resolve(app, '..', '..');

function run(command: string, args: string[], cwd = root): void {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit' });

  if (result.status !== 0) {
    throw new ExportError(`${command} ${args.join(' ')} exited ${result.status}.`);
  }
}

function freePort(): Promise<number> {
  return new Promise((done, fail) => {
    const server = createServer();

    server.once('error', fail);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();

      server.close(() => done(typeof address === 'object' && address ? address.port : 0));
    });
  });
}

async function serve(port: number): Promise<ChildProcess> {
  const server = spawn('pnpm', ['exec', 'next', 'start', '--port', String(port)], {
    cwd: app,
    stdio: 'ignore',
  });

  for (let tries = 0; tries < 120; tries += 1) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/start`)).ok) return server;
    } catch {
      // not up yet
    }
    await new Promise((wait) => setTimeout(wait, 500));
  }
  server.kill();
  throw new ExportError(`The manual did not answer on port ${port}.`);
}

/** The step the address carries, as playback writes it on every change. */
const stepOnShow = (page: Page) =>
  page.evaluate(() => Number(new URLSearchParams(location.search).get('step') ?? 0));

/** Opens the tour, presses Play with the clock paused, and hands back the page. */
async function openPlaying(page: Page, base: string): Promise<void> {
  await page.clock.install();
  await page.goto(`${base}/start`, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  // The player counts the site's reading pace; the export runs at the
  // narration's, so its clock would race. Hidden here only, never on the site.
  await page.addStyleTag({ content: '.ds-player__time { visibility: hidden; }' });
  await page.clock.pauseAt(Date.now() + 60_000);
  await page.getByRole('button', { name: 'Play the tour' }).click();
  await page.mouse.move(0, 0);
  await page.locator('.manual-start__player').waitFor();
}

/**
 * Every frame of the playback, written to ffmpeg, the browser's clock moved on
 * after each by `advances` (the export's pacing, `clockAdvances`); the step
 * each frame showed.
 */
async function capture(
  page: Page,
  ffmpeg: ChildProcess,
  advances: readonly number[],
): Promise<number[]> {
  const seen: number[] = [];
  const stdin = ffmpeg.stdin!;

  for (const [frame, advance] of advances.entries()) {
    seen.push(await stepOnShow(page));
    if (!stdin.write(await page.screenshot({ type: 'png', caret: 'hide' }))) {
      await new Promise((drained) => stdin.once('drain', drained));
    }
    await page.clock.runFor(advance);
    if (frame % (FRAME.fps * 10) === 0) {
      console.log(`frame ${frame} / ${advances.length}, step ${seen[frame]}`);
    }
  }
  stdin.end();

  return seen;
}

function encoderFinished(ffmpeg: ChildProcess): Promise<void> {
  return new Promise((done, fail) => {
    ffmpeg.once('error', fail);
    ffmpeg.once('close', (code) =>
      code === 0 ? done() : fail(new ExportError(`ffmpeg exited ${code}.`)),
    );
  });
}

function report(out: string, plan: ExportTimeline, seen: number[]): void {
  const probe = spawnSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out],
    { encoding: 'utf8' },
  );
  const loud = parseLoudness(
    spawnSync('ffmpeg', loudnessArgs(out), { encoding: 'utf8' }).stderr,
  );

  console.log(`\nwrote ${out}`);
  console.log(
    `duration ${Number(probe.stdout).toFixed(2)} s (timeline ${plan.total.toFixed(2)} s) · size ${(statSync(out).size / 1e6).toFixed(2)} MB`,
  );
  console.log(
    `loudness ${loud.integrated} LUFS integrated · LRA ${loud.range} LU · true peak ${loud.truePeak} dBFS`,
  );
  console.log('\nstep  expected  seen     drift');
  for (const row of stepDrift(seen, plan)) {
    const seenAt = row.seen === undefined ? 'never' : `${row.seen.toFixed(3)} s`;
    const drift = row.drift === undefined ? '—' : `${row.drift.toFixed(3)} s`;

    console.log(`${row.step}     ${row.expected.toFixed(3)} s  ${seenAt}  ${drift}`);
  }
}

async function main(): Promise<void> {
  const args = parseExportArgs(process.argv.slice(2));
  const lines = narrationLines([PRODUCT], args);
  const dir = join(homedir(), 'Movies', args.product, 'manual', args.tour, args.locale);
  const manifestPath = join(dir, 'narration.json');

  if (!existsSync(manifestPath)) {
    throw new ExportError(
      `No ${manifestPath}. Run pnpm manual:narrate --tour ${args.product}/${args.tour} --locale ${args.locale} first.`,
    );
  }

  const clips = clipsFor(JSON.parse(readFileSync(manifestPath, 'utf8')), args, lines);
  const tour = PRODUCT.tours.find((one) => one.slug === args.tour)!;
  const plan = exportTimeline(timeline(tour.steps), clips);
  const stem = join(dir, `${args.tour}-${args.locale}`);

  run('pnpm', ['--filter', '@gate/manual', 'build']);

  const port = await freePort();
  const server = await serve(port);
  const browser = await chromium.launch();

  try {
    const page = await browser.newPage({
      viewport: { width: FRAME.width, height: FRAME.height },
      deviceScaleFactor: 1,
      colorScheme: 'light',
      reducedMotion: 'no-preference',
    });

    await openPlaying(page, `http://127.0.0.1:${port}`);

    const ffmpeg = spawn(
      'ffmpeg',
      ffmpegArgs({
        clips: clips.map((clip, index) => ({
          path: join(dir, clip.file),
          at: plan.steps[index]!.voiceStart,
        })),
        total: plan.total,
        out: `${stem}.mp4`,
      }),
      { stdio: ['pipe', 'inherit', 'inherit'] },
    );
    const finished = encoderFinished(ffmpeg);
    const seen = await capture(page, ffmpeg, clockAdvances(plan, frameCount(plan.total)));

    await finished;
    writeFileSync(`${stem}.vtt`, captions(lines, plan, args.locale));
    console.log(`wrote ${stem}.vtt`);
    report(`${stem}.mp4`, plan, seen);
  } finally {
    await browser.close();
    server.kill();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error: unknown) => {
    if (!(error instanceof ExportError) && !(error instanceof NarrateError)) throw error;
    console.error(error.message);
    process.exit(2);
  });
}
