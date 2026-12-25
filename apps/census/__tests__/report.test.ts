import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { auditAcceptanceValues } from '@/lib/collect/acceptance.ts';
import type { DiscoveredAcceptance, Discovery } from '@/lib/discover.ts';
import {
  GAP_KINDS,
  type Gap,
  type GapKind,
  type Measurement,
} from '@/lib/measurement.ts';
import { parseVerdict, renderReport, THEMES, themeOf } from '@/lib/report.ts';
import { validateMeasurement } from '@/lib/validate.ts';

/** The committed level-1 fixture: its level, commit, time and tools frame every report here. */
const LEVEL_1 = JSON.parse(
  readFileSync(
    path.resolve(import.meta.dirname, '..', 'fixtures', 'level-1', 'measurement.json'),
    'utf8',
  ),
) as Measurement;

/**
 * census:report's renderer: an audit laid out around a written verdict. A
 * synthetic two-workspace repository, a Next app at `apps/web` with shadcn's
 * primitives under `apps/web/components/ui`, and a package at `packages/kit`.
 */
const DISCOVERY: Discovery = {
  schema: 1,
  repo: 'someone/shop',
  commit: '0123456789abcdef0123456789abcdef01234567',
  languages: ['ts'],
  language: 'ts',
  node: null,
  packageManager: { name: 'pnpm', from: 'lockfile' },
  monorepo: { tool: 'none', workspaces: 'pnpm-workspace.yaml' },
  workspaces: [
    {
      name: 'web',
      path: 'apps/web',
      language: 'ts',
      category: 'apps',
      framework: 'next',
      router: 'app',
    },
    {
      name: 'kit',
      path: 'packages/kit',
      language: 'ts',
      category: 'packages',
      framework: 'none',
      router: 'none',
    },
  ],
  tests: [],
  storybook: null,
  acceptance: { kind: 'none', specs: 0, paths: [] },
  scaffolding: [
    {
      generator: 'shadcn',
      from: 'apps/web/components.json',
      path: 'apps/web/components/ui',
    },
  ],
  missing: [
    { field: 'node', why: 'No .nvmrc, .node-version or engines.node' },
    { field: 'acceptance', why: 'No acceptance suite' },
  ],
};

const WS_PATH = { web: 'apps/web', kit: 'packages/kit' } as const;

function gap(kind: GapKind, workspace: keyof typeof WS_PATH, subject: string): Gap {
  return {
    id: `${kind}:${WS_PATH[workspace]}:${subject}`,
    dimension: 'health',
    workspace,
    kind,
    subject,
    title: `${workspace}: ${kind} at ${subject}`,
  };
}

const GAPS: Gap[] = [
  gap('dead-file', 'web', 'components/ui/button.tsx'),
  gap('dead-file', 'web', 'lib/old.ts'),
  gap('over-ceiling', 'kit', 'src/parse.ts:parse'),
  gap('unmeasured-workspace', 'kit', 'packages/kit'),
  gap('duplicate-block', 'web', 'app/page.tsx:3'),
  gap('route-state-missing', 'web', '/:loading'),
  gap('acceptance-missing', 'web', 'apps/web'),
  gap('cycle', 'kit', 'src/a.ts>src/b.ts'),
];

/** The fixture with these gaps, at `level`, or with none when it is `'none'`. */
function measurementWith(gaps: Gap[], level: number | 'none' = 1): Measurement {
  const base: Measurement = { ...LEVEL_1, gaps };
  if (level === 'none') delete base.level;
  else base.level = level;
  return base;
}

const VERDICT = `---
top:
  - over-ceiling:packages/kit:src/parse.ts:parse
  - acceptance-missing:apps/web:apps/web
  - "dead-file:apps/web:lib/old.ts"
limits:
  - It reads no test that never runs.
  - 'It does not judge whether the product is right.'
---
# Can this be built on?

Yes, after a week on its parse step.
`;

const BODY = '# Can this be built on?\n\nYes, after a week on its parse step.\n';

const render = (
  verdict = VERDICT,
  gaps = GAPS,
  level: number | 'none' = 1,
  discovery = DISCOVERY,
) => renderReport({ measurement: measurementWith(gaps, level), discovery, verdict });

/** The text between `## heading` and the next `## `. */
function sectionOf(report: string, heading: string): string {
  const start = report.indexOf(`## ${heading}\n`);
  expect(start, `## ${heading}`).toBeGreaterThan(-1);
  const end = report.indexOf('\n## ', start + 1);
  return report.slice(start, end === -1 ? undefined : end);
}

