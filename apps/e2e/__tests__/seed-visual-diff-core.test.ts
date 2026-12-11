import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

import { afterEach, describe, expect, it } from 'vitest';

import {
  type Graft,
  type Overlay,
  PINNED_LABELS,
  SHOT_PX,
  SeedError,
  USAGE,
  crc32,
  graftReport,
  parseArgs,
  readOverlay,
  seedWorld,
  shotPng,
  shotSeed,
  verify,
  verifyCounts,
  verifyHistory,
  verifyReport,
  verifySets,
  verifyShots,
  worstFirst,
  writeBaselines,
  writeShotTrees,
} from '../scripts/lib/seed-visual-diff-core.mjs';

const workspace = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURES = resolve(workspace, '..', 'visual-diff-ui', 'fixtures');
const OVERLAY = join(workspace, 'seed', 'visual-diff');

const REPORT = 'main-2026-08-17__main-2026-08-13';
const KEY = 'atoms__desktop__light__atoms-prose--default';
const OTHER_KEY = 'atoms__desktop__dark__atoms-prose--default';

const dirs: string[] = [];

function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), 'seed-core-'));
  dirs.push(dir);

  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const readJson = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'));

function writeJson(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(value));
}

/** The chunks of a PNG, by type, with the CRC each one carries. */
interface Chunk {
  type: string;
  data: Buffer;
  crc: number;
}

function chunks(png: Buffer): Chunk[] {
  const out: Chunk[] = [];
  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at);
    const type = png.toString('ascii', at + 4, at + 8);
    const data = png.subarray(at + 8, at + 8 + length);
    out.push({ type, data, crc: png.readUInt32BE(at + 8 + length) });
    at += 12 + length;
  }

  return out;
}

/** One history record of the exact shape `lib/jobs.ts` writes. */
function run(id: string, exitCode: number | null, extra: Record<string, unknown> = {}) {
  return {
    id,
    mode: 'capture',
    label: 'main-2026-08-17',
    startedAt: '2026-08-17T10:00:00.000Z',
    endedAt: '2026-08-17T10:01:00.000Z',
    exitCode,
    reportId: null,
    ...extra,
  };
}

const ALL_OUTCOMES = [run('a', 0), run('b', 1), run('c', 2), run('d', null)];

/** The chips `goodReport`'s three variants add up to. */
const FULL_COUNTS = {
  unchanged: 3,
  changed: 0,
  added: 1,
  removed: 1,
  errored: 0,
  a11y: 1,
};

/** A report that keeps every promise `verifyReport` checks, and the after set its
 *  added variant has to be found in. */
function goodReport(target: string, overrides: Record<string, unknown> = {}) {
  writeJson(join(target, 'reports', REPORT, 'summary.json'), {
    counts: FULL_COUNTS,
    warnings: [
      'organisms-siteheader--default was unstable on its first attempt',
      'atoms-tag--hidden skipped by visual-diff:skip',
    ],
    variants: [
      { key: KEY, bucket: 'added' },
      { key: OTHER_KEY, bucket: 'removed' },
      { key: 'atoms__mobile__light__atoms-prose--default', bucket: 'a11y' },
    ],
    ...overrides,
  });
  writeJson(join(target, 'sets', 'main-2026-08-13', `${KEY}.png`), 'png');
}

const graft: Graft = { report: REPORT, warnings: [], variants: [] };

describe('crc32', () => {
  it('matches the ISO 3309 check value', () => {
    // Arrange
    const bytes = Buffer.from('123456789', 'ascii');

    // Act
    const crc = crc32(bytes);

    // Assert
    expect(crc).toBe(0xcbf43926);
  });

  it('is zero for no bytes', () => {
    // Arrange
    const bytes = Buffer.alloc(0);

    // Act
    const crc = crc32(bytes);

    // Assert
    expect(crc).toBe(0);
  });
});

