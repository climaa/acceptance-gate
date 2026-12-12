import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  NarrateError,
  VOICE,
  narrate,
  narrationLines,
  parseNarrateArgs,
  voiceStudioClient,
  wavInfo,
  type NarratedProduct,
  type VoiceStudio,
} from '@/lib/narrate';
import { PRODUCT } from '@/lib/product';

/** A PCM WAV header over `samples` silent 16-bit mono samples. */
function wav(sampleRate: number, samples: number): Uint8Array<ArrayBuffer> {
  const data = samples * 2;
  const bytes = new Uint8Array(44 + data);
  const view = new DataView(bytes.buffer);
  const tag = (at: number, text: string) =>
    [...text].forEach((char, i) => view.setUint8(at + i, char.charCodeAt(0)));

  tag(0, 'RIFF');
  view.setUint32(4, 36 + data, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, 'data');
  view.setUint32(40, data, true);

  return bytes;
}

const sha = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

const ARGS = { product: 'visual-diff', tour: 'start', locale: 'en' } as const;

const TWO_STEPS: NarratedProduct = {
  slug: 'visual-diff',
  locales: ['en'],
  tours: [{ slug: 'start', steps: [{ narration: 'First.' }, { narration: 'Second.' }] }],
};

describe('the command line', () => {
  it('reads a tour and a locale', () => {
    // Act
    const args = parseNarrateArgs(['--tour', 'visual-diff/start', '--locale', 'en']);

    // Assert
    expect(args).toEqual(ARGS);
  });

  it.each([
    [[], '--tour and --locale are both required'],
    [['--tour', 'start', '--locale', 'en'], 'is not <product>/<tour>'],
    [['--tour', 'visual-diff/start', '--locale', 'fr'], 'is neither en nor es'],
    [['--voice', 'x'], 'Unknown argument "--voice"'],
    [['--tour'], '--tour needs a value'],
    [['--locale', 'en', '--locale', 'en'], '--locale is given twice'],
  ])('refuses %j', (argv, message) => {
    // Act
    const act = () => parseNarrateArgs(argv);

    // Assert
    expect(act).toThrow(NarrateError);
    expect(act).toThrow(message);
  });
});

describe('the tour it reads', () => {
  it("is the console tour's narration, one line per step, counted from 1", () => {
    // Act
    const lines = narrationLines([PRODUCT], ARGS);

    // Assert
    expect(lines.map((line) => line.step)).toEqual([1, 2, 3, 4, 5]);
    expect(lines[0]?.text).toBe(PRODUCT.tours[0]?.steps[0]?.narration);
  });

  it.each([
    [{ ...ARGS, product: 'census' }, 'No product "census". Known: visual-diff.'],
    [{ ...ARGS, locale: 'es' as const }, '"visual-diff" is not published in es.'],
    [{ ...ARGS, tour: 'export' }, 'No tour "export" in "visual-diff". Known: start.'],
  ])('refuses %j', (args, message) => {
    // Act
    const act = () => narrationLines([PRODUCT], args);

    // Assert
    expect(act).toThrow(message);
  });
});

describe('the WAV it trusts', () => {
  it('reads the sample rate and length from the chunks', () => {
    // Arrange: 1.5 s at 24 kHz, as VoiceStudio answers.
    const bytes = wav(24_000, 36_000);

    // Act
    const info = wavInfo(bytes, 'Step 1');

    // Assert
    expect(info).toEqual({ sampleRate: 24_000, durationMs: 1500 });
  });

  it('refuses an answer that is not a WAV, naming the step', () => {
    // Arrange
    const json = new TextEncoder().encode('{"detail":"engine busy"}');

    // Act
    const act = () => wavInfo(json, 'Step 3');

    // Assert
    expect(act).toThrow('Step 3: VoiceStudio answered something that is not a WAV.');
  });

  it('refuses a WAV with no audio chunk', () => {
    // Arrange
    const header = wav(24_000, 0).subarray(0, 36);

    // Act
    const act = () => wavInfo(header, 'Step 2');

    // Assert
    expect(act).toThrow('Step 2: the WAV has no format or no audio.');
  });
});