describe('themeOf', () => {
  it.each([
    ['unmeasured-workspace', 'Tests'],
    ['uncovered-file', 'Tests'],
    ['over-ceiling', 'Complexity'],
    ['dead-file', 'Dead code'],
    ['unused-dependency', 'Dependencies'],
    ['cycle', 'Dependencies'],
    ['duplicate-block', 'Duplication'],
    ['route-state-missing', 'UI states'],
    ['component-incomplete', 'UI states'],
    ['story-missing', 'UI states'],
    ['board-incomplete', 'UI states'],
    ['tile-mismatch', 'UI states'],
    ['layout-shift', 'UI states'],
    ['metadata-missing', 'Metadata'],
    ['metadata-base-missing', 'Metadata'],
    ['slow-paint', 'UI states'],
    ['scenario-not-run', 'Acceptance'],
    ['acceptance-missing', 'Acceptance'],
    ['app-unvisited', 'Acceptance'],
  ] as const)('files %s under %s', (kind, theme) => {
    // Arrange
    const one = gap(kind, 'kit', 'src/x.ts');

    // Act
    const got = themeOf(one, DISCOVERY);

    // Assert
    expect(got).toBe(theme);
  });

  it('gives every gap kind a theme', () => {
    // Arrange & Act
    const themes = GAP_KINDS.map((kind) =>
      themeOf(gap(kind, 'kit', 'src/x.ts'), DISCOVERY),
    );

    // Assert
    expect(themes.every((theme) => THEMES.includes(theme))).toBe(true);
  });

  it.each([
    [
      'a dead file under the discovered path',
      'web',
      'components/ui/button.tsx',
      'Scaffolding',
    ],
    ['one deeper under it', 'web', 'components/ui/forms/input.tsx', 'Scaffolding'],
    [
      'a sibling whose name only starts like it',
      'web',
      'components/uikit/x.tsx',
      'Dead code',
    ],
    ['a dead file elsewhere in the same workspace', 'web', 'lib/old.ts', 'Dead code'],
    [
      'the same relative path in another workspace',
      'kit',
      'components/ui/button.tsx',
      'Dead code',
    ],
  ] as const)('files %s under %s', (_what, ws, subject, theme) => {
    // Arrange
    const dead = gap('dead-file', ws, subject);

    // Act
    const got = themeOf(dead, DISCOVERY);

    // Assert
    expect(got).toBe(theme);
  });

  it('keeps a dead file in Dead code when nothing is scaffolded', () => {
    // Arrange
    const dead = gap('dead-file', 'web', 'components/ui/button.tsx');

    // Act
    const got = themeOf(dead, { ...DISCOVERY, scaffolding: [] });

    // Assert
    expect(got).toBe('Dead code');
  });

  it('reads a workspace at the root by its path alone', () => {
    // Arrange
    const discovery: Discovery = {
      ...DISCOVERY,
      workspaces: [
        {
          name: 'shop',
          path: '.',
          language: 'ts',
          category: 'apps',
          framework: 'next',
          router: 'app',
        },
      ],
      scaffolding: [
        { generator: 'shadcn', from: 'components.json', path: 'src/components/ui' },
      ],
    };
    const dead = (subject: string): Gap => ({
      ...gap('dead-file', 'web', subject),
      workspace: 'shop',
    });

    // Act
    const themes = [dead('src/components/ui/card.tsx'), dead('src/lib/x.ts')].map((g) =>
      themeOf(g, discovery),
    );

    // Assert
    expect(themes).toEqual(['Scaffolding', 'Dead code']);
  });

  it('never moves a kind other than dead-file to Scaffolding', () => {
    // Arrange
    const duplicate = gap('duplicate-block', 'web', 'components/ui/button.tsx');

    // Act
    const got = themeOf(duplicate, DISCOVERY);

    // Assert
    expect(got).toBe('Duplication');
  });
});

