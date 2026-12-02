/**
 * `scripts/served-differ.mjs`, declared beside it for the reason
 * `capture-set.d.mts` gives.
 */
export declare const DIFFER_PACKAGE: string;
export declare const ALIASED_SUBPATHS: readonly string[];
export declare function differExport(differDir: string, subpath: string): string;
export declare function differAliases(
  root: string,
  config: { differ: string },
  consoleDir: string,
): Record<string, string>;
export declare function commonRoot(a: string, b: string): string;
