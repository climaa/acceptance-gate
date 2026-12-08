import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import * as syncModule from '../pen/sync-variables.mjs';

const { main, syncVariables, syncedDocument } = syncModule;

const SOURCE = {
  version: '2.26',
  children: [],
  themes: { mode: ['light', 'dark'] },
  variables: {
    'color-bg': {
      type: 'color',
      value: [{ value: '#ffffff' }, { value: '#000000', theme: { mode: 'dark' } }],
    },
  },
};

const board = (variables: unknown) => ({
  version: '2.26',
  children: [{ type: 'frame', id: 'b', name: '01-atoms — Atoms' }],
  themes: { mode: ['light', 'dark'] },
  variables,
  fileToken: 'kept',
});

const dirs: string[] = [];
const designsWith = (files: Record<string, unknown>, newline = '') => {
  const dir = mkdtempSync(join(tmpdir(), 'sync-variables-'));
  dirs.push(dir);
  for (const [name, document] of Object.entries(files)) {
    writeFileSync(join(dir, name), JSON.stringify(document, null, 2) + newline);
  }
  return dir;
};
const readPen = (dir: string, name: string) => readFileSync(join(dir, name), 'utf8');

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe('syncedDocument', () => {
  it('returns null when the board already carries the source’s copy, in any key order', () => {
    // Arrange
    const reordered = board(SOURCE.variables);
    reordered.themes = { mode: ['light', 'dark'] };

    // Act
    const synced = syncedDocument(SOURCE, reordered);

    // Assert
    expect(synced).toBeNull();
  });

  it('replaces a drifted copy and keeps every other key in its place', () => {
    // Arrange
    const drifted = board({ 'color-bg': { type: 'color', value: '#eeeeee' } });

    // Act
    const synced = syncedDocument(SOURCE, drifted);

    // Assert
    expect(synced.variables).toEqual(SOURCE.variables);
    expect(Object.keys(synced)).toEqual([
      'version',
      'children',
      'themes',
      'variables',
      'fileToken',
    ]);
    expect(synced.children).toBe(drifted.children);
  });

  it('drops themes the source does not declare rather than keeping a stale copy', () => {
    // Arrange
    const source = { ...SOURCE, themes: undefined };

    // Act
    const synced = syncedDocument(source, board(SOURCE.variables));

    // Assert
    expect(synced).not.toHaveProperty('themes');
  });
});

describe('syncVariables', () => {
  it('rewrites only the drifted boards and names them, sorted', () => {
    // Arrange
    const dir = designsWith({
      '00-foundations.pen': SOURCE,
      '02-molecules.pen': board({}),
      '01-atoms.pen': board({ x: { type: 'number', value: 1 } }),
      '03-organisms.pen': board(SOURCE.variables),
    });
    const untouched = readPen(dir, '03-organisms.pen');

    // Act
    const drifted = syncVariables(dir);

    // Assert
    expect(drifted).toEqual(['01-atoms', '02-molecules']);
    expect(JSON.parse(readPen(dir, '01-atoms.pen')).variables).toEqual(SOURCE.variables);
    expect(readPen(dir, '03-organisms.pen')).toBe(untouched);
  });

  it('keeps a file’s trailing newline and two-space layout', () => {
    // Arrange
    const dir = designsWith(
      { '00-foundations.pen': SOURCE, '01-atoms.pen': board({}) },
      '\n',
    );

    // Act
    syncVariables(dir);

    // Assert
    const text = readPen(dir, '01-atoms.pen');
    expect(text).toBe(JSON.stringify(JSON.parse(text), null, 2) + '\n');
  });

  it('is idempotent: a second run finds nothing to sync', () => {
    // Arrange
    const dir = designsWith({ '00-foundations.pen': SOURCE, '01-atoms.pen': board({}) });
    syncVariables(dir);

    // Act
    const drifted = syncVariables(dir);

    // Assert
    expect(drifted).toEqual([]);
  });

  it('writes nothing under check', () => {
    // Arrange
    const dir = designsWith({ '00-foundations.pen': SOURCE, '01-atoms.pen': board({}) });
    const before = readPen(dir, '01-atoms.pen');

    // Act
    const drifted = syncVariables(dir, { check: true });

    // Assert
    expect(drifted).toEqual(['01-atoms']);
    expect(readPen(dir, '01-atoms.pen')).toBe(before);
  });
});

describe('main', () => {
  it('exits 1 under --check while a board differs, and 0 once it is synced', () => {
    // Arrange
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const dir = designsWith({ '00-foundations.pen': SOURCE, '01-atoms.pen': board({}) });

    // Act
    const red = main(['--check', '--designs', dir]);
    const write = main(['--designs', dir]);
    const green = main(['--check', '--designs', dir]);

    // Assert
    expect([red, write, green]).toEqual([1, 0, 0]);
  });

  it('refuses an unknown argument with the usage line', () => {
    // Arrange
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    // Act
    const code = main(['--frobnicate']);

    // Assert
    expect(code).toBe(2);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('usage:'));
  });
});
