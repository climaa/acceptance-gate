import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { HOST } from '@gate/visual-diff/policy';
// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.ts` include means tsc typechecks this file.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { differFor } from '../lib/differ';
import { compareSets } from '../lib/runner';
import { servedRepo } from '../lib/served-repo';
import {
  ALIASED_SUBPATHS,
  commonRoot,
  differAliases,
  differExport,
} from '../scripts/served-differ.mjs';

/**
 * The served repository's differ, and only its differ (D8, D9, FR-V3, FR-V4).
 *
 * The fixture is a torn-like child: a checkout whose differ is a copy of this one's
 * with one line changed in each of two files — `LOCALES` lists `es` too, and `HOST.image` is a
 * sentinel. The console's own policy reads an `__es__` key as no variant at all, so
 * a set holding one is the case where reading a child's set under the parent's
 * policy loses shots, as it loses 50 of torn's 662.
 *
 * The bundle half — `policy` aliased into the client and server builds — is a build,
 * not a unit: it is what next.config.mjs computes with `differAliases`, asserted
 * below, and what step 5's probe build confirmed.
 */

const REPO_ROOT = path.resolve(process.cwd(), '..', '..');
const OWN_DIFFER = path.join(REPO_ROOT, 'packages', 'visual-diff');
const FIXTURE_SHOTS = path.join(
  process.cwd(),
  'fixtures',
  'reports',
  'main-2026-08-17__main-2026-08-13',
  'shots',
);
const SENTINEL_IMAGE = 'served-child-sentinel:1.0.0';
const PIXEL_WORK_MS = 20_000;

const temporaryDirs: string[] = [];

afterEach(() => {
  vi.unstubAllEnvs();
  for (const dir of temporaryDirs.splice(0))
    fs.rmSync(dir, { recursive: true, force: true });
});

function tempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  temporaryDirs.push(dir);

  return dir;
}

/** A checkout whose differ is this one's, with `es` listed and a sentinel image.
 *  Its `node_modules` is this differ's, linked, as a child's own install would
 *  provide pngjs and pixelmatch. */
function servedChild(): string {
  const root = tempDir('vd-child-');
  const differ = path.join(root, 'packages', 'visual-diff');
  fs.writeFileSync(path.join(root, 'pnpm-workspace.yaml'), "packages: ['packages/*']\n");
  fs.mkdirSync(differ, { recursive: true });
  fs.cpSync(path.join(OWN_DIFFER, 'src'), path.join(differ, 'src'), {
    recursive: true,
    filter: (source) => !source.includes('__tests__'),
  });
  fs.copyFileSync(
    path.join(OWN_DIFFER, 'package.json'),
    path.join(differ, 'package.json'),
  );
  fs.symlinkSync(
    path.join(OWN_DIFFER, 'node_modules'),
    path.join(differ, 'node_modules'),
    'dir',
  );

  // A fixture that silently stayed the parent's would prove nothing, so each patch is
  // held to have changed its file.
  const patch = (file: string, from: string, to: string) => {
    const target = path.join(differ, 'src', file);
    const source = fs.readFileSync(target, 'utf8');
    expect(source).toContain(from);
    fs.writeFileSync(target, source.replace(from, to));
  };
  patch('project.mjs', "LOCALES = ['en'];", "LOCALES = ['en', 'es'];");
  patch(
    'policy.mjs',
    'image: `mcr.microsoft.com/playwright:${PLAYWRIGHT_IMAGE_TAG}`',
    `image: '${SENTINEL_IMAGE}'`,
  );

  return root;
}

/** Every file under `dir`, names and bytes, as one digest. Links are not followed:
 *  the linked `node_modules` is not the served tree's to write. */
function digest(dir: string): string {
  const hash = crypto.createHash('sha256');
  const walk = (at: string) => {
    for (const entry of fs
      .readdirSync(at, { withFileTypes: true })
      .sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const file = path.join(at, entry.name);
      hash.update(path.relative(dir, file));
      if (entry.isDirectory()) walk(file);
      else if (entry.isFile()) hash.update(fs.readFileSync(file));
    }
  };
  walk(dir);

  return hash.digest('hex');
}

/** One fixture story, as the `es` variant only a child listing `es` can mint, in
 *  two sets whose shots differ: set A holds the baseline, set B the candidate. */
function seedLocaleSets(dataDir: string): string {
  const name = fs
    .readdirSync(FIXTURE_SHOTS)
    .find((file) => file.endsWith('.baseline.png'));
  const key = name!.slice(0, -'.baseline.png'.length);
  const fields = key.split('__');
  const esKey = [...fields.slice(0, 3), 'es', fields[3]].join('__');

  for (const [label, kind] of [
    ['set-a', 'baseline'],
    ['set-b', 'candidate'],
  ] as const) {
    const dir = path.join(dataDir, 'sets', label);
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(
      path.join(FIXTURE_SHOTS, `${key}.${kind}.png`),
      path.join(dir, `${esKey}.png`),
    );
  }

  return esKey;
}

