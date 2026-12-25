import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  EXPORT_USAGE,
  ExportError,
  FRAME,
  LOUDNORM,
  VOICE_LEAD_SECONDS,
  VOICE_TAIL_SECONDS,
  captions,
  clipsFor,
  clockAdvances,
  exportTimeline,
  ffmpegArgs,
  frameCount,
  loudnessArgs,
  parseExportArgs,
  parseLoudness,
  playbackAt,
  stepDrift,
  vttTime,
} from '@/lib/export';

const sha = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

const ARGS = { product: 'visual-diff', tour: 'start', locale: 'en' } as const;

const LINES = [
  { step: 1, text: 'First.' },
  { step: 2, text: 'Second.' },
];

const clip = (step: number, text: string, durationMs = 2000) => ({
  step,
  textSha256: sha(text),
  file: `${step}.wav`,
  durationMs,
  sampleRate: 24000,
});

/** A manifest as `pnpm manual:narrate` writes it, with `over` laid on top. */
function manifest(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema: 1,
    product: 'visual-diff',
    tour: 'start',
    locale: 'en',
    generatedAt: '2026-12-15T10:00:00.000Z',
    voice: {
      profile: 'Podcaster english',
      profileId: 'b2ddbc00',
      engine: 'omnivoice',
      route: '/generate',
    },
    clips: [clip(1, 'First.'), clip(2, 'Second.')],
    ...over,
  };
}

/** The summary `ffmpeg -af ebur128=peak=true` prints last, trimmed. */
const EBUR128 = `[Parsed_ebur128_0 @ 0x1] t: 93.4  TARGET:-23 LUFS    M: -40.1 S: -30.2     I: -16.0 LUFS       LRA:   9.0 LU
[Parsed_ebur128_0 @ 0x1] Summary:

  Integrated loudness:
    I:         -15.5 LUFS
    Threshold: -25.9 LUFS

  Loudness range:
    LRA:        10.5 LU
    Threshold: -35.8 LUFS
    LRA low:   -22.1 LUFS
    LRA high:  -11.6 LUFS

  True peak:
    Peak:       -1.5 dBFS
`;

describe('the command line', () => {
  it('reads a tour and a locale, as narrate does', () => {
    // Act
    const args = parseExportArgs(['--tour', 'visual-diff/start', '--locale', 'en']);

    // Assert
    expect(args).toEqual(ARGS);
  });

  it('refuses --upload by name: it waits on O10', () => {
    // Act
    const act = () =>
      parseExportArgs(['--tour', 'visual-diff/start', '--locale', 'en', '--upload']);

    // Assert
    expect(act).toThrow(ExportError);
    expect(act).toThrow('--upload waits on O10');
  });

  it("refuses a bad argument with export's usage, not narrate's", () => {
    // Act
    const act = () => parseExportArgs(['--tour', 'start', '--locale', 'en']);

    // Assert
    expect(act).toThrow(ExportError);
    expect(act).toThrow(`is not <product>/<tour>. ${EXPORT_USAGE}`);
  });
});

describe('the narration manifest it reads (§5.4)', () => {
  it("hands back each step's clip, in step order", () => {
    // Arrange
    const raw = manifest({ clips: [clip(2, 'Second.'), clip(1, 'First.')] });

    // Act
    const clips = clipsFor(raw, ARGS, LINES);

    // Assert
    expect(clips.map((one) => one.step)).toEqual([1, 2]);
  });

  it.each([
    ['not an object', null],
    ['another schema', manifest({ schema: 2 })],
    ['no clip list', manifest({ clips: 'none' })],
    [
      'a clip whose file is not <n>.wav',
      manifest({ clips: [{ ...clip(1, 'First.'), file: '../x' }] }),
    ],
  ])('refuses %s', (_, raw) => {
    // Act
    const act = () => clipsFor(raw, ARGS, LINES);

    // Assert
    expect(act).toThrow('is not a schema 1 narration manifest');
  });

  it.each([
    ['product', { product: 'torn' }, 'torn/start in en'],
    ['tour', { tour: 'other' }, 'visual-diff/other in en'],
    ['locale', { locale: 'es' }, 'visual-diff/start in es'],
  ])('refuses a manifest of another %s', (_, over, of) => {
    // Act
    const act = () => clipsFor(manifest(over), ARGS, LINES);

    // Assert
    expect(act).toThrow(`narration.json is of ${of}, not visual-diff/start in en.`);
  });

  it('refuses a step with no clip', () => {
    // Arrange
    const raw = manifest({ clips: [clip(1, 'First.')] });

    // Act
    const act = () => clipsFor(raw, ARGS, LINES);

    // Assert
    expect(act).toThrow('Step 2 has no clip. Run pnpm manual:narrate');
  });

  it('refuses a clip whose text changed since it was narrated: the audio is stale', () => {
    // Arrange
    const raw = manifest({ clips: [clip(1, 'First.'), clip(2, 'Second, reworded.')] });

    // Act
    const act = () => clipsFor(raw, ARGS, LINES);

    // Assert
    expect(act).toThrow("Step 2's clip is stale");
  });

  it('refuses a clip for a step the tour no longer has', () => {
    // Arrange
    const raw = manifest({
      clips: [clip(1, 'First.'), clip(2, 'Second.'), clip(3, 'Third.')],
    });

    // Act
    const act = () => clipsFor(raw, ARGS, LINES);

    // Assert
    expect(act).toThrow('a clip for step 3, which the tour does not have');
  });
});

