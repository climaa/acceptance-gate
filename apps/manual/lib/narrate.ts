import { createHash } from 'node:crypto';

import type { Locale } from '@gate/manual-kit';

/**
 * What `pnpm manual:narrate` decides, where the manual's unit tests reach it:
 * the arguments, the tour it reads, the VoiceStudio client, the WAV header it
 * trusts and the manifest it writes (PLAN-manual-tours §5.4, §9).
 * `scripts/narrate.mts` is the process around it: the one place that writes
 * files and the one place that talks to a real VoiceStudio.
 *
 * Attended, never Sandcastle: VoiceStudio runs on the owner's machine. Every
 * clip lands under `~/Movies/<product>/manual/<tour>/<locale>/`, never in the
 * repository, and nothing on the site reads it: playback has no voice in v1.
 */

export const USAGE =
  'Usage: pnpm manual:narrate --tour <product>/<tour> --locale <en|es>';

export const VOICESTUDIO_HOST = '127.0.0.1';
export const VOICESTUDIO_PORT = 3900;

/**
 * The voice the manual speaks in, chosen by the owner on 12 Dec 2026
 * ([VERIFY] #3): a designed English voice with its seed fixed, so the same
 * text always comes back as the same clip.
 *
 * The request sends only `profileId` and `seed` (and `language` per locale).
 * The rest of the design lives in VoiceStudio's database, so it is written
 * here, as read on 15 Dec 2026, to recreate the profile if that is lost:
 *
 * - Profile: `Podcaster english`, id `b2ddbc00`, kind `design` (a designed
 *   voice, not a clone)
 * - Seed: `1267418018`
 * - Instruct: `young adult, moderate pitch, american accent`
 * - Voice-design states: Gender `Auto`, Age `young adult`, Pitch
 *   `moderate pitch`, Style `Auto`, EnglishAccent `american accent`,
 *   ChineseDialect `Auto`
 * - Profile language: `auto`; the request sends `language` per locale
 *   (`English`, `Spanish`)
 * - Engine: `omnivoice`, model `k2-fsa/OmniVoice`, route `/generate`
 * - Reference audio: `b2ddbc00.wav`, kept by VoiceStudio; its backup is a
 *   separate step, outside this repository
 */
export const VOICE = {
  profile: 'Podcaster english',
  profileId: 'b2ddbc00',
  seed: 1267418018,
} as const;

/** The `language` field VoiceStudio's profiles name, per manual locale. */
const LANGUAGE: Record<Locale, string> = { en: 'English', es: 'Spanish' };

export class NarrateError extends Error {
  name = 'NarrateError';
}

export interface NarrateArgs {
  product: string;
  tour: string;
  locale: Locale;
}

function flagValues(argv: readonly string[]): Map<string, string> {
  const values = new Map<string, string>();

  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index] ?? '';
    const value = argv[index + 1];

    if (flag !== '--tour' && flag !== '--locale') {
      throw new NarrateError(`Unknown argument "${flag}". ${USAGE}`);
    }
    if (value === undefined || value.startsWith('--')) {
      throw new NarrateError(`${flag} needs a value. ${USAGE}`);
    }
    if (values.has(flag)) throw new NarrateError(`${flag} is given twice. ${USAGE}`);
    values.set(flag, value);
  }

  return values;
}

export function parseNarrateArgs(argv: readonly string[]): NarrateArgs {
  const values = flagValues(argv);
  const tour = values.get('--tour');
  const locale = values.get('--locale');

  if (tour === undefined || locale === undefined) {
    throw new NarrateError(`--tour and --locale are both required. ${USAGE}`);
  }

  const match = /^([a-z0-9-]+)\/([a-z0-9-]+)$/.exec(tour);

  if (match === null) {
    throw new NarrateError(`--tour "${tour}" is not <product>/<tour>. ${USAGE}`);
  }
  if (locale !== 'en' && locale !== 'es') {
    throw new NarrateError(`--locale "${locale}" is neither en nor es. ${USAGE}`);
  }

  return { product: match[1] as string, tour: match[2] as string, locale };
}

/** The shape of a product this reads: its tours' steps and what each says. */
export interface NarratedProduct {
  slug: string;
  locales: readonly Locale[];
  tours: readonly { slug: string; steps: readonly { narration: string }[] }[];
}

export interface NarrationLine {
  /** 1-based, as the clip's file name and the manifest count it. */
  step: number;
  text: string;
}

/** The tour's narration, one line per step, or the refusal naming what is missing. */
export function narrationLines(
  products: readonly NarratedProduct[],
  args: NarrateArgs,
): NarrationLine[] {
  const product = products.find((one) => one.slug === args.product);

  if (product === undefined) {
    const known = products.map((one) => one.slug).join(', ');
    throw new NarrateError(`No product "${args.product}". Known: ${known}.`);
  }
  if (!product.locales.includes(args.locale)) {
    throw new NarrateError(
      `"${product.slug}" is not published in ${args.locale}. It is in: ${product.locales.join(', ')}.`,
    );
  }

  const tour = product.tours.find((one) => one.slug === args.tour);

  if (tour === undefined) {
    const known = product.tours.map((one) => one.slug).join(', ');
    throw new NarrateError(
      `No tour "${args.tour}" in "${product.slug}". Known: ${known}.`,
    );
  }

  return tour.steps.map((step, index) => ({ step: index + 1, text: step.narration }));
}

