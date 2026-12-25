import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import * as rows from '../tile-rows.mjs';

const {
  classifyRow,
  cropToDesignPixels,
  formatRun,
  globalsOf,
  inkColumns,
  locateTile,
  parseArgs,
  parseKey,
  parseTarget,
  printAddresses,
  printImage,
  printInkPairs,
  readShot,
  rowRuns,
  saveImages,
  sourceSpan,
  storySource,
} = rows;

const { PNG } = createRequire(resolve('packages/visual-diff/package.json'))('pngjs');

type Rgb = [number, number, number];

/** A small in-memory image, every pixel painted by `paint`. */
function image(width: number, height: number, paint: (x: number, y: number) => Rgb) {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const o = (y * width + x) * 4;
      [data[o], data[o + 1], data[o + 2]] = paint(x, y);
      data[o + 3] = 255;
    }
  }
  return { width, height, data };
}

const GROUND: Rgb = [250, 250, 250];
const INK: Rgb = [20, 20, 20];
const WASH: Rgb = [250, 230, 210];

/** Answers every request with `answer`, and records the URLs asked for. */
function stubFetch(answer: () => Promise<Response>) {
  const fetched = vi.fn<(url: string) => Promise<Response>>(answer);
  vi.stubGlobal('fetch', fetched);
  return fetched;
}

/** Everything printed to stdout so far, as one string. */
function captureStdout() {
  const stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
  return () => stdout.mock.calls.map(([text]) => String(text)).join('');
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const BASELINES = 'packages/visual-diff/__baselines__';
const LIGHT_ATOM = 'atoms__desktop__light__';

/** A light desktop atom this repository both draws and has baselined, whichever comes
 *  first: the copies of this suite share no story, so none is named. Null where every
 *  atom is drawn on another repository's boards. */
const DRAWN = (() => {
  const exports = 'designs/exports';
  for (const file of readdirSync(exports).filter((name) =>
    name.endsWith('.tiles.json'),
  )) {
    const { tiles } = JSON.parse(readFileSync(join(exports, file), 'utf8'));
    const key = Object.keys(tiles).find(
      (name) => name.startsWith(LIGHT_ATOM) && existsSync(`${BASELINES}/${name}.png`),
    );
    if (key) return { key, stem: file.replace('.tiles.json', '') };
  }
  return null;
})();

/** A baselined light desktop atom, drawn here or not. */
const BASELINED = String(
  readdirSync(BASELINES).find((name) => name.startsWith(LIGHT_ATOM)),
).replace('.png', '');

describe('parseTarget', () => {
  it('reads a bare variant key from the committed baselines', () => {
    // Act
    const target = parseTarget('atoms__desktop__light__atoms-badge--accent');

    // Assert
    expect(target).toEqual({
      key: 'atoms__desktop__light__atoms-badge--accent',
      label: 'baselines',
    });
  });

  it('reads the set, the key and the console from a shot view URL', () => {
    // Act
    const target = parseTarget(
      'http://127.0.0.1:3300/set/v1.9.0/shot/atoms__desktop__dark__atoms-badge--accent?view=overlay',
    );

    // Assert
    expect(target).toEqual({
      origin: 'http://127.0.0.1:3300',
      label: 'v1.9.0',
      key: 'atoms__desktop__dark__atoms-badge--accent',
    });
  });

  it('refuses a console URL that is not a shot view', () => {
    // Act
    const read = () => parseTarget('http://127.0.0.1:3300/report/abc');

    // Assert
    expect(read).toThrow(/is not a shot view/);
  });
});

describe('parseKey', () => {
  it('splits a four-part key', () => {
    // Act
    const variant = parseKey('atoms__mobile__dark__atoms-badge--accent');

    // Assert
    expect(variant).toEqual({
      tier: 'atoms',
      viewport: 'mobile',
      theme: 'dark',
      storyId: 'atoms-badge--accent',
    });
  });

  it('reads a locale between the theme and the story id', () => {
    // Act
    const variant = parseKey('atoms__desktop__light__es__atoms-badge--accent');

    // Assert
    expect(variant).toMatchObject({ locale: 'es', storyId: 'atoms-badge--accent' });
  });

  it('refuses anything else', () => {
    // Act
    const read = () => parseKey('atoms__desktop');

    // Assert
    expect(read).toThrow(/is not a variant key/);
  });
});

describe('parseArgs', () => {
  it('reads every flag, resolving files and trimming the origin', () => {
    // Act
    const args = parseArgs('atoms__desktop__light__atoms-badge--accent', [
      '--png',
      'shot.png',
      '--storybook',
      'http://localhost:6007/',
      '--save',
      'out',
    ]);

    // Assert
    expect(args).toEqual({
      target: { key: 'atoms__desktop__light__atoms-badge--accent', label: 'baselines' },
      png: resolve('shot.png'),
      storybook: 'http://localhost:6007',
      save: resolve('out'),
    });
  });

  it('defaults to the local Storybook and no file', () => {
    // Act
    const args = parseArgs('atoms__desktop__light__atoms-badge--accent', []);

    // Assert
    expect(args).toMatchObject({
      png: undefined,
      storybook: 'http://localhost:6006',
      save: undefined,
    });
  });

  it.each([
    [['--png'], '--png needs a value'],
    [['--png', '--save'], '--png needs a value'],
    [['--size', '3'], 'unknown flag --size'],
  ])('exits 2 with the usage for %j', (rest, why) => {
    // Arrange
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    vi.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`exit ${code}`);
    });

    // Act
    const read = () => parseArgs('atoms__desktop__light__atoms-badge--accent', rest);

    // Assert
    expect(read).toThrow('exit 2');
    expect(String(stderr.mock.calls[0]?.[0])).toContain(why);
    expect(String(stderr.mock.calls[0]?.[0])).toContain('usage: tile-rows.mjs');
  });
});