describe('parseVerdict', () => {
  it('reads top:, limits: and the body after the front matter', () => {
    // Arrange: VERDICT quotes one id and one limit, as YAML allows.

    // Act
    const verdict = parseVerdict(VERDICT);

    // Assert
    expect(verdict).toEqual({
      top: [
        'over-ceiling:packages/kit:src/parse.ts:parse',
        'acceptance-missing:apps/web:apps/web',
        'dead-file:apps/web:lib/old.ts',
      ],
      limits: [
        'It reads no test that never runs.',
        'It does not judge whether the product is right.',
      ],
      body: BODY,
    });
  });

  it("reads an empty top: [], items at the key's column, comments and CRLF lines", () => {
    // Arrange
    const text =
      '---\r\n# chosen later\r\ntop: []\r\n\r\nlimits:\r\n- One limit.\r\n---\r\nBody.\r\n';

    // Act
    const verdict = parseVerdict(text);

    // Assert
    expect(verdict).toEqual({ top: [], limits: ['One limit.'], body: 'Body.\r\n' });
  });

  it.each([
    ['no front matter', '# Verdict\n', /does not open with a --- front matter/],
    ['an unclosed front matter', '---\ntop: []\nlimits:\n  - x\n', /never closed/],
    ['no limits:', '---\ntop: []\n---\nBody\n', /no limits: list/],
    ['an empty limits:', '---\ntop: []\nlimits: []\n---\nBody\n', /no limits: list/],
    ['no top:', '---\nlimits:\n  - x\n---\nBody\n', /no top: list/],
    [
      'a key it does not read',
      '---\ntop: []\nlimit:\n  - x\n---\nBody\n',
      /has limit:, and a report reads only/,
    ],
    [
      'a key listed twice',
      '---\ntop: []\ntop: []\nlimits:\n  - x\n---\nB\n',
      /lists top: twice/,
    ],
    ['an item under no list', '---\n  - x\ntop: []\n---\nB\n', /line 2 is neither/],
    ['a scalar value', '---\ntop: one\nlimits:\n  - x\n---\nB\n', /line 2 is neither/],
    ['an empty body', '---\ntop: []\nlimits:\n  - x\n---\n\n', /no body/],
  ])('refuses %s', (_what, text, message) => {
    // Arrange & Act
    const parse = () => parseVerdict(text);

    // Assert
    expect(parse).toThrow(message);
  });
});

