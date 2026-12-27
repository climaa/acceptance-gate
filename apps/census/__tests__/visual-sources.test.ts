import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { visualSources } from '../scripts/measure/visual-sources.mjs';

const TILES = 'designs/exports/01-atoms.tiles.json';
let root: string;

const write = (file: string, value: unknown) => {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  writeFileSync(path.join(root, file), JSON.stringify(value));
};

/** A checkout with one board, which draws `atoms-kicker--default` and nothing else. */
const sources = () =>
  visualSources({
    root,
    config: { storybook: 'apps/storybook' },
    tracked: (pattern: string) => (pattern.endsWith('.tiles.json') ? [TILES] : []),
    readSource: (file: string) => readFileSync(path.join(root, file), 'utf8'),
  });

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'census-visual-sources-'));
  write('apps/storybook/storybook-static/index.json', { entries: {} });
  write(TILES, { tiles: { 'atoms__desktop__light__atoms-kicker--default': [] } });
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('visualSources', () => {
  it('takes a story the parent draws for the child as tiled, on no board of its own', () => {
    // Arrange
    write('designs/shared-stories.json', {
      from: 'climaa/acceptance-gate',
      stories: ['atoms-googlesigninbutton--default'],
    });

    // Act
    const { tiled, boards } = sources();

    // Assert
    expect([...tiled].sort()).toEqual([
      'atoms-googlesigninbutton--default',
      'atoms-kicker--default',
    ]);
    expect([...boards]).toEqual([['atoms-kicker--default', '01-atoms']]);
  });

  it('takes only the stories its boards draw in a repository that shares none', () => {
    // Act
    const { tiled } = sources();

    // Assert
    expect([...tiled]).toEqual(['atoms-kicker--default']);
  });
});
