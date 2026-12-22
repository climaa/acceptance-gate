import { describe, expect, it } from 'vitest';

import { deadCodeView, foldItems, splitWords } from '@/lib/dead-code-view.ts';
import type { DeadCode, RepositoryHealth } from '@/lib/measurement.ts';
import { sample } from './sample';

const NONE: DeadCode = {
  files: [],
  exports: [],
  types: [],
  unlistedDeps: [],
  cycles: [],
};

/** The view of a repository whose dead code is `dead`, its counts to match. */
function viewOf(dead: Partial<DeadCode>) {
  const lists = { ...NONE, ...dead };
  const health = {
    ...sample().measurement.health,
    dead: {
      files: lists.files.length,
      exports: lists.exports.length,
      types: lists.types.length,
      unlistedDeps: lists.unlistedDeps.length,
      cycles: lists.cycles.length,
    },
    deadCode: lists,
  } satisfies RepositoryHealth;
  return deadCodeView({ health });
}

const EXPORT = { path: 'lib/a.ts', name: 'run', line: 3 };

describe('deadCodeView priorities', () => {
  it.each([
    [{ usedInFile: false }, 'medium'],
    [{ usedInFile: true }, 'low'],
    [{ reExport: true }, 'low'],
    [{}, 'verify'],
  ])('reads an export with %o as %s', (facts, priority) => {
    // Act
    const { groups } = viewOf({ exports: [{ ...EXPORT, ...facts }] }).kinds.exports;

    // Assert
    expect(groups.map((g) => g.priority)).toEqual([priority]);
  });

  it('puts unlisted dependencies and cycles first, with where they are', () => {
    // Act
    const { kinds, split } = viewOf({
      unlistedDeps: [
        { name: 'pngjs', importedFrom: [{ path: 'a.mjs', line: 1 }] },
        {
          name: 'sharp',
          importedFrom: [
            { path: 'a.mjs', line: 2 },
            { path: 'b.mjs', line: 9 },
          ],
        },
        { name: 'left-pad', importedFrom: [] },
      ],
      cycles: [{ files: ['a.ts', 'b.ts'] }],
    });

    // Assert
    expect(split).toEqual({ high: 4, medium: 0, low: 0, verify: 0 });
    expect(kinds['unlisted-dependencies'].groups[0]!.items.map((i) => i.detail)).toEqual([
      'a.mjs:1',
      'a.mjs:2 and 1 more',
      'package.json',
    ]);
    expect(kinds.cycles.groups[0]!.items[0]).toMatchObject({
      name: 'a.ts',
      detail: 'a.ts → b.ts → a.ts',
    });
  });

  it('lists a file nothing names alone, ahead of the ones to verify', () => {
    // Act
    const { files } = viewOf({
      files: [{ path: 'lib/old.ts' }, { path: 'lib/named.ts', namedIn: 'README.md' }],
    }).kinds;

    // Assert
    expect(files.groups.map((g) => [g.priority, g.items.map((i) => i.name)])).toEqual([
      ['medium', ['lib/old.ts']],
      ['verify', ['lib/named.ts']],
    ]);
    expect(files.lead).toBe(
      '2 files nothing imports. Start with the 1 no other file names.',
    );
  });
});

describe('deadCodeView files in doubt', () => {
  it('rows a folder nothing imports once, by its glob, the largest first', () => {
    // Act
    const { groups } = viewOf({
      files: [
        { path: 'bin/x.mjs', namedIn: 'README.md' },
        { path: 'steps/a.ts', wholeFolder: true },
        { path: 'steps/b.ts', wholeFolder: true },
      ],
    }).kinds.files;

    // Assert
    expect(groups[0]).toMatchObject({ count: 3 });
    expect(groups[0]!.items.map((i) => [i.name, i.detail, i.count])).toEqual([
      ['steps/*.ts', '2 files · the whole folder, so a glob probably loads it', 2],
      ['bin/x.mjs', '1 file · named in README.md', 1],
    ]);
    expect(groups[0]!.prompt).toContain('- steps/*.ts (2 files)\n- bin/x.mjs');
  });

  it('says when what names a file is itself unused', () => {
    // Act
    const { groups } = viewOf({
      files: [
        { path: 'pages/a.ts', namedIn: 'steps/x.ts' },
        { path: 'pages/b.ts', namedIn: 'steps/y.ts' },
        { path: 'steps/x.ts', wholeFolder: true },
        { path: 'steps/y.ts', wholeFolder: true },
      ],
    }).kinds.files;

    // Assert
    expect(groups[0]!.items[0]!.detail).toBe(
      '2 files · named only in steps/x.ts and 1 more, unused as well',
    );
  });

  it('prompts for the paths, not the glob, of a folder only partly unused', () => {
    // Act
    const { groups } = viewOf({
      files: [
        { path: 'pages/a.ts', namedIn: 'x.md' },
        { path: 'pages/b.ts', namedIn: 'x.md' },
      ],
    }).kinds.files;

    // Assert
    expect(groups[0]!.items[0]!.prompt).toContain('verify pages/a.ts, pages/b.ts: ');
    expect(groups[0]!.items[0]!.prompt).not.toContain('*');
  });
});

