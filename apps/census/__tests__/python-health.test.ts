import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  moduleAssignments,
  NO_PYTHON,
  PYTHON_EXCLUDED,
  pythonFileFacts,
  pythonFiles,
  pythonHealthReports,
  pythonRepositoryHealth,
  pythonWorkspaceHealth,
  readPythonReports,
  vultureFindings,
  withPythonFindings,
  withPythonHealth,
  type PythonReports,
} from '@/lib/collect/python-health.ts';
import { deriveGaps } from '@/lib/gaps.ts';
import type { RepositoryHealth, Workspace } from '@/lib/measurement.ts';

/**
 * The Python Health collector, read from what radon 6.0.1, complexipy 9.0.0 and
 * vulture 2.16 printed over a two-workspace repository at /tmp/census-python
 * (`__tests__/fixtures/python/`): a FastAPI `backend` and a `lib` package. The
 * tools were run from a scratch directory over the absolute paths of its tracked
 * `.py` files, as census:measure runs them.
 */
const FIXTURES = path.resolve(import.meta.dirname, 'fixtures', 'python');
const ROOT = '/tmp/census-python';
const fixture = (name: string) => readFileSync(path.join(FIXTURES, name), 'utf8');

/** The module-level lines of the fixture's sources that hold an assignment. */
const SOURCES = new Map([
  [
    'backend/app/routes.py',
    'from fastapi import FastAPI\n\napp = FastAPI()\nLIMIT = 10\n',
  ],
  ['backend/app/dead.py', 'import json\n\n\ndef nobody():\n    return 1\n'],
]);

const reports = (): PythonReports =>
  readPythonReports(
    {
      mi: fixture('radon-mi.json'),
      cc: fixture('radon-cc.json'),
      complexity: fixture('complexipy.json'),
      vulture: fixture('vulture.txt'),
    },
    ROOT,
    SOURCES,
  );

const BACKEND = { name: 'backend', path: 'backend' };
const LIB = { name: 'pkg', path: 'lib' };

describe('pythonFiles', () => {
  it('keeps the tracked .py files under a Python workspace, less the excluded directories', () => {
    // Arrange: one of each excluded directory, at the root and deep down.
    const tracked = [
      'backend/app/main.py',
      'backend/app/main.ts',
      'backend/.venv/lib/site.py',
      'backend/venv/x.py',
      'backend/build/gen.py',
      'backend/dist/gen.py',
      'backend/node_modules/x/y.py',
      'backend/app/migrations/0001_initial.py',
      'migrations/env.py',
      'frontend/scripts/tool.py',
      'lib/pkg/core.py',
    ];

    const files = pythonFiles(tracked, ['backend', 'lib']);

    expect(files).toEqual(['backend/app/main.py', 'lib/pkg/core.py']);
  });

  it('reads the whole repository for a workspace at the root', () => {
    const files = pythonFiles(['a.py', 'pkg/b.py', 'build/c.py'], ['.']);

    expect(files).toEqual(['a.py', 'pkg/b.py']);
  });

  it('names the six directories the issue excludes', () => {
    expect(PYTHON_EXCLUDED).toEqual([
      '.venv',
      'venv',
      'build',
      'dist',
      'node_modules',
      'migrations',
    ]);
  });
});

describe('vultureFindings', () => {
  it('reads every unused name vulture printed, by kind and confidence, and skips what is not a name', () => {
    const findings = vultureFindings(fixture('vulture.txt'), ROOT);

    expect(findings).toHaveLength(10);
    expect(findings[0]).toEqual({
      path: 'backend/app/dead.py',
      line: 1,
      kind: 'import',
      name: 'json',
      confidence: 90,
    });
    expect(findings).toContainEqual({
      path: 'backend/app/routes.py',
      line: 13,
      kind: 'method',
      name: 'busy',
      confidence: 60,
    });
    expect(
      findings.some((f) => f.path === 'backend/app/routes.py' && f.line === 27),
    ).toBe(false);
  });

  it('reads nothing from an empty run', () => {
    expect(vultureFindings('', ROOT)).toEqual([]);
  });
});

