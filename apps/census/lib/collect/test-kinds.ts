/**
 * Whether a vitest file holds unit tests or integration tests, read from its
 * source and never by running it, so the same rule serves a repository this
 * one does not own.
 *
 * The rule is what the file touches. An integration test reaches past the code
 * under test into something real: it renders a component into a document,
 * starts a process, writes to a disk it made, opens a server or a database, or
 * drives a browser. A file that does none of these holds unit tests. Reading a
 * committed fixture is not reaching past the code, so a bare `readFileSync`
 * does not count.
 *
 * It is a rule about files, because that is what an import belongs to: every
 * test in an integration file counts as integration.
 */

/** What a file can touch that makes its tests integration tests. */
export type Reach = 'render' | 'process' | 'disk' | 'network' | 'database' | 'browser';

export type TestKind = 'unit' | 'integration';

/** A module whose import alone says what the file reaches. */
const IMPORTS: readonly (readonly [Reach, RegExp])[] = [
  ['render', /^@testing-library\//],
  ['render', /^react-dom\/(server|client|test-utils)$/],
  ['render', /^react-test-renderer$/],
  ['process', /^(node:)?child_process$/],
  ['process', /^execa$/],
  ['network', /^(node:)?(http|https|net)$/],
  ['network', /^msw(\/|$)/],
  ['network', /^supertest$/],
  ['database', /^@electric-sql\/pglite/],
  ['database', /^(pg|postgres|better-sqlite3|mongodb|ioredis)$/],
  ['database', /^@prisma\/client$/],
  ['browser', /^@?playwright(\/|$)/],
  ['browser', /^puppeteer(-core)?$/],
];

/** A call that makes or fills a place on disk. Reading one is not here. */
const DISK =
  /\b(mkdtemp(Sync)?|writeFile(Sync)?|mkdir(Sync)?|appendFile(Sync)?|symlink(Sync)?)\s*\(/;

/** Every module the source imports, statically or with `import()` or `require()`. */
export function importsOf(source: string): string[] {
  const found = [
    ...source.matchAll(/\bfrom\s*['"]([^'"]+)['"]/g),
    ...source.matchAll(/\bimport\s*['"]([^'"]+)['"]/g),
    ...source.matchAll(/\b(?:import|require)\s*\(\s*['"]([^'"]+)['"]\s*\)/g),
  ];
  return [...new Set(found.map(([, specifier]) => specifier as string))];
}

/** What the file reaches, each once, in the order of {@link Reach}. */
export function reachOf(source: string): Reach[] {
  const reached = new Set<Reach>();
  for (const specifier of importsOf(source)) {
    for (const [reach, pattern] of IMPORTS)
      if (pattern.test(specifier)) reached.add(reach);
  }
  if (DISK.test(source)) reached.add('disk');
  const order: Reach[] = ['render', 'process', 'disk', 'network', 'database', 'browser'];
  return order.filter((reach) => reached.has(reach));
}

export const testKindOf = (source: string): TestKind =>
  reachOf(source).length === 0 ? 'unit' : 'integration';

/** One test file of a suite run: how many tests it held, and its source. */
export interface TestFile {
  tests: number;
  source: string;
}

/** A suite's tests by kind. The two add up to the tests the files held. */
export interface VitestKinds {
  unit: number;
  integration: number;
}

export function testKinds(files: readonly TestFile[]): VitestKinds {
  const kinds: VitestKinds = { unit: 0, integration: 0 };
  for (const file of files) kinds[testKindOf(file.source)] += file.tests;
  return kinds;
}

/** Several suites' kinds as one. */
export const sumKinds = (all: readonly VitestKinds[]): VitestKinds =>
  all.reduce(
    (sum, kinds) => ({
      unit: sum.unit + kinds.unit,
      integration: sum.integration + kinds.integration,
    }),
    { unit: 0, integration: 0 },
  );