describe('shotPng', () => {
  it('writes an opaque RGBA image of SHOT_PX squared', () => {
    // Arrange
    const seed = KEY;

    // Act
    const png = shotPng(seed);

    // Assert
    const [ihdr, idat, iend] = chunks(png) as [Chunk, Chunk, Chunk];
    expect(png.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
    expect([ihdr.type, idat.type, iend.type]).toEqual(['IHDR', 'IDAT', 'IEND']);
    expect([ihdr.data.readUInt32BE(0), ihdr.data.readUInt32BE(4)]).toEqual([
      SHOT_PX,
      SHOT_PX,
    ]);
    expect([...ihdr.data.subarray(8)]).toEqual([8, 6, 0, 0, 0]);
    const raw = inflateSync(idat.data);
    const stride = 1 + SHOT_PX * 4;
    expect(raw.length).toBe(SHOT_PX * stride);
    for (let row = 0; row < SHOT_PX; row += 1) {
      expect(raw[row * stride]).toBe(0);
      for (let alpha = row * stride + 4; alpha < (row + 1) * stride; alpha += 4) {
        expect(raw[alpha]).toBe(0xff);
      }
    }
  });

  it('carries a CRC on every chunk that matches its type and data', () => {
    // Arrange
    const png = shotPng(KEY);

    // Act
    const found = chunks(png);

    // Assert
    for (const { type, data, crc } of found) {
      expect(crc).toBe(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])));
    }
  });

  it('is a pure function of its seed', () => {
    // Arrange
    const first = shotPng(KEY);

    // Act
    const second = shotPng(KEY);

    // Assert
    expect(second.equals(first)).toBe(true);
    expect(shotPng(OTHER_KEY).equals(first)).toBe(false);
  });
});

describe('shotSeed', () => {
  it('mixes the set label into a drifted key', () => {
    // Arrange
    const drifted = [KEY];

    // Act
    const seed = shotSeed('main-2026-08-17', KEY, drifted);

    // Assert
    expect(seed).toBe(`main-2026-08-17::${KEY}`);
  });

  it('leaves every other key as its own seed, the same in every set', () => {
    // Arrange
    const drifted = [KEY];

    // Act
    const seeds = ['main-2026-08-17', 'main-2026-08-16'].map((label) =>
      shotSeed(label, OTHER_KEY, drifted),
    );

    // Assert
    expect(seeds).toEqual([OTHER_KEY, OTHER_KEY]);
  });
});

describe('worstFirst', () => {
  it('orders by shared-box pixels, most first, then by key', () => {
    // Arrange
    const variants = [
      { key: 'b', overlapDiffPixels: 0 },
      { key: 'c', overlapDiffPixels: 90 },
      { key: 'a', overlapDiffPixels: 0 },
    ];

    // Act
    const sorted = [...variants].sort(worstFirst);

    // Assert
    expect(sorted.map((variant) => variant.key)).toEqual(['c', 'a', 'b']);
  });
});

describe('parseArgs', () => {
  it('resolves the target and reads no flag as the seeded world', () => {
    // Arrange
    const argv = ['world'];

    // Act
    const args = parseArgs(argv);

    // Assert
    expect(args).toEqual({ target: resolve('world'), mutating: false, empty: false });
  });

  it('takes a flag on either side of the target', () => {
    // Arrange
    const argv = ['--mutating', 'world', '--empty'];

    // Act
    const args = parseArgs(argv);

    // Assert
    expect(args).toEqual({ target: resolve('world'), mutating: true, empty: true });
  });

  it.each([
    ['no target', []],
    ['two targets', ['one', 'two']],
  ])('refuses %s with the usage line', (_, argv) => {
    // Arrange
    const act = () => parseArgs(argv);

    // Act + Assert
    expect(act).toThrow(new SeedError(USAGE));
  });

  it('refuses a flag it does not know, by name', () => {
    // Arrange
    const argv = ['world', '--wreck'];

    // Act
    const act = () => parseArgs(argv);

    // Assert
    expect(act).toThrow('unknown flag --wreck');
  });
});

describe('verifyShots', () => {
  it('accepts drifted keys that are seeded variant keys', () => {
    // Arrange
    const shots = { variants: [KEY, OTHER_KEY], drifted: [KEY] };

    // Act
    const act = () => verifyShots(shots);

    // Assert
    expect(act).not.toThrow();
  });

  it('refuses a key the differ cannot place', () => {
    // Arrange
    const shots = { variants: ['not-a-key'], drifted: [] };

    // Act
    const act = () => verifyShots(shots);

    // Assert
    expect(act).toThrow('not-a-key is not a variant key the differ can place');
  });

  it('refuses a drifted key no set carries', () => {
    // Arrange
    const shots = { variants: [KEY], drifted: [OTHER_KEY] };

    // Act
    const act = () => verifyShots(shots);

    // Assert
    expect(act).toThrow(`drifted key ${OTHER_KEY} is not one of the seeded variants`);
  });
});