describe('moduleAssignments', () => {
  it('names the module-level targets of a plain or annotated assignment, never an augmented, indented or unpacked one, nor a comparison', () => {
    const source = [
      'app = FastAPI()',
      'LIMIT: int = 10',
      'TOTAL += 1',
      'if DEBUG == True:',
      '    inner = 1',
      'a, b = 1, 2',
      'def f(x=1):',
      '    pass',
    ].join('\n');

    const names = moduleAssignments(source);

    expect(names).toEqual(['app', 'LIMIT']);
  });
});

describe('readPythonReports', () => {
  it('names every file as the repository does, skipping one radon could not parse', () => {
    const read = reports();

    expect([...read.maintainability.keys()]).toEqual([
      'backend/app/dead.py',
      'backend/app/main.py',
      'backend/app/routes.py',
      'lib/pkg/__init__.py',
      'lib/pkg/core.py',
    ]);
    expect(read.maintainability.get('backend/app/main.py')).toBe(52);
  });

  it('lists each file’s top-level functions and classes, never a method', () => {
    const read = reports();

    expect(read.definitions.get('backend/app/main.py')).toEqual([
      'unused_helper',
      'Server',
      'used',
    ]);
  });

  it('reads complexipy’s functions with a method named as Python qualifies it', () => {
    const read = reports();

    expect(read.functions).toContainEqual({
      path: 'backend/app/routes.py',
      name: 'Store.busy',
      line: 13,
      cognitive: 25,
    });
  });
});

describe('pythonWorkspaceHealth', () => {
  it('counts the functions over 20, the wholly unused modules and the unused functions and classes under the workspace', () => {
    const health = pythonWorkspaceHealth(reports(), BACKEND);

    expect(health).toEqual({
      dimension: 'health',
      state: 'measured',
      overCeiling: 2,
      deadFiles: 1,
      deadExports: 5,
      refactorTargets: 0,
      penalties: [],
    });
  });

  it('gives no score or grade: fallow’s 0–100 has no Python equivalent', () => {
    const health = pythonWorkspaceHealth(reports(), LIB);

    expect(health).not.toHaveProperty('score');
    expect(health).not.toHaveProperty('grade');
    expect(health).toMatchObject({ overCeiling: 0, deadFiles: 1, deadExports: 2 });
  });

  it('keeps a module alive while one of its module-level names is used', () => {
    // Arrange: routes.py's handler and class are unused, its `app` is not.
    const read = reports();

    const dead = pythonHealthReports(read).dead.unused_files.map((f) => f.path);

    expect(dead).toEqual(['backend/app/dead.py', 'lib/pkg/core.py']);
  });

  it('is not applicable to a workspace with no Python file the tools read', () => {
    const health = pythonWorkspaceHealth(reports(), { name: 'web', path: 'web' });

    expect(health).toEqual({
      dimension: 'health',
      state: 'not-applicable',
      reason: 'No Python source to read',
    });
  });
});

describe('pythonFileFacts', () => {
  it('gives each file its maintainability, workspace-relative, and no CRAP', () => {
    const facts = pythonFileFacts(reports(), 'backend');

    expect([...facts.scores]).toEqual([
      ['app/dead.py', { maintainability: 100 }],
      ['app/main.py', { maintainability: 52 }],
      ['app/routes.py', { maintainability: 57.8 }],
    ]);
    expect(facts.untested.size).toBe(0);
  });
});

describe('pythonRepositoryHealth', () => {
  it('counts dead files and exports against every file and top-level definition read, with no score', () => {
    const health = pythonRepositoryHealth(reports());

    expect(health).toEqual({
      penalties: [],
      dead: { files: 2, exports: 7, totalFiles: 5, totalExports: 9 },
      hotspots: [],
      refactorTargets: [],
    });
  });
});

