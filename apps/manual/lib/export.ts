import type { Locale } from '@gate/manual-kit';

import {
  NarrateError,
  USAGE as NARRATE_USAGE,
  parseNarrateArgs,
  textSha256,
  type NarrateArgs,
  type NarrationLine,
  type NarrationManifest,
} from './narrate';

/**
 * What `pnpm manual:export` decides, where the manual's unit tests reach it:
 * the arguments, the refusals on the narration manifest, the timeline the
 * clips are laid on, the captions, the ffmpeg argument list and the loudness
 * it reads back (PLAN-manual-tours §5.4, §9). `scripts/export.mts` is the
 * process around it: the one place that drives a browser, runs ffmpeg and
 * writes files.
 *
 * Attended, never Sandcastle, never in a gate. The mp4 and its captions land
 * beside the clips, under `~/Movies/<product>/manual/<tour>/<locale>/`, never
 * in the repository, and nothing on the site reads them.
 */

export const EXPORT_USAGE =
  'Usage: pnpm manual:export --tour <product>/<tour> --locale <en|es>';

/** The frame the playback is driven at and the mp4 is encoded at (§9). */
export const FRAME = { width: 1920, height: 1080, fps: 30 } as const;

/**
 * The beat around each clip, in seconds: the still lands a moment before the
 * voice, and the next step follows a moment after it ends, so one line runs
 * into the next with a breath between them rather than the reading pace's
 * silence (the owner, 15 Dec 2026).
 */
export const VOICE_LEAD_SECONDS = 0.3;
export const VOICE_TAIL_SECONDS = 0.4;

/** The mix target, the owner's `mix.py` and `make-master.sh` practice. */
export const LOUDNORM = 'loudnorm=I=-15:TP=-1.5:LRA=11';

export class ExportError extends Error {
  name = 'ExportError';
}

/**
 * The tour and locale to export. `--upload` is refused by name: handing the
 * mp4 to YouTube waits on which agent and skill do it (O10).
 */
export function parseExportArgs(argv: readonly string[]): NarrateArgs {
  if (argv.includes('--upload')) {
    throw new ExportError(
      '--upload waits on O10: which existing agent and skill upload to YouTube. Export without it.',
    );
  }

  try {
    return parseNarrateArgs(argv);
  } catch (error) {
    if (!(error instanceof NarrateError)) throw error;
    throw new ExportError(error.message.replace(NARRATE_USAGE, EXPORT_USAGE));
  }
}

type ManifestClip = NarrationManifest['clips'][number];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function isClip(value: unknown): value is ManifestClip {
  return (
    isRecord(value) &&
    typeof value.step === 'number' &&
    typeof value.textSha256 === 'string' &&
    typeof value.file === 'string' &&
    /^\d+\.wav$/.test(value.file) &&
    typeof value.durationMs === 'number' &&
    typeof value.sampleRate === 'number'
  );
}

function manifestOf(raw: unknown): NarrationManifest {
  if (
    !isRecord(raw) ||
    raw.schema !== 1 ||
    !Array.isArray(raw.clips) ||
    !raw.clips.every(isClip)
  ) {
    throw new ExportError('narration.json is not a schema 1 narration manifest.');
  }

  return raw as unknown as NarrationManifest;
}

const narrateAgain = (args: NarrateArgs) =>
  `Run pnpm manual:narrate --tour ${args.product}/${args.tour} --locale ${args.locale} again.`;

/**
 * The manifest's clip for each line, in step order, or §5.4's refusal: a
 * manifest of another product, tour or locale; a step with no clip; a clip
 * whose text has changed since it was narrated (the audio is stale); a clip
 * for a step the tour no longer has.
 */
