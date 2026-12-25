import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { docsLinksIn, docsTitleOf, leafPaths, mdxFilesIn } from './docs';

describe('mdxFilesIn', () => {
  let dir = '';

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('finds the pages at any depth, and nothing else', () => {
    // Arrange
    dir = mkdtempSync(path.join(tmpdir(), 'docs-'));
    mkdirSync(path.join(dir, 'qa'));
    for (const file of ['Welcome.mdx', 'qa/Gate.mdx', 'qa/chart.tsx']) {
      writeFileSync(path.join(dir, file), '');
    }

    // Act
    const files = mdxFilesIn(dir);

    // Assert
    expect(files.sort()).toEqual([
      path.join(dir, 'Welcome.mdx'),
      path.join(dir, 'qa/Gate.mdx'),
    ]);
  });
});

describe('docsTitleOf', () => {
  it.each([
    ['<Meta title="Docs/QA/The Gate" />', 'Docs/QA/The Gate'],
    ['# No meta', undefined],
  ])('reads %j', (mdx, expected) => {
    // Arrange & Act
    const title = docsTitleOf(mdx);

    // Assert
    expect(title).toBe(expected);
  });
});

describe('docsLinksIn', () => {
  it('lists the id of every docs link, and no story link', () => {
    // Arrange
    const text =
      '[a](?path=/docs/docs-qa--docs) [b](https://x.dev/?path=/docs/docs-b--docs) [c](?path=/story/atoms-x--y)';

    // Act
    const ids = docsLinksIn(text);

    // Assert
    expect(ids).toEqual(['docs-qa--docs', 'docs-b--docs']);
  });
});

describe('leafPaths', () => {
  it('names the pages by their full path, and no folder', () => {
    // Arrange
    const order = ['Docs', ['Welcome', 'QA', ['Gate']], 'Atoms'];

    // Act
    const pages = leafPaths(order);

    // Assert
    expect(pages).toEqual(['Docs/Welcome', 'Docs/QA/Gate', 'Atoms']);
  });
});