describe('verifySets', () => {
  const sets = PINNED_LABELS.map((label) => ({ label }));

  it('refuses labels that are not the pinned five, in order', () => {
    // Arrange
    const target = scratch();
    const reordered = [...sets].reverse();

    // Act
    const act = () => verifySets(target, reordered);

    // Assert
    expect(act).toThrow(SeedError);
    expect(act).toThrow(/the scenarios pin main-2026-08-17/);
  });

  it('refuses a set too small to render in kB', () => {
    // Arrange
    const target = scratch();
    for (const { label } of sets) {
      mkdirSync(join(target, 'sets', label), { recursive: true });
      writeFileSync(join(target, 'sets', label, 'a.png'), Buffer.alloc(1_000));
    }
    const thin = PINNED_LABELS[2] as string;
    writeFileSync(join(target, 'sets', thin, 'a.png'), Buffer.alloc(999));

    // Act
    const act = () => verifySets(target, sets);

    // Assert
    expect(act).toThrow(`sets/${thin} is 999 bytes`);
  });
});

describe('verifyHistory', () => {
  it('accepts one record per outcome word', () => {
    // Arrange
    const target = scratch();
    writeJson(join(target, 'history.json'), ALL_OUTCOMES);

    // Act
    const act = () => verifyHistory(target);

    // Assert
    expect(act).not.toThrow();
  });

  it('refuses a record carrying a field the console does not know', () => {
    // Arrange
    const target = scratch();
    writeJson(join(target, 'history.json'), [...ALL_OUTCOMES, run('e', 0, { extra: 1 })]);

    // Act
    const act = () => verifyHistory(target);

    // Assert
    expect(act).toThrow('history record e does not carry exactly');
  });

  it('refuses a record missing a field', () => {
    // Arrange
    const target = scratch();
    const { reportId: _dropped, ...short } = run('e', 0);
    writeJson(join(target, 'history.json'), [...ALL_OUTCOMES, short]);

    // Act
    const act = () => verifyHistory(target);

    // Assert
    expect(act).toThrow('history record e does not carry exactly');
  });

  it('refuses a history with no interrupted run', () => {
    // Arrange
    const target = scratch();
    writeJson(join(target, 'history.json'), ALL_OUTCOMES.slice(0, 3));

    // Act
    const act = () => verifyHistory(target);

    // Assert
    expect(act).toThrow('no history record exits null');
  });
});

describe('verifyCounts', () => {
  it('accepts counts that add up to the variants plus unchanged', () => {
    // Arrange
    const summary = {
      counts: { unchanged: 5, changed: 2 },
      variants: [{}, {}],
    };

    // Act
    const act = () => verifyCounts(REPORT, summary);

    // Assert
    expect(act).not.toThrow();
  });

  it('refuses a chip the cards under it do not add up to', () => {
    // Arrange
    const summary = { counts: { unchanged: 5, changed: 3 }, variants: [{}, {}] };

    // Act
    const act = () => verifyCounts(REPORT, summary);

    // Assert
    expect(act).toThrow(`${REPORT}: 8 counted, 7 variants + unchanged`);
  });
});