export function clipsFor(
  raw: unknown,
  args: NarrateArgs,
  lines: readonly NarrationLine[],
): ManifestClip[] {
  const manifest = manifestOf(raw);
  const of = `${manifest.product}/${manifest.tour} in ${manifest.locale}`;
  const asked = `${args.product}/${args.tour} in ${args.locale}`;

  if (of !== asked) {
    throw new ExportError(`narration.json is of ${of}, not ${asked}.`);
  }

  const extra = manifest.clips.find((clip) => !lines.some((l) => l.step === clip.step));

  if (extra !== undefined) {
    throw new ExportError(
      `narration.json has a clip for step ${extra.step}, which the tour does not have. ${narrateAgain(args)}`,
    );
  }

  return lines.map((line) => {
    const clip = manifest.clips.find((one) => one.step === line.step);

    if (clip === undefined) {
      throw new ExportError(`Step ${line.step} has no clip. ${narrateAgain(args)}`);
    }
    if (clip.textSha256 !== textSha256(line.text)) {
      throw new ExportError(
        `Step ${line.step}'s clip is stale: its narration text changed since it was narrated. ${narrateAgain(args)}`,
      );
    }

    return clip;
  });
}

export interface TimedStep {
  step: number;
  /** Seconds into the export the step's still is first shown. */
  start: number;
  end: number;
  /** Seconds into the export its clip starts and ends. */
  voiceStart: number;
  voiceEnd: number;
  /** Seconds the step plays for on the site, at 1×: what `end - start` is
   *  compressed from. */
  played: number;
}

export interface ExportTimeline {
  steps: TimedStep[];
  /** Seconds the export runs: every step's clip and its beat. */
  total: number;
}

const sum = (values: readonly number[]) => values.reduce((all, one) => all + one, 0);

/**
 * Each step paced by its clip: the step shows for its lead, its clip and its
 * tail, and its callouts share that time as playback shares the step's holds
 * (`lib/playback.ts`'s `timeline`), so the callouts change in the same order
 * and the same proportion as on the site, only sooner. The voices then follow
 * one another instead of waiting out the reading pace.
 */
export function exportTimeline(
  holds: readonly (readonly number[])[],
  clips: readonly Pick<ManifestClip, 'step' | 'durationMs'>[],
): ExportTimeline {
  if (holds.length !== clips.length) {
    throw new ExportError(
      `The tour has ${holds.length} steps and ${clips.length} clips.`,
    );
  }

  let start = 0;
  const steps = holds.map((stepHolds, index) => {
    const clip = clips[index]!;
    const voiceStart = start + VOICE_LEAD_SECONDS;
    const voiceEnd = voiceStart + clip.durationMs / 1000;
    const end = voiceEnd + VOICE_TAIL_SECONDS;
    const timed = {
      step: clip.step,
      start,
      end,
      voiceStart,
      voiceEnd,
      played: sum(stepHolds),
    };

    start = end;
    return timed;
  });

  return { steps, total: start };
}

/**
 * Where playback is, in its own seconds at 1×, when the export is `seconds`
 * in: each step's span of the export mapped straight onto the step's span of
 * playback, so the step changes exactly where its clip's step starts.
 */
export function playbackAt(timeline: ExportTimeline, seconds: number): number {
  let before = 0;

  for (const timed of timeline.steps) {
    if (seconds < timed.end) {
      const share = (seconds - timed.start) / (timed.end - timed.start);

      return before + Math.max(0, share) * timed.played;
    }
    before += timed.played;
  }

  return before;
}

/**
 * How far the browser's clock moves after each frame, in whole milliseconds:
 * the playback time between one frame and the next, rounded on the running
 * total so no millisecond is lost over a tour.
 */
export function clockAdvances(timeline: ExportTimeline, frames: number): number[] {
  const at = (frame: number) =>
    Math.round(playbackAt(timeline, frame / FRAME.fps) * 1000);

  return Array.from({ length: frames }, (_, frame) => at(frame + 1) - at(frame));
}

/** How many frames the export holds, at `FRAME.fps`: the timeline, whole. */
export function frameCount(total: number): number {
  return Math.ceil(total * FRAME.fps);
}