describe('renderReport', () => {
  it('lays out the verdict, Priorities, Scope, the limits and the Appendix, in that order', () => {
    // Arrange & Act
    const report = render();

    // Assert
    expect(report.startsWith(BODY)).toBe(true);
    const headings = report.split('\n').filter((line) => line.startsWith('## '));
    expect(headings).toEqual([
      '## Priorities',
      '## Scope',
      '## What this does not detect',
      '## Appendix',
    ]);
  });

  it("keeps the verdict's order among its priorities, grouped by theme", () => {
    // Arrange: top: names Complexity, Acceptance, then Dead code.

    // Act
    const priorities = sectionOf(render(), 'Priorities');

    // Assert
    expect(priorities).toBe(
      [
        '## Priorities',
        '### Complexity (1)',
        '- kit: over-ceiling at src/parse.ts:parse — in `packages/kit`, id `over-ceiling:packages/kit:src/parse.ts:parse`',
        '### Acceptance (1)',
        '- web: acceptance-missing at apps/web — in `apps/web`, id `acceptance-missing:apps/web:apps/web`',
        '### Dead code (1)',
        '- web: dead-file at lib/old.ts — in `apps/web`, id `dead-file:apps/web:lib/old.ts`\n',
      ].join('\n\n'),
    );
  });

  it('heads each priority theme in the order top: first reaches it', () => {
    // Arrange
    const top = [
      'duplicate-block:apps/web:app/page.tsx:3',
      'cycle:packages/kit:src/a.ts>src/b.ts',
      'route-state-missing:apps/web:/:loading',
    ];
    const text = `---\ntop:\n${top.map((id) => `  - ${id}`).join('\n')}\nlimits:\n  - x\n---\nB\n`;

    // Act
    const priorities = sectionOf(render(text), 'Priorities');

    // Assert
    expect(priorities.match(/^### .*$/gm)).toEqual([
      '### Duplication (1)',
      '### Dependencies (1)',
      '### UI states (1)',
    ]);
  });

  it('names an id top: lists that the measurement has no gap for', () => {
    // Arrange
    const verdict = VERDICT.replace('lib/old.ts"', 'lib/gone.ts"');

    // Act
    const run = () => render(verdict);

    // Assert
    expect(run).toThrow(
      'top: names dead-file:apps/web:lib/gone.ts, which the measurement has no gap for',
    );
  });

  it('refuses an id top: lists twice', () => {
    // Arrange
    const verdict = VERDICT.replace(
      '  - acceptance-missing:apps/web:apps/web\n',
      '  - over-ceiling:packages/kit:src/parse.ts:parse\n',
    );

    // Act
    const run = () => render(verdict);

    // Assert
    expect(run).toThrow(
      'top: lists over-ceiling:packages/kit:src/parse.ts:parse more than once',
    );
  });

  it('refuses a verdict with no limits:', () => {
    // Arrange
    const verdict = VERDICT.replace(/limits:\n(?: {2}- .*\n)+/, '');

    // Act
    const run = () => render(verdict);

    // Assert
    expect(run).toThrow(/no limits: list/);
  });

  it('lists every other gap in the appendix, by theme and then path, and no priority', () => {
    // Arrange & Act
    const appendix = sectionOf(render(), 'Appendix');

    // Assert
    expect(appendix.match(/^### .*$/gm)).toEqual([
      '### Tests (1)',
      '### Dependencies (1)',
      '### Duplication (1)',
      '### UI states (1)',
      '### Scaffolding (1)',
    ]);
    const ids = [...appendix.matchAll(/id `([^`]+)`/g)].map((m) => m[1]);
    expect(ids).toEqual([
      'unmeasured-workspace:packages/kit:packages/kit',
      'cycle:packages/kit:src/a.ts>src/b.ts',
      'duplicate-block:apps/web:app/page.tsx:3',
      'route-state-missing:apps/web:/:loading',
      'dead-file:apps/web:components/ui/button.tsx',
    ]);
  });

  it('orders an appendix theme by workspace path, then subject', () => {
    // Arrange
    const gaps = [
      gap('dead-file', 'web', 'z.ts'),
      gap('dead-file', 'kit', 'b.ts'),
      gap('dead-file', 'web', 'a.ts'),
      gap('dead-file', 'kit', 'a.ts'),
    ];
    const verdict = '---\ntop: []\nlimits:\n  - x\n---\nB\n';

    // Act
    const appendix = sectionOf(render(verdict, gaps), 'Appendix');

    // Assert
    expect([...appendix.matchAll(/id `([^`]+)`/g)].map((m) => m[1])).toEqual([
      'dead-file:apps/web:a.ts',
      'dead-file:apps/web:z.ts',
      'dead-file:packages/kit:a.ts',
      'dead-file:packages/kit:b.ts',
    ]);
  });

  it('says so when the verdict names no priority, or every gap is one', () => {
    // Arrange
    const none = '---\ntop: []\nlimits:\n  - x\n---\nB\n';
    const all = `---\ntop:\n${GAPS.map((g) => `  - ${g.id}`).join('\n')}\nlimits:\n  - x\n---\nB\n`;

    // Act
    const [empty, full] = [render(none), render(all)];

    // Assert
    expect(sectionOf(empty, 'Priorities')).toBe(
      '## Priorities\n\nThe verdict names no priority.\n',
    );
    expect(sectionOf(full, 'Appendix')).toBe('## Appendix\n\nEvery gap is a priority.\n');
  });

  it('copies the limits verbatim, one item each', () => {
    // Arrange & Act
    const limits = sectionOf(render(), 'What this does not detect');

    // Assert
    expect(limits).toBe(
      '## What this does not detect\n\n- It reads no test that never runs.\n- It does not judge whether the product is right.\n',
    );
  });

  it('states the level, commit, time, tools, what discovery missed and what each level not run would add', () => {
    // Arrange & Act
    const scope = sectionOf(render(), 'Scope');

    // Assert
    expect(scope).toBe(
      [
        '## Scope',
        '',
        '- Repository: `someone/landing`',
        '- Level: 1 (static: nothing of the repository was run)',
        '- Commit: `0123456789abcdef0123456789abcdef01234567`',
        '- Measured at: 2026-12-04T09:00:00.000Z',
        '- Tools: fallow 3.36.0, node 22.23.4',
        '- What discovery could not settle:',
        '  - node: No .nvmrc, .node-version or engines.node',
        '  - acceptance: No acceptance suite',
        '- Not run:',
        '  - Level 2 would add the test suites and their coverage',
        '  - Level 3 would add Visual: the Storybook build, its stories, tiles and baselines',
        '  - Level 4 would add Acceptance: the acceptance suite, run',
        '',
      ].join('\n'),
    );
  });

  it.each([
    [1, [2, 3, 4]],
    [2, [3, 4]],
    [3, [4]],
    [4, []],
  ])('at level %i, names what each of the levels %j would add', (level, notRun) => {
    // Arrange & Act
    const scope = sectionOf(render(VERDICT, GAPS, level), 'Scope');

    // Assert
    const named = [...scope.matchAll(/^ {2}- Level (\d) would add /gm)].map((m) =>
      Number(m[1]),
    );
    expect(named).toEqual(notRun);
  });

  it('states a Playwright suite’s spec files for the repository, in the words the console shows each app', () => {
    // Arrange
    const suite: DiscoveredAcceptance = {
      kind: 'playwright',
      specs: 6,
      paths: ['frontend/tests'],
    };
    const discovery = { ...DISCOVERY, acceptance: suite, missing: [] };
    const shown = auditAcceptanceValues(suite, 6, { apps: { web: 'apps/web' } })[
      'apps/web'
    ] as { state: string; reason: string };

    // Act
    const scope = sectionOf(render(VERDICT, GAPS, 1, discovery), 'Scope');

    // Assert
    expect(shown).toMatchObject({ state: 'unmeasured' });
    expect(scope).toContain(`- Acceptance: ${shown.reason}\n`);
    expect(scope).toContain(
      '- Acceptance: 6 Playwright spec files, counted for the repository',
    );
    expect(scope).not.toMatch(/scenarios? for /);
  });

  it('adds no Acceptance line for a Gherkin suite, whose scenarios each app is credited with', () => {
    // Arrange
    const discovery = {
      ...DISCOVERY,
      acceptance: { kind: 'gherkin' as const, specs: 2, paths: ['features'] },
    };

    // Act
    const scope = sectionOf(render(VERDICT, GAPS, 1, discovery), 'Scope');

    // Assert
    expect(scope).not.toContain('- Acceptance:');
  });

  it('states how many lines of generated code the audit set aside, in how many files', () => {
    // Arrange
    const measurement = measurementWith(GAPS);
    measurement.audit = {
      ...measurement.audit!,
      generated: { files: 12, lines: 3184 },
    };

    // Act
    const report = renderReport({ measurement, discovery: DISCOVERY, verdict: VERDICT });

    // Assert
    expect(sectionOf(report, 'Scope')).toContain(
      '- Generated code set aside: 3,184 lines in 12 files a tool writes, named so or headed so; they file no gap and name no refactoring target, though fallow still weighs them in its own figures\n',
    );
  });

  it('says no generated code was found when the audit set none aside', () => {
    // Arrange
    const measurement = measurementWith(GAPS);
    measurement.audit = { ...measurement.audit!, generated: { files: 0, lines: 0 } };

    // Act
    const report = renderReport({ measurement, discovery: DISCOVERY, verdict: VERDICT });

    // Assert
    expect(sectionOf(report, 'Scope')).toContain(
      '- Generated code set aside: none found\n',
    );
  });

  it('reads a measurement with no level as level 4, every level run', () => {
    // Arrange
    const discovery = { ...DISCOVERY, missing: [] };

    // Act
    const scope = sectionOf(render(VERDICT, GAPS, 'none', discovery), 'Scope');

    // Assert
    expect(scope).toContain('- Level: 4 (through acceptance)');
    expect(scope).toContain('- What discovery could not settle: nothing');
    expect(scope).toContain('- Not run: every level ran');
  });

  it('presents no count as a score: no grade, no percentage, no total', () => {
    // Arrange: the fixture's Health is 74.2, grade C, with 4 CRAP offenders.
    const measurement = measurementWith(GAPS);

    // Act
    const report = renderReport({ measurement, discovery: DISCOVERY, verdict: VERDICT });

    // Assert
    const generated = report.slice(BODY.length);
    expect(generated).not.toMatch(/score|grade|total/i);
    expect(generated).not.toMatch(/%|\d+\s*\/\s*\d+/);
    expect(generated).not.toContain(String(measurement.health.score));
    expect(generated).not.toMatch(/\b\d+ gaps?\b/i);
    const counts = [...generated.matchAll(/\((\d+)\)/g)].map((m) => m.index);
    const headed = [...generated.matchAll(/^### [A-Za-z ]+ \((\d+)\)$/gm)].map(
      (m) => m.index + m[0].lastIndexOf('('),
    );
    expect(counts).toEqual(headed);
  });

  it('renders on a measurement the validator accepts', () => {
    // Arrange
    const measurement = LEVEL_1;
    const verdict = `---\ntop:\n  - ${measurement.gaps[0]!.id}\nlimits:\n  - x\n---\nB\n`;

    // Act
    const report = renderReport({
      measurement,
      discovery: {
        ...DISCOVERY,
        workspaces: [{ ...DISCOVERY.workspaces[0]!, name: 'landing', path: '.' }],
      },
      verdict,
    });

    // Assert
    expect(validateMeasurement(measurement)).toEqual([]);
    expect(report).toContain(`id \`${measurement.gaps[0]!.id}\``);
  });
});
