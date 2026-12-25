import * as fs from 'node:fs';
import * as path from 'node:path';
import { toId } from 'storybook/internal/csf';
import { getStorySortParameter, loadConfig } from 'storybook/internal/csf-tools';
import { describe, expect, it } from 'vitest';

import { docsLinksIn, docsTitleOf, leafPaths, mdxFilesIn } from '../docs';
import { repoOf, type StorybookUnderTest } from './app';

/** Every unattached MDX doc renders under the name `Docs`; only the title varies. */
const DOCS_STORY_NAME = 'Docs';

/**
 * A docs page's sidebar path and its URL are the same string: Storybook derives
 * the id from `<Meta title>`, so renaming a page silently invalidates every
 * `?path=/docs/...` link pointing at it. Nothing else in the repo checks those —
 * not lint, not the build, not CI — and a dead one only shows up as Storybook's
 * "story not found" screen.
 *
 * The ids here are derived with Storybook's own `toId`, not a local regex, so
 * the rule cannot drift from the one the manager actually applies.
 */
export function checkDocs(storybook: StorybookUnderTest) {
  const { appDir, preview, linkSources = [] } = storybook;
  const named = (file: string) => path.relative(repoOf(storybook), file);
  const files = mdxFilesIn(path.join(appDir, 'src', 'docs'));
  const pages = files.map((file) => ({
    file: named(file),
    title: docsTitleOf(fs.readFileSync(file, 'utf8')),
  }));

  // Narrowed rather than cast: an untitled page is already a failure below, and
  // dropping it here keeps that one failure from cascading into every other case.
  const titles = pages.flatMap(({ title }) => title ?? []);
  const knownIds = new Set(titles.map((title) => toId(title, DOCS_STORY_NAME)));
  const sources = [...files, ...linkSources, path.join(appDir, 'vercel.json')]
    .filter((file) => fs.existsSync(file))
    .map((file) => ({
      file: named(file),
      links: docsLinksIn(fs.readFileSync(file, 'utf8')),
    }));

  const { order } = (preview.parameters?.options as { storySort: { order: unknown[] } })
    .storySort;
  const placed = leafPaths(order).filter((entry) => entry.startsWith('Docs/'));

  // Storybook reads these two off the source of `preview.tsx`, never off what it
  // exports. Tags it cannot read there are dropped in silence, and every generated
  // docs page goes with them; the suite would still see them on the object.
  describe('what Storybook reads off the source of preview.tsx', () => {
    const source = fs.readFileSync(
      path.join(appDir, '.storybook', 'preview.tsx'),
      'utf8',
    );

    it('has the tags the preview exports, autodocs among them', () => {
      // Arrange & Act
      const tags = loadConfig(source).parse().getFieldValue(['tags']);

      // Assert
      expect(tags).toEqual(preview.tags);
      expect(tags).toContain('autodocs');
    });

    it('has the sidebar order the preview exports', () => {
      // Arrange & Act
      const sort = getStorySortParameter(source);

      // Assert
      expect(sort.order).toEqual(order);
    });
  });

  describe('every docs page declares a title', () => {
    it.each(pages)('$file', ({ title }) => {
      // Arrange & Act & Assert
      expect(title).toMatch(/^Docs\//);
    });
  });

  describe('every ?path=/docs/ link resolves to a page that exists', () => {
    // Files with no links at all still get a case, so the suite reports which
    // files were searched rather than silently covering a shrinking set.
    it.each(sources)('$file', ({ links }) => {
      // Arrange & Act
      const dead = links.filter((id) => !knownIds.has(id));

      // Assert
      expect(dead).toEqual([]);
    });
  });

  describe('the sidebar order and the docs pages on disk agree', () => {
    // Both directions: an unlisted page falls back to alphabetical and lands in
    // the wrong place, a listed-but-missing page is a rename nobody finished.
    it.each(titles)('%s is placed by storySort', (title) => {
      // Arrange & Act & Assert
      expect(placed).toContain(title);
    });

    it('storySort lists no docs page that does not exist', () => {
      // Arrange & Act
      const missing = placed.filter((entry) => !titles.includes(entry));

      // Assert
      expect(missing).toEqual([]);
    });
  });
}