describe('the build-time alias (D8)', () => {
  it('points the console policy import at the served differ', () => {
    // Arrange
    const child = servedChild();
    const consoleDir = process.cwd();

    const aliases = differAliases(child, { differ: 'packages/visual-diff' }, consoleDir);

    // Act
    expect(Object.keys(aliases)).toEqual(['@gate/visual-diff/policy']);
    const target = aliases['@gate/visual-diff/policy']!;

    // Assert
    // `./`-relative to the console: the form Turbopack reads as a path.
    expect(target.startsWith('./')).toBe(true);
    expect(path.resolve(consoleDir, target)).toBe(
      path.join(child, 'packages', 'visual-diff', 'src', 'policy.mjs'),
    );
  });

  it('aliases policy alone, which is pure and bundled on both sides', () => {
    // Arrange & Act & Assert
    expect(ALIASED_SUBPATHS).toEqual(['./policy']);
  });

  it('refuses a differ that does not export a subpath', () => {
    // Arrange & Act
    const differ = tempDir('vd-differ-');
    fs.writeFileSync(path.join(differ, 'package.json'), JSON.stringify({ exports: {} }));

    // Assert
    expect(() => differExport(differ, './policy')).toThrow(/does not export \.\/policy/);
  });

  it.each([
    ['/a/b/console', '/a/c/child', '/a'],
    ['/a/b', '/a/b/c', '/a/b'],
    ['/x/y', '/z/w', '/'],
  ])('roots a build of %s for %s at %s', (first, second, expected) => {
    // Arrange & Act & Assert
    expect(commonRoot(first, second)).toBe(expected);
  });
});

describe('the differ a compare runs (D9)', () => {
  it('is the installed one when no repository is named', async () => {
    // Arrange & Act
    const differ = await differFor(servedRepo({}, process.cwd()));

    // Assert
    expect(differ.policy.HOST.image).toBe(HOST.image);
  });

  it('is the served repository’s own when one is named', async () => {
    // Arrange
    const child = servedChild();

    // Act
    const differ = await differFor(
      servedRepo({ VISUAL_DIFF_SERVED_ROOT: child }, process.cwd()),
    );

    // Assert
    expect(differ.policy.HOST.image).toBe(SENTINEL_IMAGE);
    expect(differ.policy.LOCALES).toEqual(['en', 'es']);
    expect(
      differ.policy.parseVariantKey('atoms__desktop__light__es__atoms-x--y'),
    ).toEqual(expect.objectContaining({ locale: 'es' }));
  });
});

describe('a served repository’s sets, compared', () => {
  // One compare, both guarantees: the pixel work is the expensive part of this
  // file, and a second run would prove nothing the first does not.
  it(
    'compares a child’s set under the child’s policy, and writes nothing in its worktree',
    async () => {
      // Arrange
      const child = servedChild();
      const dataDir = tempDir('vd-data-');
      const esKey = seedLocaleSets(dataDir);
      vi.stubEnv('VISUAL_DIFF_SERVED_ROOT', child);
      const before = digest(child);
      const lines: string[] = [];

      await compareSets(
        dataDir,
        { mode: 'compare', baseline: 'set-a', candidate: 'set-b' },
        (line) => lines.push(line),
      );

      // Act
      const summary = JSON.parse(
        fs.readFileSync(
          path.join(dataDir, 'reports', 'set-a__set-b', 'summary.json'),
          'utf8',
        ),
      ) as { variants: { key: string }[] };

      // Assert
      expect(summary.variants.map((variant) => variant.key)).toContain(esKey);
      expect(lines.join('\n')).not.toMatch(/ignored/);
      expect(digest(child)).toBe(before);
    },
    PIXEL_WORK_MS,
  );

  // The control: the same sets under the console's own policy lose the shot, which
  // is the loss the test above proves a served repository is spared.
  it('loses that shot under the parent’s policy', async () => {
    // Arrange & Act
    const dataDir = tempDir('vd-data-');
    const esKey = seedLocaleSets(dataDir);
    const lines: string[] = [];

    // Assert
    await expect(
      compareSets(
        dataDir,
        { mode: 'compare', baseline: 'set-a', candidate: 'set-b' },
        (line) => lines.push(line),
      ),
    ).rejects.toThrow(/holds no shots/);
    expect(lines.join('\n')).toContain(`${esKey}.png`);
  });
});
