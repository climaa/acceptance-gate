// What the screen checks read off an app's files: the pages its router serves, and the
// routes and title a screen story declares.
import * as fs from 'node:fs';
import * as path from 'node:path';

const PAGE_FILE = /^page\.(tsx|ts|jsx|js|mdx)$/;

/** Every file under `dir` whose name `match` accepts, depth first. Folders whose
 *  name starts with `_` are private to the app router and serve no route. */
export const filesUnder = (dir: string, match: (name: string) => boolean): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === 'node_modules' ? [] : filesUnder(full, match);
    }

    return match(entry.name) ? [full] : [];
  });

/**
 * The address a page answers, as its route pattern: `@slot` folders and `(group)`
 * folders are not in the URL, and an intercepting folder's `(.)`, `(..)` or `(...)`
 * marker is dropped from the segment it intercepts — `/report/[id]/@modal/(.)
 * compare/[key]` is `/report/[id]/compare/[key]` drawn as a modal, the same route.
 */
export const routeOf = (appDir: string, pageFile: string): string => {
  const segments = path
    .relative(appDir, path.dirname(pageFile))
    .split(path.sep)
    .filter((segment) => segment !== '')
    .filter((segment) => !segment.startsWith('@'))
    .filter((segment) => !/^\([^.)][^)]*\)$/.test(segment))
    .map((segment) => segment.replace(/^(\(\.{1,3}\))+/, ''));

  return `/${segments.join('/')}`;
};

const SCREEN = /screen:\s*\{\s*routes:\s*\[((?:\s*'[^']*'\s*,?)*)\s*\]/;
const QUOTED = /'([^']*)'/g;

/** The routes a story file claims, or `null` when it declares none at all. */
export const claimsOf = (source: string): string[] | null => {
  const list = SCREEN.exec(source)?.[1];
  if (list === undefined) return null;

  return [...list.matchAll(QUOTED)].map((match) => match[1] ?? '');
};

const TITLE = /^\s*title:\s*'([^']+)'/m;

/** The title a story file is indexed under, or `''` when it states none. */
export const titleOf = (source: string): string => TITLE.exec(source)?.[1] ?? '';

/** What Storybook slugs a title to, as far as the app segment goes. */
export const idOf = (title: string): string =>
  title.toLowerCase().replaceAll('/', '-').replaceAll(' ', '-');

/** Whether a page only sends its reader elsewhere: it calls `redirect(` and returns no
 *  markup of its own. */
export const onlyRedirects = (source: string): boolean =>
  source.includes('redirect(') && !/return\s*(\(|<)/.test(source);

/** The routes the app at `appDir` serves, once each: every one, and those that draw
 *  something. Pages in a `_private` folder serve none. */
export const routesOf = (appDir: string): { served: string[]; drawn: string[] } => {
  const pages = filesUnder(appDir, (name) => PAGE_FILE.test(name)).filter(
    (file) =>
      !path
        .relative(appDir, file)
        .split(path.sep)
        .some((segment) => segment.startsWith('_')),
  );

  const drawing = pages.filter((page) => !onlyRedirects(fs.readFileSync(page, 'utf8')));
  const routes = (files: string[]) =>
    [...new Set(files.map((page) => routeOf(appDir, page)))].sort();

  return { served: routes(pages), drawn: routes(drawing) };
};
