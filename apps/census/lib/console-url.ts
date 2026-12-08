/** The deployed visual-diff console, which a census build opens when it is named no other. */
const VISUAL_DIFF_CONSOLE = 'https://visual-diff-ui.carloslima.dev';

/** Where `pnpm dev` serves the visual-diff console (`apps/visual-diff-ui/package.json`). */
const DEV_CONSOLE = 'http://localhost:3300';

/**
 * The visual-diff console this census's shot and set links open. A census and the
 * console it links to are a pair: a local census opens the local console that serves
 * the same repository, named by `CENSUS_VISUAL_DIFF_URL`, or `pnpm dev`'s console when
 * none is named; a deployed census names none and opens the deployed one.
 */
export function visualDiffConsole(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string {
  const named = env.CENSUS_VISUAL_DIFF_URL?.trim().replace(/\/+$/, '');
  if (named) return named;
  return env.NODE_ENV === 'development' ? DEV_CONSOLE : VISUAL_DIFF_CONSOLE;
}

/**
 * The console's address for a census link's path below `/api/visual-diff/`. Each segment
 * is encoded again, so a variant key never reaches the console as more than one
 * segment, and the console's host is always the one named, never the path's. The
 * route's catch-all always hands it at least one segment.
 */
export function consoleAddress(
  consoleUrl: string,
  path: readonly string[],
  search = '',
): string {
  return `${consoleUrl}/${path.map(encodeURIComponent).join('/')}${search}`;
}
