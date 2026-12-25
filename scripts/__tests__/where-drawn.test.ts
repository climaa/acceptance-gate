import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import * as whereDrawnModule from '../pen/where-drawn.mjs';

const { main, whereDrawn } = whereDrawnModule;

const FIXTURES = join(__dirname, 'fixtures', 'where-drawn');
const SCRIPT = join(__dirname, '..', 'pen', 'where-drawn.mjs');
const fixture = () =>
  JSON.parse(readFileSync(join(FIXTURES, '04-templates.pen'), 'utf8'));

describe('whereDrawn', () => {
  it('lists a tile that holds a nested frame of the name, with the path down to it', () => {
    // Arrange
    const document = fixture();

    // Act
    const rows = whereDrawn(document, '04-templates', ['Tab bar']);

    // Assert
    expect(rows).toContainEqual({
      board: '04-templates',
      tile: 'templates__mobile__light__templates-tabscreen--default',
      path: 'TabScreen / Tab bar',
      count: 1,
    });
  });

  it('leaves out a tile without such a frame, even where a text layer carries the name', () => {
    // Arrange
    const document = fixture();

    // Act
    const rows = whereDrawn(document, '04-templates', ['Tab bar']);

    // Assert
    expect(rows.map((row: { tile: string }) => row.tile)).toEqual([
      'templates__mobile__light__templates-tabscreen--default',
    ]);
  });

  it('lists a frame drawn more than once along one path once, with its count', () => {
    // Arrange
    const card = { type: 'frame', name: 'PostCard' };
    const document = {
      children: [
        {
          type: 'frame',
          name: 'templates__desktop__light__templates-index--default',
          children: [{ type: 'frame', name: 'posts', children: [card, card, card] }],
        },
      ],
    };

    // Act
    const rows = whereDrawn(document, '04-templates', ['PostCard']);

    // Assert
    expect(rows).toEqual([
      {
        board: '04-templates',
        tile: 'templates__desktop__light__templates-index--default',
        path: 'posts / PostCard',
        count: 3,
      },
    ]);
  });

  it('lists nothing for a name no tile draws', () => {
    // Arrange
    const document = fixture();

    // Act
    const rows = whereDrawn(document, '04-templates', ['Sheet']);

    // Assert
    expect(rows).toEqual([]);
  });
});

/** The command without a process: what it prints and the code it exits with. */
describe('main', () => {
  let designs: string;
  const log = vi.spyOn(console, 'log');
  const error = vi.spyOn(console, 'error');

  beforeEach(() => {
    designs = mkdtempSync(join(tmpdir(), 'where-drawn-'));
    log.mockReset();
    error.mockReset();
  });

  afterEach(() => {
    rmSync(designs, { recursive: true, force: true });
  });

  /** Writes a board of one tile that holds a frame per name. */
  function board(stem: string, tile: string, frames: string[]) {
    const children = frames.map((name) => ({ type: 'frame', name }));
    const document = { children: [{ type: 'frame', name: tile, children }] };
    writeFileSync(join(designs, `${stem}.pen`), JSON.stringify(document));
  }

  it('prints every board’s rows in board order, with a count only past one', () => {
    // Arrange
    board('04-templates', 'templates__mobile__light__b--default', ['Badge', 'Badge']);
    board('02-molecules-1', 'molecules__mobile__light__a--default', ['Badge']);
    writeFileSync(join(designs, 'notes.md'), 'not a board');

    // Act
    const code = main(['--designs', designs, 'Badge']);

    // Assert
    expect(code).toBe(0);
    expect(log.mock.calls).toEqual([
      ['02-molecules-1  molecules__mobile__light__a--default  Badge'],
      ['04-templates  templates__mobile__light__b--default  Badge ×2'],
    ]);
  });

  it('takes several frame names, on either side of --designs', () => {
    // Arrange
    board('01-atoms-1', 'atoms__mobile__light__a--default', ['Badge', 'Icon', 'Text']);

    // Act
    const code = main(['Icon', '--designs', designs, 'Badge']);

    // Assert
    expect(code).toBe(0);
    expect(log.mock.calls).toEqual([
      ['01-atoms-1  atoms__mobile__light__a--default  Badge'],
      ['01-atoms-1  atoms__mobile__light__a--default  Icon'],
    ]);
  });

  it('prints nothing and exits 0 for a name no board draws', () => {
    // Arrange
    board('01-atoms-1', 'atoms__mobile__light__a--default', ['Badge']);

    // Act
    const code = main(['--designs', designs, 'Sheet']);

    // Assert
    expect(code).toBe(0);
    expect(log).not.toHaveBeenCalled();
  });

  it('exits 2 with the usage line, reading no board, when no name is given', () => {
    // Arrange
    const args = ['--designs', join(designs, 'missing')];

    // Act
    const code = main(args);

    // Assert
    expect(code).toBe(2);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('usage: node'));
    expect(log).not.toHaveBeenCalled();
  });
});

describe('where-drawn.mjs', () => {
  it('prints each tile that draws the frame, with its board and the path', () => {
    // Arrange
    const args = [SCRIPT, '--designs', FIXTURES, 'Tab bar'];

    // Act
    const out = execFileSync(process.execPath, args, { encoding: 'utf8' });

    // Assert
    expect(out).toBe(
      '04-templates  templates__mobile__light__templates-tabscreen--default  TabScreen / Tab bar\n',
    );
  });

  it('refuses to run without a frame name, saying how to call it', () => {
    // Arrange
    const args = [SCRIPT, '--designs', FIXTURES];

    // Act
    let status = 0;
    let stderr = '';
    try {
      execFileSync(process.execPath, args, { encoding: 'utf8', stdio: 'pipe' });
    } catch (error) {
      ({ status, stderr } = error as { status: number; stderr: string });
    }

    // Assert
    expect(status).toBe(2);
    expect(stderr).toContain('usage: node scripts/pen/where-drawn.mjs');
  });
});
