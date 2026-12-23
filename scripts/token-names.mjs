// Token-name gate for the apps' own sheets. Fails when a sheet under `apps/`
// reads a custom property that nothing declares.
//
// WHY THIS EXISTS. CSS has no compiler: `var(--color-acent)` is a valid value
// that resolves to nothing, so a misspelt or renamed token leaves a rule with no
// colour and every suite green. `tokens.test.ts` in packages/ui-extend holds the
// two design system packages to this rule; the apps' sheets had no such check.
//
// WHAT IT READS. Every tracked `.css` under `apps/`, with its comments removed,
// and the tracked `.ts`/`.tsx` outside tests of each app and of both packages.
//
// WHAT COUNTS AS DECLARED, for a sheet of app A:
//   - a custom property declared in the token sheet (`TOKEN_SHEET`), or in any
//     sheet of packages/ui or packages/ui-extend;
//   - one a component of either package sets from code, as a quoted `style` key
//     (`'--x': …`) or through `setProperty('--x', …)` — an app's sheet may style
//     a package component's element, which carries what the component sets, as
//     `setInline` in tokens.test.ts allows for the packages' own sheets;
//   - one declared in any sheet of app A;
//   - one app A sets from code, the same two ways.
// A name declared or set only by another app does not count.
//
// WHAT FAILS. A name read through `var()` with no fallback that nothing above
// declares — the same rule as the packages' test. A name with a fallback,
// `var(--x, …)`, is left alone: a fallback is how a sheet says a name may be
// missing. The message names the file, the line and the closest declared name.
//
// WHAT IT CANNOT SEE.
//   K1 — names read from TypeScript (`getComputedStyle(…).getPropertyValue`) are
//        not scanned. MermaidDiagram.tsx has its own test for those.
//   K2 — "declared" is loose: a local name one component declares excuses a use
//        of the same name in another sheet of the same app. It catches
//        misspellings and renamed tokens, which is the job.
//
// WHY HERE AND NOT A WORKSPACE TEST. The sheets are in four apps; a test in
// packages/ui-extend that read them would turn the dependency round and miss
// the turbo cache. Run from `health:check`, there is no cache to mislead.
import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { TOKEN_SHEET } from './board-integrity/project.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHARED_PACKAGES = ['packages/ui/', 'packages/ui-extend/'];

/** Blanks every comment, keeping its newlines so line numbers still hold. */
export function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));
}

const lineAt = (text, index) => text.slice(0, index).split('\n').length;

/** Every `var(--x)` with no fallback, in order, with its line. */
export function readsWithoutFallback(css) {
  const text = stripComments(css);

  return [...text.matchAll(/var\(\s*(--[\w-]+)\s*\)/g)].map((m) => ({
    name: m[1],
    line: lineAt(text, m.index),
  }));
}

/** Every custom property a sheet declares. */
export function declaredIn(css) {
  const text = stripComments(css);

  return new Set([...text.matchAll(/(?:^|[{;\s])(--[\w-]+)\s*:/g)].map((m) => m[1]));
}

/** Every custom property a source file sets as a quoted style key or through setProperty. */
export function setFromCode(source) {
  const keys = [...source.matchAll(/['"`](--[\w-]+)['"`]\s*:/g)];
  const calls = [...source.matchAll(/setProperty\(\s*['"`](--[\w-]+)['"`]/g)];

  return new Set([...keys, ...calls].map((m) => m[1]));
}

function distance(a, b) {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);

  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const swap = previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1);
      row.push(Math.min(previous[j] + 1, row[j - 1] + 1, swap));
    }
    previous = row;
  }

  return previous[b.length];
}

/** The declared name nearest to `name`, ties broken alphabetically. */
export function closest(name, declared) {
  let best = null;
  let bestDistance = Infinity;

  for (const candidate of [...declared].sort()) {
    const d = distance(name, candidate);
    if (d < bestDistance) {
      best = candidate;
      bestDistance = d;
    }
  }

  return best;
}

/**
 * Every undeclared read, as the lines printed under the failure. Empty when
 * every name is declared.
 *
 * @param {{ shared: string[], sharedCode?: string[], apps: { sheets: { file: string, css: string }[], code: string[] }[] }} tree
 *   `shared` holds the packages' sheets and `sharedCode` their source files;
 *   each app its own sheets and source files.
 * @returns {string[]}
 */
export function tokenNameProblems({ shared, sharedCode = [], apps }) {
  const sharedNames = union([...shared.map(declaredIn), ...sharedCode.map(setFromCode)]);

  return apps.flatMap((app) => {
    const declared = union([
      sharedNames,
      ...app.sheets.map((sheet) => declaredIn(sheet.css)),
      ...app.code.map(setFromCode),
    ]);

    return app.sheets.flatMap((sheet) =>
      readsWithoutFallback(sheet.css)
        .filter((read) => !declared.has(read.name))
        .map((read) => problem(sheet.file, read, declared)),
    );
  });
}

function union(sets) {
  return new Set(sets.flatMap((set) => [...set]));
}

function problem(file, read, declared) {
  const near = closest(read.name, declared);
  const hint = near ? ` — did you mean \`${near}\`?` : '';

  return `${file}:${read.line} — reads \`${read.name}\`, which nothing declares${hint}`;
}

// git, not readdir: the claim is about what the repository carries, so an
// untracked scratch sheet neither fails nor excuses anything.
function tracked(...patterns) {
  return execFileSync('git', ['ls-files', '--', ...patterns], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
    .split('\n')
    .filter(Boolean);
}

const isTest = (file) => file.includes('/__tests__/') || /\.test\.tsx?$/.test(file);
const appOf = (file) => file.split('/')[1];
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

/** Reads the tracked tree into the shape `tokenNameProblems` takes. */
export function readTree() {
  const shared = tracked(TOKEN_SHEET, ...SHARED_PACKAGES.map((dir) => `${dir}*.css`)).map(
    read,
  );
  const sharedCode = tracked(
    ...SHARED_PACKAGES.flatMap((dir) => [`${dir}*.ts`, `${dir}*.tsx`]),
  )
    .filter((f) => !isTest(f))
    .map(read);
  const apps = new Map();
  const appEntry = (name) => {
    if (!apps.has(name)) apps.set(name, { sheets: [], code: [] });
    return apps.get(name);
  };

  for (const file of tracked('apps/*.css')) {
    appEntry(appOf(file)).sheets.push({ file, css: read(file) });
  }
  for (const file of tracked('apps/*.ts', 'apps/*.tsx').filter((f) => !isTest(f))) {
    if (apps.has(appOf(file))) appEntry(appOf(file)).code.push(read(file));
  }

  return { shared, sharedCode, apps: [...apps.values()] };
}

/** Reads the tree, prints the verdict, and answers the exit code. */
function main() {
  const tree = readTree();
  const problems = tokenNameProblems(tree);
  const sheets = tree.apps.reduce((n, app) => n + app.sheets.length, 0);

  if (problems.length > 0) {
    console.error(`✗ An app's sheet reads a token name nothing declares:\n`);
    for (const p of problems) console.error(`  ${p}`);
    console.error('');
    return 1;
  }

  console.log(`✓ token names OK — every name ${sheets} app sheets read is declared.`);
  return 0;
}

const invoked = process.argv[1] && realpathSync(process.argv[1]);
if (invoked === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