describe('the VoiceStudio client', () => {
  it('sends each field as a plain string, in the chosen voice', async () => {
    // Arrange
    const sent: { url: string; init?: RequestInit }[] = [];
    const client = voiceStudioClient(async (url, init) => {
      sent.push({ url, init });
      return new Response(wav(24_000, 10), { headers: { 'content-type': 'audio/wav' } });
    });

    // Act
    await client.generate('Open the console.', 'en');

    // Assert
    const form = sent[0]?.init?.body as FormData;
    expect(sent[0]?.url).toBe('http://127.0.0.1:3900/generate');
    expect(sent[0]?.init?.method).toBe('POST');
    expect(Object.fromEntries(form)).toEqual({
      text: 'Open the console.',
      language: 'English',
      profile_id: VOICE.profileId,
      seed: String(VOICE.seed),
    });
  });

  it('reads the active engine', async () => {
    // Arrange
    const client = voiceStudioClient(async () =>
      Response.json({ tts: { active: 'omnivoice' } }),
    );

    // Act
    const engine = await client.engine();

    // Assert
    expect(engine).toBe('omnivoice');
  });

  it('refuses an engine list that names none', async () => {
    // Arrange
    const client = voiceStudioClient(async () => Response.json({ tts: {} }));

    // Act
    const act = client.engine();

    // Assert
    await expect(act).rejects.toThrow(
      'VoiceStudio named no active text-to-speech engine.',
    );
  });

  it('refuses when VoiceStudio does not answer, naming the port', async () => {
    // Arrange
    const client = voiceStudioClient(async () => {
      throw new TypeError('fetch failed');
    });

    // Act
    const act = client.engine();

    // Assert
    await expect(act).rejects.toThrow(
      'VoiceStudio does not answer on 127.0.0.1:3900. Start it and run this again.',
    );
  });

  it('refuses an error status, naming the route', async () => {
    // Arrange
    const client = voiceStudioClient(async () => new Response('busy', { status: 503 }));

    // Act
    const act = client.generate('Text.', 'en');

    // Assert
    await expect(act).rejects.toThrow(
      'VoiceStudio on 127.0.0.1:3900 answered 503 to /generate.',
    );
  });
});

describe('the narration manifest', () => {
  it('records the voice, and each clip by the hash of the text sent', async () => {
    // Arrange
    const asked: string[] = [];
    const studio: VoiceStudio = {
      engine: async () => 'omnivoice',
      generate: async (text) => {
        asked.push(text);
        return wav(24_000, 24_000 * asked.length);
      },
    };
    const lines = narrationLines([TWO_STEPS], ARGS);

    // Act
    const { manifest, clips } = await narrate(
      studio,
      ARGS,
      lines,
      () => new Date('2026-12-12T18:00:00Z'),
    );

    // Assert
    expect(asked).toEqual(['First.', 'Second.']);
    expect(clips.map((clip) => clip.file)).toEqual(['1.wav', '2.wav']);
    expect(manifest).toEqual({
      schema: 1,
      product: 'visual-diff',
      tour: 'start',
      locale: 'en',
      generatedAt: '2026-12-12T18:00:00.000Z',
      voice: {
        profile: 'Podcaster english',
        profileId: 'b2ddbc00',
        engine: 'omnivoice',
        route: '/generate',
      },
      clips: [
        {
          step: 1,
          textSha256: sha('First.'),
          file: '1.wav',
          durationMs: 1000,
          sampleRate: 24_000,
        },
        {
          step: 2,
          textSha256: sha('Second.'),
          file: '2.wav',
          durationMs: 2000,
          sampleRate: 24_000,
        },
      ],
    });
  });

  it('asks for nothing once a clip comes back broken', async () => {
    // Arrange
    let calls = 0;
    const studio: VoiceStudio = {
      engine: async () => 'omnivoice',
      generate: async () => {
        calls += 1;
        return new TextEncoder().encode('not audio');
      },
    };

    // Act
    const act = narrate(
      studio,
      ARGS,
      narrationLines([TWO_STEPS], ARGS),
      () => new Date(),
    );

    // Assert
    await expect(act).rejects.toThrow('Step 1: VoiceStudio answered');
    expect(calls).toBe(1);
  });
});