describe('globalsOf', () => {
  it('names the theme, and the locale only for a story listed for it', () => {
    // Act
    const plain = globalsOf({ theme: 'dark' });
    const localised = globalsOf({ theme: 'light', locale: 'es' });

    // Assert
    expect(plain).toMatch(/:dark$/);
    expect(plain).not.toContain(';');
    expect(localised.split(';')).toHaveLength(2);
    expect(localised).toMatch(/:es$/);
  });
});

describe('sourceSpan', () => {
  it('covers the export pixels one design pixel spans', () => {
    // Act
    const span = sourceSpan(4, 2, [0, 99]);

    // Assert
    expect(span).toEqual([4, 6]);
  });

  it('keeps an edge cell inside the inset, so it reads its inner neighbour', () => {
    // Act
    const first = sourceSpan(0, 2, [1, 6]);
    const last = sourceSpan(6, 2, [1, 6]);

    // Assert
    expect(first).toEqual([1, 2]);
    expect(last).toEqual([6, 7]);
  });
});

describe('cropToDesignPixels', () => {
  it('box-averages the tile from the export scale down to 1:1', () => {
    // Arrange: a 4×4 tile at @2, left half black, right half white.
    const board = image(4, 4, (x) => (x < 2 ? [0, 0, 0] : [255, 255, 255]));

    // Act
    const tile = cropToDesignPixels(board, [0, 0, 4, 4], 2);

    // Assert
    expect([tile.width, tile.height]).toEqual([2, 2]);
    expect(Array.from(tile.data.slice(0, 4))).toEqual([0, 0, 0, 255]);
    expect(Array.from(tile.data.slice(4, 8))).toEqual([255, 255, 255, 255]);
  });

  it('skips the blended seam the board draws around the tile', () => {
    // Arrange: a grey tile at @1 whose outermost ring is the neighbour's red.
    const board = image(6, 6, (x, y) =>
      x === 0 || y === 0 || x === 5 || y === 5 ? [255, 0, 0] : [128, 128, 128],
    );

    // Act
    const tile = cropToDesignPixels(board, [0, 0, 6, 6], 1);

    // Assert
    expect(Array.from(tile.data.slice(0, 3))).toEqual([128, 128, 128]);
  });
});

