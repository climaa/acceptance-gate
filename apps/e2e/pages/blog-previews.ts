import type { PreviewPage } from '@gate/e2e-kit/link-preview';

/** The names `link-preview.feature` gives the blog's pages. */
export const BLOG_PREVIEW_PAGES: Readonly<Record<string, PreviewPage>> = {
  'the home page': { find: (paths) => paths.find((path) => path === '/') },
  'the blog index': { find: (paths) => paths.find((path) => path === '/blog') },
  'a later page of the index': {
    find: (paths) => paths.find((path) => /^\/blog\/page\/\d+$/.test(path)),
  },
  'the first article': {
    find: (paths) =>
      paths.find(
        (path) => /^\/blog\/[^/]+$/.test(path) && !path.startsWith('/blog/page'),
      ),
  },
  'a tag page': { find: (paths) => paths.find((path) => path.startsWith('/tags/')) },
  'the about page': { find: (paths) => paths.find((path) => path === '/about') },
  'the changelog': { find: (paths) => paths.find((path) => path === '/changelog') },
};