describe('withPythonHealth', () => {
  it('keeps fallow’s score and adds the Python dead code to its counts', () => {
    // Arrange: fallow's repository Health for the JS and TS beside it.
    const fallow = {
      score: 81.4,
      grade: 'B',
      penalties: [],
      dead: {
        files: 1,
        exports: 2,
        types: 0,
        unlistedDeps: 0,
        cycles: 0,
        totalFiles: 40,
      },
      hotspots: [],
      refactorTargets: [],
    } satisfies RepositoryHealth;

    const health = withPythonHealth(fallow, reports());

    expect(health).toEqual({
      ...fallow,
      dead: {
        files: 3,
        exports: 9,
        types: 0,
        unlistedDeps: 0,
        cycles: 0,
        totalFiles: 45,
      },
    });
  });

  it('is the Python block alone with no fallow, and fallow’s alone with no Python reports', () => {
    const python = pythonRepositoryHealth(reports());

    expect(withPythonHealth(undefined, reports())).toEqual(python);
    expect(withPythonHealth(python, undefined)).toBe(python);
  });
});

describe('the Python findings as gaps', () => {
  const workspace = (ws: { name: string; path: string }): Workspace => ({
    ...ws,
    category: 'packages',
    dimensions: {
      code: { dimension: 'code', state: 'unmeasured', reason: 'Level 1 runs no tests' },
      visual: { dimension: 'visual', state: 'not-applicable', reason: 'No components' },
      acceptance: {
        dimension: 'acceptance',
        state: 'not-applicable',
        reason: 'Not a deployed app',
      },
      health: pythonWorkspaceHealth(reports(), ws),
    },
  });

  it('files over-ceiling as file:function and dead-file by module, under the workspace holding each', () => {
    const health = pythonHealthReports(reports());

    const gaps = deriveGaps([workspace(BACKEND), workspace(LIB)], {}, undefined, {
      level: 1,
      reports: health,
      suite: true,
    }).filter((gap) => gap.dimension === 'health');

    expect(gaps.map((gap) => [gap.id, gap.title])).toEqual([
      [
        'over-ceiling:backend:app/main.py:unused_helper',
        'backend: app/main.py unused_helper is over the complexity ceiling (55)',
      ],
      [
        'over-ceiling:backend:app/routes.py:Store.busy',
        'backend: app/routes.py Store.busy is over the complexity ceiling (25)',
      ],
      ['dead-file:backend:app/dead.py', 'backend: app/dead.py is never imported'],
      ['dead-file:lib:pkg/core.py', 'pkg: pkg/core.py is never imported'],
    ]);
  });

  it('joins fallow’s findings in a mixed repository, fallow’s first', () => {
    // Arrange: one finding of fallow's in each list the gaps read.
    const fallow = {
      complexity: { findings: [{ path: 'web/a.ts', name: 'f', line: 1, cognitive: 30 }] },
      dead: {
        unused_files: [{ path: 'web/old.ts' }],
        unused_dependencies: [{ package_name: 'lodash', path: 'web/package.json' }],
        unused_dev_dependencies: [],
        unused_optional_dependencies: [],
        circular_dependencies: [],
      },
      dupesMild: { clone_groups: [] },
    };

    const joined = withPythonFindings(fallow, reports());

    expect(joined.complexity.findings.map((f) => f.path)).toEqual([
      'web/a.ts',
      'backend/app/main.py',
      'backend/app/routes.py',
    ]);
    expect(joined.dead.unused_files.map((f) => f.path)).toEqual([
      'web/old.ts',
      'backend/app/dead.py',
      'lib/pkg/core.py',
    ]);
    expect(joined.dead.unused_dependencies).toEqual(fallow.dead.unused_dependencies);
  });

  it('stands alone with no fallow', () => {
    const joined = withPythonFindings(undefined, reports());

    expect(joined).toEqual(pythonHealthReports(reports()));
  });

  it('is fallow’s alone when the Python tools did not run, and empty with neither', () => {
    const fallow = pythonHealthReports(reports());

    expect(withPythonFindings(fallow, undefined)).toBe(fallow);
    expect(withPythonFindings(undefined, undefined)).toEqual(
      pythonHealthReports(NO_PYTHON),
    );
  });
});