describe('verifyReport', () => {
  it('accepts a report that keeps every promise', () => {
    // Arrange
    const target = scratch();
    goodReport(target);

    // Act
    const act = () => verifyReport(target, graft);

    // Assert
    expect(act).not.toThrow();
  });

  it.each([
    // The chips still add up, so the count check passes and this one decides.
    [
      'no accessibility failure',
      { a11y: 0, changed: 1 },
      'carries no accessibility failure',
    ],
    ['no removed variant', { removed: 0, changed: 1 }, 'carries no removed variant'],
  ])('refuses a report with %s', (_, counts, message) => {
    // Arrange
    const target = scratch();
    goodReport(target, {
      counts: { ...FULL_COUNTS, ...counts },
    });

    // Act
    const act = () => verifyReport(target, graft);

    // Assert
    expect(act).toThrow(message);
  });

  it('refuses a report with no added variant', () => {
    // Arrange
    const target = scratch();
    goodReport(target, {
      counts: { unchanged: 4, changed: 0, added: 0, removed: 1, errored: 0, a11y: 1 },
      variants: [
        { key: OTHER_KEY, bucket: 'removed' },
        { key: KEY, bucket: 'a11y' },
      ],
    });

    // Act
    const act = () => verifyReport(target, graft);

    // Assert
    expect(act).toThrow('carries no added variant');
  });

  it('refuses an added variant its after set does not hold', () => {
    // Arrange
    const target = scratch();
    goodReport(target);
    rmSync(join(target, 'sets', 'main-2026-08-13', `${KEY}.png`));

    // Act
    const act = () => verifyReport(target, graft);

    // Assert
    expect(act).toThrow(`added ${KEY} is not in its after set`);
  });

  it.each([
    ['an unstable story', ['atoms-tag--hidden skipped by visual-diff:skip'], 'unstable'],
    ['a skipped story', ['x was unstable on its first attempt'], 'skipped story'],
  ])('refuses a report with no warning about %s', (_, warnings, message) => {
    // Arrange
    const target = scratch();
    goodReport(target, { warnings });

    // Act
    const act = () => verifyReport(target, graft);

    // Assert
    expect(act).toThrow(message);
  });
});

describe('graftReport', () => {
  it('merges the variants worst first, recounts every bucket but unchanged, drops isSample', () => {
    // Arrange
    const target = scratch();
    writeJson(join(target, 'reports', REPORT, 'summary.json'), {
      isSample: true,
      counts: { unchanged: 9, changed: 1, removed: 0 },
      warnings: ['from the fixture'],
      variants: [{ key: 'z', bucket: 'changed', overlapDiffPixels: 10 }],
    });
    const fabricated: Graft = {
      report: REPORT,
      warnings: ['from the overlay'],
      variants: [
        { key: 'a', bucket: 'removed', overlapDiffPixels: 0 },
        { key: 'b', bucket: 'changed', overlapDiffPixels: 50 },
      ],
    };

    // Act
    graftReport(target, fabricated);

    // Assert
    const summary = readJson(join(target, 'reports', REPORT, 'summary.json')) as {
      variants: { key: string }[];
    };
    expect(summary).toMatchObject({
      counts: { unchanged: 9, changed: 2, removed: 1 },
      warnings: ['from the fixture', 'from the overlay'],
    });
    expect(summary).not.toHaveProperty('isSample');
    expect(summary.variants.map((variant) => variant.key)).toEqual(['b', 'z', 'a']);
  });

  it('writes each grafted variant only the sides it has', () => {
    // Arrange
    const target = scratch();
    writeJson(join(target, 'reports', REPORT, 'summary.json'), {
      counts: { unchanged: 0 },
      warnings: [],
      variants: [],
    });
    const fabricated: Graft = {
      report: REPORT,
      warnings: [],
      variants: [
        { key: 'gone', bucket: 'removed', overlapDiffPixels: 0 },
        { key: 'new', bucket: 'added', overlapDiffPixels: 0 },
        { key: 'moved', bucket: 'changed', overlapDiffPixels: 1 },
      ],
    };

    // Act
    graftReport(target, fabricated);

    // Assert
    expect(readdirSync(join(target, 'reports', REPORT, 'shots')).sort()).toEqual([
      'gone.baseline.png',
      'moved.baseline.png',
      'moved.candidate.png',
      'moved.diff.png',
      'new.candidate.png',
    ]);
  });
});

describe('writeShotTrees', () => {
  it('gives a drifted key different bytes per set and every other key the same', () => {
    // Arrange
    const target = scratch();
    const sets = [{ label: 'one' }, { label: 'two' }];
    const shots = { variants: [KEY, OTHER_KEY], drifted: [KEY] };

    // Act
    writeShotTrees(target, sets, shots);

    // Assert
    const bytes = (label: string, key: string) =>
      readFileSync(join(target, 'sets', label, `${key}.png`));
    expect(bytes('one', KEY).equals(bytes('two', KEY))).toBe(false);
    expect(bytes('one', OTHER_KEY).equals(bytes('two', OTHER_KEY))).toBe(true);
  });
});

