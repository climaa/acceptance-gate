/**
 * A workspace's router files, read from a list of repository paths: what git
 * lists at HEAD or in the tree of any other commit. It opens nothing.
 */

/** A repository path inside a workspace, where `.` is the root. */
export const within = (path: string, sub: string) =>
  path === '.' ? sub : `${path}/${sub}`;

export interface RouterFiles {
  /** The router's directory, from the repository's root; `''` when there is none. */
  at: string;
  /** Its files, relative to that directory. */
  files: string[];
}

/** A router's files, relative to its `<router>/` (or `src/<router>/`) directory. */
export function routerFiles(
  files: readonly string[],
  path: string,
  router: 'app' | 'pages',
): RouterFiles {
  for (const dir of [router, `src/${router}`]) {
    const at = within(path, dir);
    const inside = files
      .filter((f) => f.startsWith(`${at}/`))
      .map((f) => f.slice(at.length + 1));
    if (inside.length > 0) return { at, files: inside };
  }
  return { at: '', files: [] };
}

const CATCH_ALL_PAGE =
  /(^|\/)\[(\[\.\.\.[^\]]+\]|\.\.\.[^\]]+)\]\/page\.(tsx|ts|jsx|js)$/;

/** A default export, up to the end of the file, whose last body is the one throw. */
const ONLY_MISSES =
  /export\s+default\s+(?:async\s+)?(?:function\b|\()([^;]*)\{\s*(?:return\s+)?notFound\(\);?\s*\}\s*;?\s*$/;

/**
 * Whether a catch-all page's source only calls `notFound()`. It exists to draw
 * the not-found page inside a layout, so it is not a page of its own.
 */
export function onlyMisses(source: string): boolean {
  const code = source.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
  const before = ONLY_MISSES.exec(code)?.[1];
  return before !== undefined && !/\breturn\b/.test(before);
}

/** `files` without the catch-all pages that only miss; `sourceOf` reads one of them. */
export function withoutMissPages(
  files: readonly string[],
  sourceOf: (file: string) => string,
): string[] {
  return files.filter((f) => !(CATCH_ALL_PAGE.test(f) && onlyMisses(sourceOf(f))));
}
