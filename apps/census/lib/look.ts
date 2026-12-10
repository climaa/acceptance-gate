/**
 * The measured repository's look, worn over this one's.
 *
 * `census:measure --root` copies the measured checkout's `tokens.css`, its
 * `fonts.css` when it has one, and the woff2 they name into `<out>/look/`. With
 * `CENSUS_DATA_DIR` pointing there, the layout serves those sheets after the
 * design system's own: every custom property the child defines overrides
 * the parent's, and whatever it leaves out keeps the parent's value. No
 * allow-list: the cascade is the whole rule. The chart scale is the one thing
 * filled in: a child that defines none wears one derived from its accent,
 * which `census:measure` writes beside the tokens as `charts.css`
 * (lib/chart-scale.ts).
 *
 * Fonts stay self-hosted. Each `url()` in a sheet must name a woff2 beside it,
 * and is inlined as a data URI, so the faces are the child's own bytes and no
 * route has to serve them. Anything else (a CDN, a TTF, a file that is not
 * there) throws, naming the sheet and the URL.
 *
 * Unset, there is no look and the layout renders exactly what it did before.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

/** Where `census:measure --root` leaves the look, under `--out`. */
const LOOK_DIR = 'look';
/**
 * The sheets, in the order they are served: the faces, the tokens naming them,
 * then the chart scale `census:measure` derived when the tokens define none
 * (lib/chart-scale.ts).
 */
const LOOK_SHEETS = ['fonts.css', 'tokens.css', 'charts.css'] as const;

const URL = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;

/** Every woff2 `url()` in `css` inlined from `read`; throws on anything else. */
export function inlineFonts(
  sheet: string,
  css: string,
  read: (relative: string) => Buffer | null,
): string {
  return css.replace(URL, (_match, _quote, href: string) => {
    const bytes = href.endsWith('.woff2') && !/^[a-z]+:/i.test(href) ? read(href) : null;
    if (bytes === null)
      throw new Error(
        `census cannot wear the measured repository's look: ${sheet} names ${href}, and only a self-hosted woff2 beside it is served`,
      );
    return `url('data:font/woff2;base64,${bytes.toString('base64')}')`;
  });
}

function readIfThere(file: string): Buffer | null {
  try {
    return readFileSync(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

/** A font the sheet names, if it sits inside the look; a path out of it is no font. */
function fontIn(dir: string, href: string): Buffer | null {
  const file = path.resolve(dir, href);
  if (path.relative(dir, file).startsWith('..')) return null;
  return readIfThere(file);
}

/**
 * The stylesheet that dresses the app as the repository in `dataDir`, or `null`
 * when there is none to wear: no `CENSUS_DATA_DIR`, or no look beside it.
 */
export function readLook(
  dataDir: string | undefined = process.env.CENSUS_DATA_DIR,
): string | null {
  if (dataDir === undefined || dataDir === '') return null;
  const dir = path.join(dataDir, LOOK_DIR);
  const sheets = LOOK_SHEETS.flatMap((sheet) => {
    const css = readIfThere(path.join(dir, sheet));
    if (css === null) return [];
    return [inlineFonts(sheet, css.toString('utf8'), (href) => fontIn(dir, href))];
  });
  return sheets.length === 0 ? null : sheets.join('\n');
}
