/**
 * `scripts/capture-set.mjs`, declared for the suite that reads it.
 *
 * Same reason as `types/visual-diff/*.d.ts`: this app sets `allowJs: false`, so a
 * `.mjs` file is outside its TypeScript program and a test importing one has
 * nothing to check the call against.
 *
 * A SIBLING declaration rather than an ambient `declare module`, which is the one
 * difference from those. An ambient block keys on the specifier string, and a
 * RELATIVE specifier resolves to a real path before it is ever matched — so the
 * block never applies and the import stays implicitly `any`. Beside the file, TS
 * reads this as that module's types by name, and the import still resolves to the
 * real `.mjs` at runtime. Still never a `paths` entry, for the reason
 * types/visual-diff/compare.d.ts sets out: a bundler reads `paths` as RESOLUTION,
 * and a module built from a declaration file exports nothing at all.
 *
 * Narrower than the file, on purpose: `invokedDirectly` is not declared, since it
 * is not exported. `main` is, for the suite that runs it against a differ of its
 * own; importing the file still runs nothing, because only the guard at its foot
 * calls `main`.
 */

/** One parsed flag: a switch, a value, or a repeated flag's values. */
type Arg = true | string | string[];

/**
 * `--flag value` pairs, `--flag` switches, and repeated flags collected.
 *
 * Returns the loose shape argv actually carries — everything is a string or a
 * boolean, and `--dirty true` lands here as the STRING `'true'`. Typing it any
 * more tightly here would be this file claiming a guarantee argv cannot make,
 * which is the shape the defect this seam now guards had.
 */
export function parseArgs(argv: readonly string[]): Record<string, Arg>;

/** Whether the capture came from a tree with uncommitted changes. Two spellings
 *  because there are two callers — see the function's own note. */
export function isDirty(value: Arg | undefined): boolean;

/** What the console's capture asks `check` for: the stories held back for review
 *  are shot too (`includeReviewOnly`), the review themes ticked when there are
 *  any, and the filter only when there is one. */
export function checkOptions(
  rootDir: string,
  filter: string[] | undefined,
  themes?: readonly string[],
): {
  rootDir: string;
  includeReviewOnly: true;
  reviewThemes?: readonly string[];
  filter?: string[];
};

/** The review themes `check` captures beside the policy's own: empty for none. */
export function themesOf(args: Record<string, Arg>): string[];

/** The filters `check` runs with, or undefined for the whole corpus. */
export function filtersOf(args: Record<string, Arg>): string[] | undefined;

/** The row a capture adds to `sets.json`. Returned as `unknown` on purpose: the
 *  app has a zod schema for that file (lib/summary.ts) and the suite parses what
 *  comes back, so the shape is asserted once, at runtime, by the same schema
 *  every reader of the registry goes through. */
export function buildSet(
  args: Record<string, Arg>,
  meta: { label: string; stories: number; capturedAt: string },
): unknown;

/** The token ledgers a capture writes beside its shots, as file names and text,
 *  and the warnings to log about them. The ledger itself is typed `unknown` here
 *  for the reason `buildSet`'s row is: the differ owns its shape. */
export function ledgerOutputs(
  captures: readonly {
    key: string;
    tier: string;
    viewport: string;
    theme: string;
    id: string;
    ledger?: unknown;
    ledgerWarning?: string | null;
  }[],
  /** The served differ's ledger module. Its shape is the differ's own, so it is
   *  not restated here. */
  ledger: object,
): { files: { name: string; text: string }[]; warnings: string[] };

/** The differ's `commands` and `ledger`, imported by path from `differDir`. */
export function loadDiffer(differDir: string): Promise<{
  commands: typeof import('@gate/visual-diff/commands');
  ledger: typeof import('@gate/visual-diff/ledger');
}>;

/** `fs` with every write under `rootDir` moved under `artifactsDir`: `writeFile`,
 *  `mkdir` and `rm` are wrapped, everything else is passed through. */
export function confineWrites<F extends object>(
  fs: F,
  rootDir: string,
  artifactsDir: string,
): F;

/** `--root`, `--differ`, `--data-dir` and `--label`, resolved, or null when any
 *  is missing. */
export function requiredArgs(args: Record<string, Arg>): {
  rootDir: string;
  differDir: string;
  dataDir: string;
  label: string;
} | null;

/** The whole capture: parses `argv`, loads the differ `--differ` names, runs its
 *  `check` with the shots written as a set, logs `check`'s message and exits with
 *  its code. Never returns: every path ends in `process.exit` or a throw. */
export function main(argv: readonly string[]): Promise<never>;