/** `HH:MM:SS.mmm`, WebVTT's cue time. */
export function vttTime(seconds: number): string {
  const ms = Math.round(seconds * 1000);
  const pad = (value: number, width = 2) => String(value).padStart(width, '0');

  return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}.${pad(ms % 1000, 3)}`;
}

/** The captions: one cue per step, its narration text, while its clip plays. */
export function captions(
  lines: readonly NarrationLine[],
  timeline: ExportTimeline,
  locale: Locale,
): string {
  const cues = timeline.steps.map((timed) => {
    const text = lines.find((line) => line.step === timed.step)!.text;

    return `${timed.step}\n${vttTime(timed.voiceStart)} --> ${vttTime(timed.voiceEnd)}\n${text}\n`;
  });

  return [`WEBVTT\nLanguage: ${locale}\n`, ...cues].join('\n');
}

export interface EncodeInput {
  /** Each clip's path and the second its step's voice starts. */
  clips: readonly { path: string; at: number }[];
  total: number;
  out: string;
}

/**
 * ffmpeg's arguments for the master: PNG frames on stdin at `FRAME.fps`, each
 * clip resampled to 48 kHz and delayed to its start, mixed without
 * normalising, padded and trimmed to the playback's length, then loudness-
 * normalised (§9: H.264 CRF 18, AAC 192 k at 48 kHz, `+faststart`).
 */
export function ffmpegArgs({ clips, total, out }: EncodeInput): string[] {
  const length = total.toFixed(3);
  const delayed = clips.map((clip, index) => {
    const ms = Math.round(clip.at * 1000);

    return `[${index + 1}:a]aresample=48000,adelay=${ms}:all=1[a${index}]`;
  });
  const mixed = `${clips.map((_, index) => `[a${index}]`).join('')}amix=inputs=${clips.length}:normalize=0,apad,atrim=0:${length},${LOUDNORM},aresample=48000[a]`;

  return [
    ...['-y', '-loglevel', 'error'],
    ...['-f', 'image2pipe', '-framerate', String(FRAME.fps), '-c:v', 'png', '-i', '-'],
    ...clips.flatMap((clip) => ['-i', clip.path]),
    ...['-filter_complex', [...delayed, mixed].join(';')],
    ...['-map', '0:v', '-map', '[a]'],
    ...['-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p'],
    ...['-r', String(FRAME.fps)],
    ...['-c:a', 'aac', '-b:a', '192k', '-ar', '48000'],
    ...['-t', length, '-movflags', '+faststart', out],
  ];
}

/** ffmpeg's arguments to measure a file's loudness, read by `parseLoudness`. */
export function loudnessArgs(file: string): string[] {
  return ['-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'];
}

export interface Loudness {
  /** Integrated loudness, LUFS. */
  integrated: number;
  /** Loudness range, LU. */
  range: number;
  /** True peak, dBFS. */
  truePeak: number;
}

/** The summary `ebur128` prints last, read from ffmpeg's stderr. */
export function parseLoudness(stderr: string): Loudness {
  const summary = stderr.slice(stderr.lastIndexOf('Summary:'));
  const read = (pattern: RegExp, name: string) => {
    const match = pattern.exec(summary);

    if (match === null) throw new ExportError(`ffmpeg printed no ${name}.`);
    return Number(match[1]);
  };

  return {
    integrated: read(/I:\s+(-?[\d.]+) LUFS/, 'integrated loudness'),
    range: read(/LRA:\s+(-?[\d.]+) LU\b/, 'loudness range'),
    truePeak: read(/Peak:\s+(-?[\d.]+) dBFS/, 'true peak'),
  };
}

/**
 * How far the playback's own step changes, as the frames saw them (`steps[i]`
 * is the step on show in frame `i`), sit from the timeline's: one row per
 * step, in seconds. The mp4 matches the playback step for step when every
 * step is seen, in order, within one of playback's ticks (100 ms of its own
 * time, less in the export's) of where its clip's step starts.
 */
export function stepDrift(
  seen: readonly number[],
  timeline: ExportTimeline,
): {
  step: number;
  expected: number;
  seen: number | undefined;
  drift: number | undefined;
}[] {
  return timeline.steps.map((timed) => {
    const frame = seen.indexOf(timed.step);
    const at = frame < 0 ? undefined : frame / FRAME.fps;

    return {
      step: timed.step,
      expected: timed.start,
      seen: at,
      drift: at === undefined ? undefined : at - timed.start,
    };
  });
}
