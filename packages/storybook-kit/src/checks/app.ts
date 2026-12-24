import * as path from 'node:path';
import type { Preview, StorybookConfig } from '@storybook/nextjs-vite';

import { APP_ROOTS, APPS } from '@gate/visual-diff/policy';

/** One repository's Storybook, as its suite hands it to the checks. */
export interface StorybookUnderTest {
  /** The app's directory, `apps/storybook`. */
  appDir: string;
  /** What its `.storybook/main.ts` exports. */
  config: StorybookConfig;
  /** What its `.storybook/preview.tsx` exports. */
  preview: Preview;
  /** Files outside the app that link to its docs pages, a blog's posts for one. */
  linkSources?: readonly string[];
  /** The sheet its Tokens page reads, from the repository's root:
   *  `packages/ui-extend/src/tokens.css` by default. */
  tokens?: string;
}

export const repoOf = ({ appDir }: StorybookUnderTest) =>
  path.resolve(appDir, '..', '..');

/** Each app the policy captures screens of, and its route tree. */
export const storiedApps = (repo: string) =>
  APP_ROOTS.map((root, index) => ({
    app: APPS[index] ?? '',
    appDir: path.join(repo, ...root),
  }));

/** The story globs, absolute up to their first `*`. Storybook resolves them against
 *  the config directory, not the workspace root — one `../` too few silently matches
 *  nothing forever. */
export const globsOf = ({ appDir, config }: StorybookUnderTest) =>
  (config.stories as string[]).map((glob) => ({
    glob,
    root: path.resolve(appDir, '.storybook', glob.slice(0, glob.indexOf('*'))),
  }));