describe('row reading', () => {
  // 10 wide: plain rows 0–1, ink rows 2–3 (columns 3–6), a wash band 4–5, plain 6.
  const shot = image(10, 7, (x, y) => {
    if ((y === 2 || y === 3) && x >= 3 && x <= 6) return INK;
    if (y === 4 || y === 5) return WASH;
    return GROUND;
  });
  const groundSum = GROUND[0] + GROUND[1] + GROUND[2];

  it('classifies a row as ink, tint or plain', () => {
    // Act
    const kinds = [0, 2, 4].map((y) => classifyRow(shot, y, groundSum));

    // Assert
    expect(kinds).toEqual(['plain', 'ink', 'tint']);
  });

  it('reads a dot of colour as plain, not as a band', () => {
    // Arrange
    const dot = image(10, 1, (x) => (x === 0 ? WASH : GROUND));

    // Act
    const kind = classifyRow(dot, 0, groundSum);

    // Assert
    expect(kind).toBe('plain');
  });

  it('joins neighbouring rows of one kind into runs', () => {
    // Act
    const runs = rowRuns(shot);

    // Assert
    expect(runs).toEqual([
      { kind: 'plain', from: 0, to: 1 },
      { kind: 'ink', from: 2, to: 3 },
      { kind: 'tint', from: 4, to: 5 },
      { kind: 'plain', from: 6, to: 6 },
    ]);
  });

  it('gives an ink run its first and last inked column', () => {
    // Act
    const columns = inkColumns(shot, { kind: 'ink', from: 2, to: 3 });

    // Assert
    expect(columns).toEqual([3, 6]);
  });

  it('gives a run with no ink no columns', () => {
    // Act
    const columns = inkColumns(shot, { kind: 'plain', from: 0, to: 1 });

    // Assert
    expect(columns).toBeNull();
  });

  it('prints a run as kind, span and height', () => {
    // Act
    const line = formatRun({ kind: 'ink', from: 2, to: 3 });

    // Assert
    expect(line).toBe('ink      2–3    (2)');
  });
});

describe('locateTile', () => {
  // reason: a repository whose atoms are all drawn on another's boards has no tile to find.
  it.skipIf(DRAWN === null)('finds a committed tile on its board export', () => {
    // Act
    const tile = locateTile(DRAWN?.key);

    // Assert
    expect(tile.stem).toBe(DRAWN?.stem);
    expect(tile.rect).toHaveLength(4);
  });

  it('names the boards check for a key no board draws', () => {
    // Act
    const locate = () => locateTile('atoms__desktop__light__atoms-nothing--here');

    // Assert
    expect(locate).toThrow(/no tile on any board export/);
  });
});

describe('printing', () => {
  // Ink rows 2–3 on the tile, 3–4 on the shot: one row lower.
  const tile = image(10, 7, (x, y) => ((y === 2 || y === 3) && x >= 3 ? INK : GROUND));
  const shot = image(10, 7, (x, y) => ((y === 3 || y === 4) && x >= 3 ? INK : GROUND));

  it("prints an image as its runs, with an ink run's columns", () => {
    // Arrange
    const stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

    // Act
    printImage('tile', tile);

    // Assert
    const printed = stdout.mock.calls.map(([text]) => String(text)).join('');
    expect(printed).toContain('tile — 10×7');
    expect(printed).toContain('cols 3–9 (7)');
  });

  it("pairs the ink runs and prints the shot's offset", () => {
    // Arrange
    const stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

    // Act
    printInkPairs(tile, shot);

    // Assert
    const printed = stdout.mock.calls.map(([text]) => String(text)).join('');
    expect(printed).toContain('(1 vs 1 runs)');
    expect(printed).toMatch(/2–3\s+3–4\s+\+1/);
  });

  it.each([
    ['the shot lost a line', 2, 1, /2\s+3–3\s+—$/],
    ['the shot gained a line', 1, 2, /2\s+—\s+3–3$/],
  ])('leaves a run without its pair as a dash when %s', (_, inTile, inShot, unpaired) => {
    // Arrange: one ink row per line of text, at rows 1 and 3.
    const lines = (count: number) =>
      image(10, 5, (x, y) => (x >= 3 && y % 2 === 1 && y < count * 2 ? INK : GROUND));
    const printed = captureStdout();

    // Act
    printInkPairs(lines(inTile), lines(inShot));

    // Assert
    const rowsPrinted = printed().trimEnd().split('\n');
    expect(printed()).toContain(`(${inTile} vs ${inShot} runs)`);
    expect(rowsPrinted.at(-2)).toMatch(/1\s+1–1\s+1–1\s+0$/);
    expect(rowsPrinted.at(-1)?.trimEnd()).toMatch(unpaired);
  });
});

