import { checkBoards } from './boards';
import { checkCorpus } from './corpus';
import { checkDocs } from './docs';
import { checkScreens } from './screens';
import { checkWorkspace } from './workspace';
import type { StorybookUnderTest } from './app';

/**
 * The cases every repository's Storybook has to pass against its own files, registered
 * with vitest from the one suite file that calls this. That suite runs in jsdom: the
 * preview it imports pulls in addon-docs' blocks.
 */
export function checkStorybook(storybook: StorybookUnderTest) {
  checkCorpus(storybook);
  checkDocs(storybook);
  checkScreens(storybook);
  checkWorkspace(storybook);
  checkBoards(storybook);
}
