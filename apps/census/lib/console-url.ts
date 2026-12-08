import { VISUAL_DIFF_CONSOLE } from './workspace.ts';

/** Where `pnpm dev` serves the visual-diff console (`apps/visual-diff-ui/package.json`). */
const DEV_CONSOLE = 'http://localhost:3300';

/**
 * The visual-diff console this census's shot and set links open. A census and the
 * console it links to are a pair: a local census opens the local console that serves
 * the same repository, named by `CENSUS_VISUAL_DIFF_URL`, or `pnpm dev`'s console when
 * none is named; a build names none and opens the deployed one.
 */
export function visualDiffConsole(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string {
  const named = env.CENSUS_VISUAL_DIFF_URL?.trim().replace(/\/+$/, '');
  if (named) return named;
  return env.NODE_ENV === 'development' ? DEV_CONSOLE : VISUAL_DIFF_CONSOLE;
}
