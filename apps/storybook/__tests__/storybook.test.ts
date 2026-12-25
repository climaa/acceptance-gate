// @vitest-environment jsdom
import * as path from 'node:path';
import { mdxFilesIn } from '@gate/storybook-kit/docs';
import { checkStorybook } from '@gate/storybook-kit/checks';

import config from '../.storybook/main';
import preview from '../.storybook/preview';

const APP_DIR = path.resolve(import.meta.dirname, '..');

checkStorybook({
  appDir: APP_DIR,
  config,
  preview,
  linkSources: mdxFilesIn(path.resolve(APP_DIR, '..', 'blog', 'content', 'posts')),
});