describe('the timeline the clips are laid on', () => {
  it('paces each step by its clip, one voice following the next', () => {
    // Act
    const plan = exportTimeline([[3, 2], [4]], [clip(1, 'a', 2000), clip(2, 'b', 1500)]);

    // Assert
    expect(VOICE_LEAD_SECONDS + VOICE_TAIL_SECONDS).toBeCloseTo(0.7);
    expect(plan.total).toBeCloseTo(4.9);
    expect(plan.steps[0]).toMatchObject({
      step: 1,
      start: 0,
      voiceStart: 0.3,
      played: 5,
    });
    expect(plan.steps[0]!.voiceEnd).toBeCloseTo(2.3);
    expect(plan.steps[0]!.end).toBeCloseTo(2.7);
    expect(plan.steps[1]).toMatchObject({ step: 2, played: 4 });
    expect(plan.steps[1]!.start).toBeCloseTo(2.7);
    expect(plan.steps[1]!.voiceStart).toBeCloseTo(3);
  });

  it('gives a clip longer than its reading pace all the time it needs', () => {
    // Act
    const plan = exportTimeline([[1]], [clip(1, 'a', 2600)]);

    // Assert
    expect(plan.total).toBeCloseTo(3.3);
    expect(plan.steps[0]!.played).toBe(1);
  });

  it('refuses a tour and clips that do not count the same', () => {
    // Act
    const act = () => exportTimeline([[3], [3]], [clip(1, 'a')]);

    // Assert
    expect(act).toThrow('The tour has 2 steps and 1 clips.');
  });

  it('holds the whole timeline in frames, rounding up', () => {
    // Act
    const frames = frameCount(28.41);

    // Assert
    expect(frames).toBe(Math.ceil(28.41 * FRAME.fps));
  });
});

describe("the browser's clock", () => {
  // Step 1: 1 s of export over 5 s of playback; step 2: 1 s over 2 s.
  const plan = exportTimeline([[3, 2], [2]], [clip(1, 'a', 300), clip(2, 'b', 300)]);

  it("maps each step's span of the export onto its span of playback", () => {
    // Act
    const at = [0, 0.5, 1, 1.5, 2, 5].map((seconds) => playbackAt(plan, seconds));

    // Assert
    expect(at).toEqual([0, 2.5, 5, 6, 7, 7]);
  });

  it('moves on faster through a step the voice says quickly, never losing a millisecond', () => {
    // Act
    const advances = clockAdvances(plan, 60);

    // Assert
    expect(advances[0]).toBe(167);
    expect(advances[30]).toBe(67);
    expect(advances.reduce((all, one) => all + one, 0)).toBe(7000);
  });
});

