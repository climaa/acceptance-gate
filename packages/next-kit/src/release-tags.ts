/**
 * Which release, and which commit, a page is served from, as the `<meta>` tags a
 * document states through `metadata.other`: for tools that read the published page,
 * never for a visitor.
 *
 * `commit` is the variable the app's `next.config.mjs` inlines when it builds, passed in
 * because Next inlines it in the app's own source. A build with none leaves the tag out
 * rather than printing it empty.
 */
export const releaseTags = (
  version: string,
  commit: string | undefined,
): Record<string, string> => ({
  'app-version': version,
  ...(commit ? { 'app-commit': commit } : {}),
});