describe('writeBaselines', () => {
  it('writes one shot per variant and the corpus stamp', () => {
    // Arrange
    const target = scratch();
    const shots = { variants: [KEY], drifted: [] };

    // Act
    writeBaselines(target, shots, { platform: 'linux' });

    // Assert
    expect(readdirSync(join(target, '__baselines__')).sort()).toEqual([
      'BASELINE_ENV.json',
      `${KEY}.png`,
    ]);
    expect(readJson(join(target, '__baselines__', 'BASELINE_ENV.json'))).toEqual({
      platform: 'linux',
    });
  });
});

describe('verify', () => {
  /** A world the four content checks pass, so only the worktree rule decides. */
  function world(withRegistry: boolean): { target: string; overlay: Overlay } {
    const target = scratch();
    const shots = { variants: [KEY], drifted: [] };
    const sets = PINNED_LABELS.map((label) => ({ label }));
    for (const { label } of sets) {
      mkdirSync(join(target, 'sets', label), { recursive: true });
      writeFileSync(join(target, 'sets', label, 'a.png'), Buffer.alloc(1_000));
    }
    writeJson(join(target, 'history.json'), ALL_OUTCOMES);
    goodReport(target);
    if (withRegistry) writeJson(join(target, 'worktrees.json'), {});

    return {
      target,
      overlay: { sets, history: [], worktrees: {}, shots, graft, baselineEnv: {} },
    };
  }

  it('refuses a mutating world that registered a worktree', () => {
    // Arrange
    const { target, overlay } = world(true);

    // Act
    const act = () => verify(target, overlay, true);

    // Assert
    expect(act).toThrow('the mutating world registered a worktree');
  });

  it('refuses a seeded world with no worktree to refuse a delete over', () => {
    // Arrange
    const { target, overlay } = world(false);

    // Act
    const act = () => verify(target, overlay, false);

    // Assert
    expect(act).toThrow('the seeded world registered no worktree');
  });
});

// The committed fixture and overlay, seeded into a scratch directory: what the
// Playwright webServer runs, minus the process around it.
describe('seedWorld', () => {
  const paths = { fixtures: FIXTURES, overlayDir: OVERLAY };

  it('builds the seeded world with its worktree hold', () => {
    // Arrange
    const target = join(scratch(), 'seeded');

    // Act
    const line = seedWorld({ target, mutating: false, empty: false, ...paths });

    // Assert
    expect(line).toMatch(/5 sets, \d+ runs, one worktree hold$/);
    expect(existsSync(join(target, 'worktrees.json'))).toBe(true);
    expect(existsSync(join(target, '__baselines__'))).toBe(false);
    expect(readdirSync(join(target, 'sets'))).toEqual(
      expect.arrayContaining([...PINNED_LABELS]),
    );
  });

  it('builds the mutating world with baselines and no hold', () => {
    // Arrange
    const target = join(scratch(), 'mutating');

    // Act
    const line = seedWorld({ target, mutating: true, empty: false, ...paths });

    // Assert
    expect(line).toMatch(/baselines, no worktree hold$/);
    expect(existsSync(join(target, 'worktrees.json'))).toBe(false);
    expect(existsSync(join(target, '__baselines__', 'BASELINE_ENV.json'))).toBe(true);
  });

  it('wipes what the last run left and seeds nothing in the sample world', () => {
    // Arrange
    const target = join(scratch(), 'sample');
    writeJson(join(target, 'leftover.json'), {});

    // Act
    const line = seedWorld({ target, mutating: false, empty: true, ...paths });

    // Assert
    expect(line).toMatch(/is empty \(sample mode\)$/);
    expect(readdirSync(target)).toEqual([]);
  });

  it('reads the same overlay the worlds are built from', () => {
    // Arrange
    const dir = OVERLAY;

    // Act
    const overlay = readOverlay(dir);

    // Assert
    expect(overlay.sets.map((set) => set.label)).toEqual(PINNED_LABELS);
    expect(overlay.graft.report).toBe(REPORT);
  });
});