export function textSha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export interface WavInfo {
  sampleRate: number;
  durationMs: number;
}

/**
 * The sample rate and length of a PCM WAV, read from its chunks. Anything that
 * is not one is refused, so a JSON error answered with a 200 never lands as a
 * `.wav`.
 */
export function wavInfo(bytes: Uint8Array, where: string): WavInfo {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));

  if (bytes.byteLength < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') {
    throw new NarrateError(`${where}: VoiceStudio answered something that is not a WAV.`);
  }

  let format: { sampleRate: number; byteRate: number } | undefined;

  for (let at = 12; at + 8 <= bytes.byteLength;) {
    const size = view.getUint32(at + 4, true);

    if (tag(at) === 'fmt ') {
      format = {
        sampleRate: view.getUint32(at + 12, true),
        byteRate: view.getUint32(at + 16, true),
      };
    } else if (tag(at) === 'data' && format !== undefined && format.byteRate > 0) {
      return {
        sampleRate: format.sampleRate,
        durationMs: Math.round((size / format.byteRate) * 1000),
      };
    }

    at += 8 + size + (size % 2);
  }

  throw new NarrateError(`${where}: the WAV has no format or no audio.`);
}

/** The two things this asks VoiceStudio, behind a seam the tests stub. */
export interface VoiceStudio {
  /** The text-to-speech engine VoiceStudio reports as active. */
  engine(): Promise<string>;
  /** One clip, as WAV bytes. */
  generate(text: string, locale: Locale): Promise<Uint8Array>;
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

const NOT_ANSWERING = `VoiceStudio does not answer on ${VOICESTUDIO_HOST}:${VOICESTUDIO_PORT}. Start it and run this again.`;

async function ask(fetchFn: Fetch, url: string, init?: RequestInit): Promise<Response> {
  let response: Response;

  try {
    response = await fetchFn(url, init);
  } catch {
    throw new NarrateError(NOT_ANSWERING);
  }
  if (!response.ok) {
    throw new NarrateError(
      `VoiceStudio on ${VOICESTUDIO_HOST}:${VOICESTUDIO_PORT} answered ${response.status} to ${new URL(url).pathname}.`,
    );
  }

  return response;
}

export function voiceStudioClient(fetchFn: Fetch): VoiceStudio {
  const base = `http://${VOICESTUDIO_HOST}:${VOICESTUDIO_PORT}`;

  return {
    async engine() {
      const body = (await (await ask(fetchFn, `${base}/engines`)).json()) as {
        tts?: { active?: unknown };
      };
      const active = body.tts?.active;

      if (typeof active !== 'string' || active === '') {
        throw new NarrateError('VoiceStudio named no active text-to-speech engine.');
      }

      return active;
    },
    async generate(text, locale) {
      // Every field a plain string part, as `curl --form-string` sends it: the
      // narration is never read as a file path or a type, whatever it says.
      const form = new FormData();
      form.set('text', text);
      form.set('language', LANGUAGE[locale]);
      form.set('profile_id', VOICE.profileId);
      form.set('seed', String(VOICE.seed));

      const response = await ask(fetchFn, `${base}/generate`, {
        method: 'POST',
        body: form,
      });

      return new Uint8Array(await response.arrayBuffer());
    },
  };
}

export interface NarrationManifest {
  schema: 1;
  product: string;
  tour: string;
  locale: Locale;
  generatedAt: string;
  voice: { profile: string; profileId: string; engine: string; route: '/generate' };
  clips: {
    step: number;
    textSha256: string;
    file: string;
    durationMs: number;
    sampleRate: number;
  }[];
}

export interface Clip {
  line: NarrationLine;
  file: string;
  bytes: Uint8Array;
  info: WavInfo;
}

/**
 * Asks for every clip before anything is written: a run that fails half way
 * leaves the last good set of clips as it was.
 */
export async function narrate(
  studio: VoiceStudio,
  args: NarrateArgs,
  lines: readonly NarrationLine[],
  now: () => Date,
): Promise<{ manifest: NarrationManifest; clips: Clip[] }> {
  const engine = await studio.engine();
  const clips: Clip[] = [];

  for (const line of lines) {
    const bytes = await studio.generate(line.text, args.locale);
    const info = wavInfo(bytes, `Step ${line.step}`);

    clips.push({ line, file: `${line.step}.wav`, bytes, info });
  }

  return {
    clips,
    manifest: {
      schema: 1,
      product: args.product,
      tour: args.tour,
      locale: args.locale,
      generatedAt: now().toISOString(),
      voice: {
        profile: VOICE.profile,
        profileId: VOICE.profileId,
        engine,
        route: '/generate',
      },
      clips: clips.map((clip) => ({
        step: clip.line.step,
        textSha256: textSha256(clip.line.text),
        file: clip.file,
        durationMs: clip.info.durationMs,
        sampleRate: clip.info.sampleRate,
      })),
    },
  };
}

/** One line per clip and a total, as the run prints them. */
export function clipLine(clip: Clip): string {
  return `step ${clip.line.step}  ${clip.file}  ${(clip.info.durationMs / 1000).toFixed(1)} s  ${clip.info.sampleRate} Hz`;
}
