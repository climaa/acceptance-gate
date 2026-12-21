/**
 * Whether a checkout has code its published app does not: the files changed since
 * the commit that is published, kept to those the app is built from. Never a
 * comparison of versions, which move only at a release while `main` may ship
 * between two.
 *
 * It asks git nothing itself: the caller says what git resolves and what changed.
 */
import type { LayoutShift } from '../measurement.ts';

export type Unreleased = NonNullable<LayoutShift['production']>['unreleased'];

/** What a published page says about its build. Either may be missing. */
export interface Published {
  version?: string;
  commit?: string;
}

/** A tag's content, when it has the shape it should: it is handed to git later. */
function stated(html: string, name: string, shape: RegExp): string | undefined {
  const [, content] =
    new RegExp(`<meta name="${name}" content="([^"]*)"`).exec(html) ?? [];
  return content !== undefined && shape.test(content) ? content : undefined;
}

/** The version and the commit a page's HTML states, wherever in it they are. */
export function publishedIn(html: string): Published {
  const version = stated(html, 'app-version', /^\d+\.\d+\.\d+(-[\w.]+)?$/);
  const commit = stated(html, 'app-commit', /^[0-9a-f]{40}$/);
  return { ...(version && { version }), ...(commit && { commit }) };
}

/** What git can say about the checkout. */
export interface GitHistory {
  /** Whether git has what a commit or a tag names. */
  resolves(ref: string): boolean;
  /** The repo-relative files that differ between `ref` and HEAD. */
  changedSince(ref: string): readonly string[];
}

/** What an app is built from, as repo-relative paths. */
export interface BuiltFrom {
  app: string;
  /** The workspaces its production dependencies reach. */
  dependencies: readonly string[];
  /** What its build reads outside them (its serve entry's `reads`). */
  reads?: readonly string[];
}

/** Root files that change what any app installs, and so what it builds. */
const ROOT_FILES = ['pnpm-lock.yaml', 'pnpm-workspace.yaml', 'package.json', 'patches'];

/** What no build serves: tests, stories, their screens and the baselines. */
const NOT_BUILT =
  /(^|\/)(__tests__|__baselines__|_screens)\/|\.(test|spec|stories)\.[^/]+$/;

const isUnder = (file: string, path: string) =>
  path === '.' || file === path || file.startsWith(`${path.replace(/\/$/, '')}/`);

function isBuiltFrom(file: string, { app, dependencies, reads = [] }: BuiltFrom) {
  const under = (paths: readonly string[]) => paths.some((path) => isUnder(file, path));
  if (under(ROOT_FILES) || under(reads)) return true;
  return under([app, ...dependencies]) && !NOT_BUILT.test(file);
}

/** The published commit as git names it, or why it is not known. */
function deployedRef(
  { version, commit }: Published,
  { resolves }: Pick<GitHistory, 'resolves'>,
): { ref: string } | { reason: string } {
  // A commit git lacks is not replaced by the tag: that would be other code.
  if (commit !== undefined)
    return resolves(commit)
      ? { ref: commit }
      : { reason: `git does not have the published commit ${commit.slice(0, 7)}` };
  if (version === undefined)
    return { reason: 'production states neither its version nor its commit' };
  const ref = `refs/tags/v${version}`;
  return resolves(ref)
    ? { ref }
    : { reason: `production states no commit, and git has no tag v${version}` };
}

/** What is unreleased, and the published commit when it is known. */
export function unreleasedOf(
  published: Published,
  history: GitHistory,
  builtFrom: BuiltFrom,
): { unreleased: Unreleased; deployed?: string } {
  const deployed = deployedRef(published, history);
  if ('reason' in deployed)
    return { unreleased: { state: 'unknown', reason: deployed.reason } };
  const some = history
    .changedSince(deployed.ref)
    .some((file) => isBuiltFrom(file, builtFrom));
  return { unreleased: { state: some ? 'some' : 'none' }, deployed: deployed.ref };
}
