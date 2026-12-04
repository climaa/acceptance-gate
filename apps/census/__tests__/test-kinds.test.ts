import { describe, expect, it } from 'vitest';

import {
  importsOf,
  reachOf,
  sumKinds,
  testKindOf,
  testKinds,
} from '@/lib/collect/test-kinds.ts';

const file = (...lines: string[]) => lines.join('\n');

describe('importsOf', () => {
  it('reads static, side-effect, dynamic and required modules, each once', () => {
    // Arrange
    const source = file(
      "import { describe } from 'vitest';",
      "import type { A } from './a';",
      "import './setup';",
      "const b = await import('node:child_process');",
      "const c = require('pg');",
      "export { d } from './a';",
    );

    // Act
    const imports = importsOf(source);

    // Assert
    expect(imports).toEqual(['vitest', './a', './setup', 'node:child_process', 'pg']);
  });
});

describe('reachOf', () => {
  it.each([
    ["import { render } from '@testing-library/react';", ['render']],
    ["import { renderToStaticMarkup } from 'react-dom/server';", ['render']],
    ["import { spawnSync } from 'node:child_process';", ['process']],
    ["import { createServer } from 'node:http';", ['network']],
    ["import { setupServer } from 'msw/node';", ['network']],
    ["import { PGlite } from '@electric-sql/pglite';", ['database']],
    ["import { chromium } from '@playwright/test';", ['browser']],
    ["const dir = mkdtempSync(join(tmpdir(), 'x-'));", ['disk']],
    ["writeFileSync(path, 'x');", ['disk']],
  ])('reads %s as %j', (line, reach) => {
    expect(reachOf(line)).toEqual(reach);
  });

  it('names everything a file reaches, in one fixed order', () => {
    // Arrange
    const source = file(
      "import { execFileSync } from 'node:child_process';",
      "import { render } from '@testing-library/react';",
      'mkdtempSync(prefix);',
    );

    // Act
    const reach = reachOf(source);

    // Assert
    expect(reach).toEqual(['render', 'process', 'disk']);
  });

  it.each([
    "import { readFileSync } from 'node:fs';\nreadFileSync(fixture, 'utf8');",
    "import { join } from 'node:path';",
    "import { expect } from 'vitest';",
    "import { thing } from './thing';",
    "import React from 'react';",
  ])('finds nothing reached by %j', (source) => {
    expect(reachOf(source)).toEqual([]);
  });
});

describe('testKindOf', () => {
  it('calls a file that reaches nothing a unit test', () => {
    expect(testKindOf("import { add } from './add';")).toBe('unit');
  });

  it('calls a file that reaches anything an integration test', () => {
    expect(testKindOf("import { render } from '@testing-library/react';")).toBe(
      'integration',
    );
  });

  it('does not take a fixture read for a write', () => {
    expect(testKindOf("readFileSync('fixtures/a.json', 'utf8');")).toBe('unit');
  });
});

describe('testKinds', () => {
  it('counts every test of a file under the file’s kind', () => {
    // Arrange
    const files = [
      { tests: 4, source: "import { add } from './add';" },
      { tests: 7, source: "import { render } from '@testing-library/react';" },
      { tests: 2, source: "import { spawn } from 'node:child_process';" },
    ];

    // Act
    const kinds = testKinds(files);

    // Assert
    expect(kinds).toEqual({ unit: 4, integration: 9 });
  });

  it('is nothing of either for no files', () => {
    expect(testKinds([])).toEqual({ unit: 0, integration: 0 });
  });
});

describe('sumKinds', () => {
  it('adds several suites into one', () => {
    expect(
      sumKinds([
        { unit: 1, integration: 2 },
        { unit: 10, integration: 20 },
      ]),
    ).toEqual({ unit: 11, integration: 22 });
  });
});
