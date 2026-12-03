// The served repository's `visual-diff.config.json`, read and checked once, at build.
//
// What is the repository's and not the differ's: its boards and their labels, the
// tier → board map, and where its differ, its Storybooks and its board exports are.
// Policy — tiers, viewports, locales, budgets, the pinned image — stays in the
// repository's own `policy.mjs` and is never copied here (D9).
//
// The board list is the designs route's confinement (D11): a stem not listed never
// becomes a path. So a file that would widen it — a stem with a separator, a path
// that climbs out of the root — fails the build here, by name, rather than serving
// a console whose allowlist is not what its repository says.
//
// Inlined as `VISUAL_DIFF_CONFIG` by next.config.mjs, the Vitest config and
// Storybook's `viteFinal`, then read by `lib/served-config.ts` on both sides — not a
// JSON import, for the reason scripts/project-name.mjs gives.
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { z } from 'zod';

export const CONFIG_FILE = 'visual-diff.config.json';

/** The differ subpaths the console imports; the differ's `exports` must name each. */
export const DIFFER_SUBPATHS = [
  './policy',
  './artifacts',
  './capture',
  './commands',
  './compare',
  './ledger',
];

/** A file name, never a path: no separator, no leading dot, so no `..`. */
const STEM = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

const stem = z.string().regex(STEM, 'a board stem is a file name, not a path');

/** A package.json script name, or a Storybook global's value: a word, never a
 *  shell fragment, since both end up in an argv or a URL. */
const word = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9:._-]*$/, 'a single word');

/**
 * One Storybook a capture builds and indexes. The rest is optional, for a
 * repository whose policy declares no `STORYBOOKS` of its own (inventory C5, torn):
 *
 * - `script`: the package script that builds it, `build` when absent
 *   (`@torn/storybook-native` has only `build-storybook`).
 * - `devPort`: where its dev server listens, so the console links a story there.
 * - `idPrefixes`: the story ids this Storybook holds; the first entry holds every
 *   id no other entry claims.
 * - `viewport`: the Storybook viewport its stories open at (`mobile2`).
 */
const storybook = z
  .object({
    filter: z.string().min(1),
    static: z.string().min(1),
    script: word.optional(),
    devPort: z.number().int().min(1).max(65535).optional(),
    idPrefixes: z.array(z.string().min(1)).min(1).optional(),
    viewport: word.optional(),
  })
  .strict();

const schema = z
  .object({
    schema: z.literal(1),
    differ: z.string().min(1),
    storybooks: z.array(storybook),
    designs: z.string().min(1),
    tierBoards: z.record(z.string(), stem),
    boards: z.array(z.object({ stem, label: z.string().min(1) }).strict()).min(1),
    // What the run panel calls each of the policy's review themes, by id
    // (inventory C3: trucutru's `jungle` is Selva). Names are the repository's,
    // not the policy's; a theme with none reads as its id.
    themeLabels: z.record(word, z.string().min(1)).optional(),
  })
  .strict();

/** A tier stem's board: itself, its pages `<stem>-<n>`, or — for the screens tier —
 *  an app's `<stem>-<app>[-<n>]` (designs/STANDARD.md). The parent has no bare
 *  `05-screens`; its screens boards are all an app's, as `tierBoards` reads them. */
const drawsOn = (board, tierStem) =>
  board === tierStem || board.startsWith(`${tierStem}-`);

/** A dev link needs a port: an id match or a viewport on an entry without one
 *  links nowhere. And either every entry has a port or none does — otherwise the
 *  first entry's stories, the default, would have no server to open in. */
function storybookProblems(storybooks) {
  const found = [];
  for (const { filter, devPort, idPrefixes, viewport } of storybooks) {
    if (devPort === undefined && (idPrefixes !== undefined || viewport !== undefined))
      found.push(`storybook ${filter} names idPrefixes or a viewport but no devPort`);
  }
  const ported = storybooks.filter((entry) => entry.devPort !== undefined).length;
  if (ported > 0 && ported < storybooks.length)
    found.push('storybooks: either every entry has a devPort or none does');

  return found;
}

/** Every problem past the shape, as one message each. */
function problems(config, root) {
  const found = [];
  const stems = config.boards.map((board) => board.stem);
  const seen = new Set();
  for (const name of stems) {
    if (seen.has(name)) found.push(`board ${name} is listed twice`);
    seen.add(name);
  }
  for (const [tier, tierStem] of Object.entries(config.tierBoards)) {
    if (!stems.some((board) => drawsOn(board, tierStem)))
      found.push(`tier ${tier}'s board ${tierStem} is not in boards`);
  }
  const inside = (label, value) => {
    const rel = relative(root, resolve(root, value));
    if (isAbsolute(value) || rel === '..' || rel.startsWith(`..${sep}`))
      found.push(`${label} ${value} is outside the repository`);
  };
  found.push(...storybookProblems(config.storybooks));
  inside('differ', config.differ);
  inside('designs', config.designs);
  for (const storybook of config.storybooks)
    inside(`storybook ${storybook.filter}'s static`, storybook.static);

  return found;
}

/** The differ's `exports` lack any subpath the console imports. */
function differProblems(config, root) {
  const manifest = join(root, config.differ, 'package.json');
  if (!existsSync(manifest)) return [`differ ${config.differ} has no package.json`];
  const exported = JSON.parse(readFileSync(manifest, 'utf8')).exports ?? {};

  return DIFFER_SUBPATHS.filter((subpath) => !(subpath in exported)).map(
    (subpath) => `differ ${config.differ} does not export ${subpath}`,
  );
}

/**
 * The checked config at `root`. Throws, naming the file and every problem, when it
 * is missing, is not JSON, or does not hold: an invalid file fails the process.
 */
export function readServedConfig(root) {
  const file = join(root, CONFIG_FILE);
  if (!existsSync(file))
    throw new Error(`${file}: missing — the console serves no boards without it`);

  let raw;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`${file}: not JSON (${error.message})`);
  }
  const parsed = schema.safeParse(raw);
  const found = parsed.success
    ? [...problems(parsed.data, root), ...differProblems(parsed.data, root)]
    : parsed.error.issues.map(
        (issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`,
      );
  if (found.length > 0) throw new Error(`${file}:\n  ${found.join('\n  ')}`);

  return parsed.data;
}

/** The checked config at `root`, as the one string the bundles inline. */
export const servedConfigEnv = (root) => JSON.stringify(readServedConfig(root));
