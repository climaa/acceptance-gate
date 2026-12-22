import { describe, expect, it } from 'vitest';

import { deadCode, type DeadReport, usesOwn } from '@/lib/collect/dead-code.ts';
import { NO_PYTHON, type PythonReports } from '@/lib/collect/python-health.ts';

const REPORT: DeadReport = {
  unused_files: [],
  unused_exports: [],
  unused_types: [],
  unlisted_dependencies: [],
  circular_dependencies: [],
};

/** A checkout of these files. */
const checkout = (files: Record<string, string>) => ({
  tracked: Object.keys(files),
  read: (path: string) => files[path],
});

describe('usesOwn', () => {
  it.each([
    ['a use past its declaration', 'export const cap = 1;\nrun(cap);', true],
    ['its declaration alone', 'export const cap = 1;', false],
    ['a mention in a comment', '// cap is a cap\nexport const cap = 1;', false],
    ['an export list', 'const cap = 1;\nexport { cap };', false],
    ['a longer name', 'export const cap = 1;\nrun(capital, $cap);', false],
  ])('reads %s', (_, text, expected) => {
    // Act
    const used = usesOwn(text, 'cap');

    // Assert
    expect(used).toBe(expected);
  });
});

describe('deadCode: exports', () => {
  const exported = (over: Partial<DeadReport['unused_exports'][number]>) => ({
    ...REPORT,
    unused_exports: [{ path: 'a.ts', export_name: 'cap', line: 3, ...over }],
  });

  it('tells a surplus export from dead code by its own file', () => {
    // Arrange
    const sources = checkout({ 'a.ts': 'export const cap = 1;\nrun(cap);' });

    // Act
    const dead = deadCode(exported({}), undefined, sources);

    // Assert
    expect(dead.exports).toEqual([
      { path: 'a.ts', name: 'cap', line: 3, usedInFile: true },
    ]);
  });

  it('marks a re-export, which declares nothing', () => {
    // Act
    const dead = deadCode(exported({ is_re_export: true }), undefined, checkout({}));

    // Assert
    expect(dead.exports[0]).toEqual({
      path: 'a.ts',
      name: 'cap',
      line: 3,
      reExport: true,
    });
  });

  it.each([
    ['a default export', { export_name: 'default' }, { 'a.ts': 'export default 1;' }],
    ['a file it cannot read', {}, {}],
  ])('claims nothing about %s', (_, over, files) => {
    // Act
    const dead = deadCode(exported(over), undefined, checkout(files));

    // Assert
    expect(dead.exports[0]).not.toHaveProperty('usedInFile');
  });
});

describe('deadCode: files', () => {
  const unused = (...paths: string[]) => ({
    ...REPORT,
    unused_files: paths.map((path) => ({ path })),
  });

  it('says when every file of its kind in the folder is unused', () => {
    // Arrange
    const sources = checkout({ 'posts/a.mdx': '', 'posts/b.mdx': '', 'posts/x.ts': '' });

    // Act
    const dead = deadCode(unused('posts/a.mdx', 'posts/b.mdx'), undefined, sources);

    // Assert
    expect(dead.files).toEqual([
      { path: 'posts/a.mdx', wholeFolder: true },
      { path: 'posts/b.mdx', wholeFolder: true },
    ]);
  });

  it('does not call a lone file a whole folder', () => {
    // Act
    const dead = deadCode(unused('old/a.ts'), undefined, checkout({ 'old/a.ts': '' }));

    // Assert
    expect(dead.files).toEqual([{ path: 'old/a.ts' }]);
  });

  it('names the file that imports it over one that only spells its name', () => {
    // Arrange
    const sources = checkout({
      'README.md': 'see home.ts',
      'pages/home.ts': '',
      'pages/other.ts': '',
      'steps/a.ts': "import { Home } from '../pages/home';",
    });

    // Act
    const dead = deadCode(unused('pages/home.ts'), undefined, sources);

    // Assert
    expect(dead.files).toEqual([{ path: 'pages/home.ts', namedIn: 'steps/a.ts' }]);
  });

  it("does not take census's own measurement for a namer", () => {
    // Arrange
    const sources = checkout({
      'apps/census/measurement.json': '"old/a.ts"',
      'old/a.ts': '',
    });

    // Act
    const dead = deadCode(unused('old/a.ts'), undefined, sources);

    // Assert
    expect(dead.files).toEqual([{ path: 'old/a.ts' }]);
  });

  it('spells an index by its folder, so any other index is no namer', () => {
    // Arrange
    const sources = checkout({ 'README.md': 'src/index.ts', 'old/index.ts': '' });

    // Act
    const dead = deadCode(unused('old/index.ts'), undefined, sources);

    // Assert
    expect(dead.files).toEqual([{ path: 'old/index.ts' }]);
  });
});

describe('deadCode: the rest', () => {
  it('lists where each unlisted dependency is imported, and each cycle', () => {
    // Arrange
    const report = {
      ...REPORT,
      unlisted_dependencies: [
        { package_name: 'pngjs', imported_from: [{ path: 'a.mjs', line: 57 }] },
      ],
      circular_dependencies: [{ files: ['a.ts', 'b.ts'] }],
    };

    // Act
    const dead = deadCode(report, undefined, checkout({}));

    // Assert
    expect(dead.unlistedDeps).toEqual([
      { name: 'pngjs', importedFrom: [{ path: 'a.mjs', line: 57 }] },
    ]);
    expect(dead.cycles).toEqual([{ files: ['a.ts', 'b.ts'] }]);
  });

  it("lists a Python-only repository's modules and definitions", () => {
    // Arrange
    const python: PythonReports = {
      ...NO_PYTHON,
      definitions: new Map([['app/old.py', ['run']]]),
      unused: [
        { path: 'app/old.py', line: 4, kind: 'function', name: 'run', confidence: 60 },
      ],
    };

    // Act
    const dead = deadCode(undefined, python, checkout({ 'app/old.py': '' }));

    // Assert
    expect(dead.files).toEqual([{ path: 'app/old.py' }]);
    expect(dead.exports).toEqual([
      { path: 'app/old.py', name: 'run', line: 4, usedInFile: false },
    ]);
  });
});