describe('the captions', () => {
  it('writes WebVTT times', () => {
    // Act
    const times = [0.5, 61.015, 3723.4].map(vttTime);

    // Assert
    expect(times).toEqual(['00:00:00.500', '00:01:01.015', '01:02:03.400']);
  });

  it('is one cue per step, its narration text, while its clip plays', () => {
    // Arrange
    const plan = exportTimeline(
      [[3], [4]],
      [clip(1, 'First.', 2000), clip(2, 'Second.', 1000)],
    );

    // Act
    const vtt = captions(LINES, plan, 'en');

    // Assert
    expect(vtt).toBe(
      'WEBVTT\nLanguage: en\n\n1\n00:00:00.300 --> 00:00:02.300\nFirst.\n\n2\n00:00:03.000 --> 00:00:04.000\nSecond.\n',
    );
  });
});

describe('the ffmpeg argument list', () => {
  const args = ffmpegArgs({
    clips: [
      { path: '/m/1.wav', at: 0.5 },
      { path: '/m/2.wav', at: 17.0414 },
    ],
    total: 93.4129,
    out: '/m/start-en.mp4',
  });
  const after = (flag: string) => args[args.indexOf(flag) + 1];

  it('reads PNG frames from stdin at 30 fps, then each clip', () => {
    // Assert
    expect(args.slice(3, 13)).toEqual([
      '-f',
      'image2pipe',
      '-framerate',
      '30',
      '-c:v',
      'png',
      '-i',
      '-',
      '-i',
      '/m/1.wav',
    ]);
    expect(args.slice(13, 15)).toEqual(['-i', '/m/2.wav']);
  });

  it('lays each clip at its start, mixes, trims to the playback and normalises', () => {
    // Act
    const graph = after('-filter_complex');

    // Assert
    expect(graph).toBe(
      '[1:a]aresample=48000,adelay=500:all=1[a0];' +
        '[2:a]aresample=48000,adelay=17041:all=1[a1];' +
        `[a0][a1]amix=inputs=2:normalize=0,apad,atrim=0:93.413,${LOUDNORM},aresample=48000[a]`,
    );
  });

  it('encodes the format §9 decided, and writes only where it is told', () => {
    // Assert
    expect(after('-crf')).toBe('18');
    expect(after('-c:v')).toBe('png');
    expect(args.slice(args.indexOf('libx264') - 1, args.indexOf('libx264') + 1)).toEqual([
      '-c:v',
      'libx264',
    ]);
    expect(after('-b:a')).toBe('192k');
    expect(after('-ar')).toBe('48000');
    expect(after('-movflags')).toBe('+faststart');
    expect(after('-t')).toBe('93.413');
    expect(args.at(-1)).toBe('/m/start-en.mp4');
  });
});

describe('the loudness it reads back', () => {
  it('asks ffmpeg for ebur128 with true peak', () => {
    // Act
    const args = loudnessArgs('/m/start-en.mp4');

    // Assert
    expect(args).toEqual([
      '-nostats',
      '-i',
      '/m/start-en.mp4',
      '-af',
      'ebur128=peak=true',
      '-f',
      'null',
      '-',
    ]);
  });

  it("reads the summary, not the running meter's last line", () => {
    // Act
    const loudness = parseLoudness(EBUR128);

    // Assert
    expect(loudness).toEqual({ integrated: -15.5, range: 10.5, truePeak: -1.5 });
  });

  it('refuses output with no summary', () => {
    // Act
    const act = () => parseLoudness('ffmpeg: no such file');

    // Assert
    expect(act).toThrow('ffmpeg printed no integrated loudness');
  });
});

describe('the step-for-step comparison', () => {
  it('sets where each step was seen against where its clip was laid', () => {
    // Arrange
    const plan = exportTimeline([[1], [1]], [clip(1, 'a', 300), clip(2, 'b', 300)]);
    const seen = [...Array<number>(33).fill(1), ...Array<number>(27).fill(2)];

    // Act
    const rows = stepDrift(seen, plan);

    // Assert
    expect(rows[0]).toEqual({ step: 1, expected: 0, seen: 0, drift: 0 });
    expect(rows[1]!.seen).toBeCloseTo(1.1);
    expect(rows[1]!.drift).toBeCloseTo(0.1);
  });

  it('says a step was never seen', () => {
    // Arrange
    const plan = exportTimeline([[1], [1]], [clip(1, 'a', 300), clip(2, 'b', 300)]);

    // Act
    const rows = stepDrift([1, 1, 1], plan);

    // Assert
    expect(rows[1]).toEqual({ step: 2, expected: 1, seen: undefined, drift: undefined });
  });
});