describe('deadCodeView leads and rows', () => {
  it('counts the sample, by most findings, and links only the kinds that have some', () => {
    // Act
    const view = deadCodeView(sample().measurement);

    // Assert
    expect(view.lead).toBe(
      '129 findings across the repository. Start with the 2 that can break an install, a build or a run.',
    );
    expect(
      view.rows.map((r) => [r.kind, r.count, r.split, r.href !== undefined]),
    ).toEqual([
      ['exports', 76, '3 medium · 73 low', true],
      ['files', 49, '49 to verify', true],
      ['types', 2, '2 low', true],
      ['unlisted-dependencies', 2, '2 high', true],
      ['cycles', 0, '', false],
    ]);
    expect(view.kinds.exports.lead).toBe(
      '76 exports nothing imports. In 73 the code stays and only the export goes.',
    );
    expect(view.kinds.files.lead).toBe(
      '49 files nothing imports. None is safe to delete yet.',
    );
  });

  it.each([
    [[{ ...EXPORT, usedInFile: true }], '1 export nothing imports. In it the code stays'],
    [
      [
        { ...EXPORT, usedInFile: true },
        { ...EXPORT, line: 4, reExport: true },
      ],
      '2 exports nothing imports. In all of them the code stays',
    ],
    [[{ ...EXPORT, usedInFile: false }], '1 export nothing imports.'],
  ])('says how many exports keep their code', (exports, lead) => {
    // Act & Assert
    expect(viewOf({ exports }).kinds.exports.lead).toContain(lead);
  });

  it('starts with the dead code when nothing can break, and with nothing after that', () => {
    // Act
    const medium = viewOf({ exports: [{ ...EXPORT, usedInFile: false }] });
    const low = viewOf({ exports: [{ ...EXPORT, usedInFile: true }] });

    // Assert
    expect(medium.lead).toBe(
      '1 finding across the repository. Start with the 1 that nothing uses.',
    );
    expect(low.lead).toBe('1 finding across the repository.');
  });

  it('says so of a repository with nothing dead', () => {
    // Act
    const view = viewOf({});

    // Assert
    expect(view.lead).toBe('Nothing unused, and every import is declared.');
    expect(view.kinds.cycles.lead).toBe('No circular dependencies.');
    expect(view.rows.some((r) => r.href !== undefined)).toBe(false);
  });
});

describe('deadCodeView without paths or counts', () => {
  it('keeps the counts and claims no priority where the paths were not kept', () => {
    // Arrange
    const { deadCode: _paths, ...health } = sample().measurement.health;

    // Act
    const view = deadCodeView({ health });

    // Assert
    expect(view.split).toBeNull();
    expect(view.lead).toBe('129 findings across the repository.');
    expect(view.rows[0]).toEqual({
      kind: 'exports',
      title: 'Unused exports',
      count: 76,
      split: null,
    });
    expect(view.kinds.exports.lead).toBe('76 exports nothing imports.');
  });

  it('leaves out a kind no tool measured, rather than read it as zero', () => {
    // Arrange: a Python-only repository's
    const health = { ...sample().measurement.health, dead: { files: 1, exports: 2 } };

    // Act
    const view = deadCodeView({ health: { ...health, deadCode: undefined } });

    // Assert
    expect(view.rows.map((r) => r.kind)).toEqual(['exports', 'files']);
    expect(view.kinds.types).toMatchObject({
      count: null,
      lead: 'Not measured: no tool of this measurement reads it.',
    });
  });
});

describe('foldItems', () => {
  const rows = (n: number) => Array.from({ length: n }, (_, i) => i);

  it.each([
    [10, false, 10, 0],
    [11, false, 5, 6],
    [11, true, 11, 0],
  ])('of %i rows, opened %s, shows %i and hides %i', (n, open, shown, more) => {
    // Act
    const fold = foldItems(rows(n), open);

    // Assert
    expect([fold.shown.length, fold.more]).toEqual([shown, more]);
  });
});

describe('splitWords', () => {
  it('names the priorities that have findings, highest first', () => {
    // Act & Assert
    expect(splitWords({ high: 1, medium: 0, low: 4, verify: 2 })).toBe(
      '1 high · 4 low · 2 to verify',
    );
  });
});