describe('files and servers', () => {
  const KEY = BASELINED;
  const ORIGIN = 'http://127.0.0.1:3300';
  const STORYBOOK = 'http://localhost:6006';
  const small = image(4, 3, () => WASH);
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'tile-rows-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  describe('readShot', () => {
    it('reads the file --png names, over the console that served the URL', async () => {
      // Arrange
      const png = join(dir, 'mine.png');
      writeFileSync(png, PNG.sync.write(small));
      const fetched = stubFetch(async () => new Response(null, { status: 500 }));

      // Act
      const shot = await readShot({
        target: { key: KEY, origin: ORIGIN, label: 'v1.9.0' },
        png,
      });

      // Assert
      expect(shot.from).toBe(png);
      expect([shot.image.width, shot.image.height]).toEqual([4, 3]);
      expect(fetched).not.toHaveBeenCalled();
    });

    it('fetches a set from the console, its label encoded', async () => {
      // Arrange
      const url = `${ORIGIN}/api/sets/my%20set/shots/${KEY}.png`;
      const fetched = stubFetch(async () => new Response(PNG.sync.write(small)));

      // Act
      const shot = await readShot({
        target: { key: KEY, origin: ORIGIN, label: 'my set' },
      });

      // Assert
      expect(fetched.mock.calls[0]?.[0]).toBe(url);
      expect(shot.from).toBe(url);
      expect([shot.image.width, shot.image.height]).toEqual([4, 3]);
    });

    it.each([
      ['404', async () => new Response(null, { status: 404 })],
      ['nothing', () => Promise.reject(new TypeError('fetch failed'))],
    ])('asks whether the console is up when it answered %s', async (status, answer) => {
      // Arrange
      stubFetch(answer);

      // Act
      const read = readShot({ target: { key: KEY, origin: ORIGIN, label: 'v1.9.0' } });

      // Assert
      await expect(read).rejects.toThrow(`answered ${status} — is the console up?`);
    });

    it('reads a bare variant key from the committed baselines', async () => {
      // Arrange
      const fetched = stubFetch(async () => new Response(null, { status: 500 }));

      // Act
      const shot = await readShot({ target: { key: KEY, label: 'baselines' } });

      // Assert
      expect(shot.from).toBe(resolve(`packages/visual-diff/__baselines__/${KEY}.png`));
      expect(shot.image.width).toBeGreaterThan(0);
      expect(fetched).not.toHaveBeenCalled();
    });

    it('names the path of a baseline that is not committed', async () => {
      // Arrange
      const key = 'atoms__desktop__light__atoms-nothing--here';

      // Act
      const read = readShot({ target: { key, label: 'baselines' } });

      // Assert
      await expect(read).rejects.toThrow(/no screenshot at .*atoms-nothing--here\.png/);
    });
  });

  describe('storySource', () => {
    const index = {
      entries: {
        'atoms-badge--accent': {
          importPath: '../../packages/ui/src/atoms/Badge.stories.tsx',
        },
      },
    };

    it("resolves the story's import path from the repository root", async () => {
      // Arrange
      const fetched = stubFetch(async () => Response.json(index));

      // Act
      const source = await storySource(STORYBOOK, 'atoms-badge--accent');

      // Assert
      expect(fetched.mock.calls[0]?.[0]).toBe(`${STORYBOOK}/index.json`);
      expect(source).toBe('packages/ui/src/atoms/Badge.stories.tsx');
    });

    it.each([
      ['does not list the story', async () => Response.json({ entries: {} })],
      ['answers an error', async () => Response.json(index, { status: 500 })],
      ['is not up', () => Promise.reject(new TypeError('fetch failed'))],
      ['answers something that is not JSON', async () => new Response('<html>')],
    ])('gives no source when Storybook %s', async (_, answer) => {
      // Arrange
      stubFetch(answer);

      // Act
      const source = await storySource(STORYBOOK, 'atoms-badge--accent');

      // Assert
      expect(source).toBeNull();
    });
  });

  describe('printAddresses', () => {
    const tile = {
      stem: '01-atoms-1',
      png: 'unused.png',
      rect: [116, 690, 2266, 45],
      scale: 2,
    };

    it('prints the console views of a shot read from its URL', async () => {
      // Arrange
      stubFetch(async () => Response.json({ entries: {} }));
      const printed = captureStdout();
      const target = { key: KEY, origin: ORIGIN, label: 'v1.9.0' };

      // Act
      await printAddresses(
        { target, storybook: STORYBOOK },
        parseKey(KEY),
        tile,
        resolve('designs/shot.png'),
      );

      // Assert
      const view = `${ORIGIN}/set/v1.9.0/shot/${KEY}`;
      expect(printed()).toContain(`shot view   ${view}\n`);
      expect(printed()).toContain(`overlay     ${view}?view=overlay&blend=difference\n`);
      expect(printed()).toContain('tier        atoms · desktop · light\n');
      expect(printed()).toContain('screenshot  designs/shot.png\n');
      expect(printed()).toContain(`board       designs/01-atoms-1.pen — frame "${KEY}"`);
      expect(printed()).toContain('01-atoms-1.png @2, rect [116, 690, 2266, 45]');
    });

    it('says what is missing for a bare key with Storybook down', async () => {
      // Arrange
      const key = 'atoms__mobile__dark__es__atoms-badge--accent';
      stubFetch(() => Promise.reject(new TypeError('fetch failed')));
      const printed = captureStdout();

      // Act
      await printAddresses(
        { target: { key, label: 'baselines' }, storybook: STORYBOOK },
        parseKey(key),
        tile,
        'shot.png',
      );

      // Assert
      expect(printed()).toContain('shot view   — (no console URL given)\n');
      expect(printed()).toContain('overlay     —\n');
      expect(printed()).toContain('source      — (Storybook not reachable)\n');
      expect(printed()).toContain('tier        atoms · mobile · dark · es\n');
      expect(printed()).toContain('viewport.value:mobile\n');
    });
  });

  describe('saveImages', () => {
    it('writes both images into a folder it makes, and the command to compare them', () => {
      // Arrange
      const out = join(dir, 'new', 'folder');
      const shot = image(5, 2, () => INK);
      const printed = captureStdout();

      // Act
      saveImages(out, small, shot);

      // Assert
      const [tilePng, shotPng] = [join(out, 'tile.png'), join(out, 'shot.png')];
      const savedTile = PNG.sync.read(readFileSync(tilePng));
      const savedShot = PNG.sync.read(readFileSync(shotPng));
      expect([savedTile.width, savedTile.height]).toEqual([4, 3]);
      expect([savedShot.width, savedShot.height]).toEqual([5, 2]);
      expect(printed()).toContain(
        `node scripts/pen/tile-diff.mjs ${tilePng} ${shotPng}\n`,
      );
    });
  });
});
