import * as fs from 'node:fs';
import * as path from 'node:path';
// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.ts` include means tsc typechecks this file.
import { describe, expect, it } from 'vitest';

/**
 * Every variable next.config.mjs reads at build time changes what the build
 * produces, so turbo must hash it. Left out of `@gate/visual-diff-ui#build`'s
 * `env`, a build served for another repository and the plain one share a task
 * hash, and the cache hands whichever ran first to the next gate (#972). The
 * scan follows next.config.mjs into the local scripts it imports, because
 * `servedRoot` reads the variable off the `env` it is handed.
 */

const APP_DIR = process.cwd();
const TURBO_JSON = path.resolve(APP_DIR, '..', '..', 'turbo.json');
const ENV_READ = /\benv\.([A-Z][A-Z0-9_]*)/g;
const LOCAL_IMPORT = /^import[^'"]*['"](\.{1,2}\/[^'"]+)['"]/gm;

/** next.config.mjs and every local module it imports, transitively. */
function configModules(entry: string): string[] {
  const seen = new Set<string>();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.shift() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    const source = fs.readFileSync(file, 'utf8');
    for (const [, specifier] of source.matchAll(LOCAL_IMPORT)) {
      queue.push(path.resolve(path.dirname(file), specifier as string));
    }
  }

  return [...seen];
}

/** The variable names read as `process.env.X` or `env.X`, comments excluded. */
function envReads(file: string): string[] {
  const code = fs
    .readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

  return [...code.matchAll(ENV_READ)].map(([, name]) => name as string);
}

/** What turbo hashes for one package's build: its own `<package>#build` entry, which
 *  replaces `build` whole, or `build` when it has none. */
function buildTaskEnv(pkg: string): string[] {
  const turbo = JSON.parse(fs.readFileSync(TURBO_JSON, 'utf8')) as {
    tasks: Record<string, { env?: string[] }>;
  };

  return (turbo.tasks[`${pkg}#build`] ?? turbo.tasks.build)?.env ?? [];
}

describe('@gate/visual-diff-ui#build env', () => {
  it('follows next.config.mjs into the scripts it imports', () => {
    // Arrange
    const entry = path.join(APP_DIR, 'next.config.mjs');

    // Act
    const modules = configModules(entry).map((file) => path.relative(APP_DIR, file));

    // Assert
    expect(modules).toContain(path.join('scripts', 'served-root.mjs'));
  });

  it('hashes every variable the build reads, VISUAL_DIFF_SERVED_ROOT among them', () => {
    // Arrange
    const reads = new Set(
      configModules(path.join(APP_DIR, 'next.config.mjs')).flatMap(envReads),
    );
    const hashed = buildTaskEnv('@gate/visual-diff-ui');

    // Act
    const missing = [...reads].filter((name) => !hashed.includes(name));

    // Assert
    expect(reads).toContain('VISUAL_DIFF_SERVED_ROOT');
    expect(missing).toEqual([]);
  });
});

/**
 * The layouts of the four apps print `VERCEL_GIT_COMMIT_SHA` in their HTML. A build
 * whose task does not list it runs without it, and one build's commit could be
 * served from the cache for another's.
 */
describe('the commit every app states', () => {
  it.each(['@gate/blog', '@gate/census', '@gate/manual', '@gate/visual-diff-ui'])(
    'is hashed by the build of %s',
    (pkg) => {
      // Arrange & Act
      const hashed = buildTaskEnv(pkg);

      // Assert
      expect(hashed).toContain('VERCEL_GIT_COMMIT_SHA');
    },
  );
});
