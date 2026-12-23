import { readFileSync } from 'node:fs';
import path from 'node:path';
import { cacheLife } from 'next/cache';
import { type ServedRepo, servedRepo } from './served-repo';

/**
 * The served repository's look, worn over this console's (PLAN D21).
 *
 * A console started with `VISUAL_DIFF_SERVED_ROOT` serves another repository's
 * sets, and its own console wore that repository's typeface and colours. This
 * reads the served checkout's design-system sheets — `fonts.css`, then
 * `tokens.css` — and the layout serves them after the console's own: every
 * custom property the child defines overrides the parent's, and whatever it
 * leaves out keeps the parent's value. No allow-list: the cascade is the whole
 * rule, as in census (`apps/census/lib/look.ts`), whose mechanism this copies.
 *
 * Read from the served checkout at serve time rather than copied anywhere: the
 * boards and the differ already come from there, and `~/census-consoles.sh`
 * restarts the console whenever it moves that checkout.
 *
 * Fonts stay self-hosted. Each `url()` in a sheet must name a woff2 inside the
 * sheet's own directory, and is inlined as a data URI, so no route has to serve
 * the child's files. Anything else (a CDN, a TTF, a path out of the directory, a
 * file that is not there) throws, naming the sheet and the URL.
 *
 * Unnamed, there is no look and the layout renders exactly what it did before
 * (NFR2): the console never dresses as itself twice.
 */

/** Where a repository keeps its design system's sheets, the first that exists
 *  winning: `packages/ui-extend/src` where its own look is apart from the shared
 *  components, `packages/ui/src` where it is not yet, `packages/tokens` in torn. */
const SHEETS = {
  'fonts.css': [
    path.join('packages', 'ui-extend', 'src', 'fonts.css'),
    path.join('packages', 'ui', 'src', 'fonts.css'),
  ],
  'tokens.css': [
    path.join('packages', 'ui-extend', 'src', 'tokens.css'),
    path.join('packages', 'ui', 'src', 'tokens.css'),
    path.join('packages', 'tokens', 'tokens.css'),
  ],
} as const;

/** Served in this order: the faces, then the tokens that name them. */
const ORDER = ['fonts.css', 'tokens.css'] as const;

const URL = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;

function readIfThere(file: string): Buffer | null {
  try {
    return readFileSync(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

/** A woff2 the sheet at `sheetFile` names, if it sits beside or below it. */
function fontBeside(sheetFile: string, href: string): Buffer | null {
  if (!href.endsWith('.woff2') || /^[a-z]+:/i.test(href)) return null;
  const dir = path.dirname(sheetFile);
  const file = path.resolve(dir, href);
  if (path.relative(dir, file).startsWith('..')) return null;
  return readIfThere(file);
}

/** Every `url()` in the sheet inlined as a woff2 data URI; throws on anything else. */
export function inlineFonts(sheetFile: string, css: string): string {
  return css.replace(URL, (_match, _quote, href: string) => {
    const bytes = fontBeside(sheetFile, href);
    if (bytes === null)
      throw new Error(
        `the console cannot wear the served repository's look: ${sheetFile} names ${href}, and only a self-hosted woff2 beside it is served`,
      );
    return `url('data:font/woff2;base64,${bytes.toString('base64')}')`;
  });
}

/**
 * The stylesheet that dresses the console as the served repository, or `null`
 * when there is none to wear: nothing named, a named directory that is not a
 * checkout, or a checkout with neither sheet.
 */
export function readLook(
  served: Pick<ServedRepo, 'root' | 'named'> = servedRepo(),
): string | null {
  const { root, named } = served;
  if (!named || root === null) return null;

  const sheets = ORDER.flatMap((sheet) => {
    for (const relative of SHEETS[sheet]) {
      const file = path.join(root, relative);
      const css = readIfThere(file);
      if (css !== null) return [inlineFonts(file, css.toString('utf8'))];
    }
    return [];
  });

  return sheets.length === 0 ? null : sheets.join('\n');
}

/**
 * `readLook` for the layout, cached on the served root it is handed: the sheets
 * change only when `~/census-consoles.sh` moves the checkout, and it restarts the
 * console when it does. `null` on every build, which names no served root.
 */
export async function loadLook(
  root: string | null,
  named: boolean,
): Promise<string | null> {
  'use cache';
  cacheLife('days');
  return readLook({ root, named });
}
