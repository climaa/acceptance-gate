import { describe, expect, it } from 'vitest';

import {
  DEFAULT_PRODUCT,
  StillsArgsError,
  laneCommands,
  laneEnv,
  outRootOf,
  parseStillsArgs,
} from '../scripts/stills-cli.mjs';

describe('pnpm manual:stills arguments', () => {
  it('takes the parent’s one product when none is named', () => {
    // Arrange
    const argv: string[] = [];

    // Act
    const args = parseStillsArgs(argv);

    // Assert
    expect(args).toEqual({ product: DEFAULT_PRODUCT });
  });

  it('reads every flag it knows, in any order', () => {
    // Arrange
    const argv = [
      '--tour',
      'start',
      '--port',
      '3299',
      '--out',
      '/tmp/s',
      '--product',
      'x',
    ];

    // Act
    const args = parseStillsArgs(argv);

    // Assert
    expect(args).toEqual({ product: 'x', tour: 'start', out: '/tmp/s', port: 3299 });
  });

  it('refuses a flag it does not know, with the usage', () => {
    // Arrange
    const argv = ['--theme', 'dark'];

    // Act
    const parse = () => parseStillsArgs(argv);

    // Assert
    expect(parse).toThrow(/^Unknown argument "--theme"\. Usage: pnpm manual:stills/);
  });

  it('refuses a flag with no value', () => {
    // Arrange
    const argv = ['--tour'];

    // Act
    const parse = () => parseStillsArgs(argv);

    // Assert
    expect(parse).toThrow(StillsArgsError);
  });

  it('refuses a flag whose value is the next flag', () => {
    // Arrange
    const argv = ['--tour', '--out', '/tmp'];

    // Act
    const parse = () => parseStillsArgs(argv);

    // Assert
    expect(parse).toThrow('--tour needs a value.');
  });

  it('refuses a flag given twice', () => {
    // Arrange
    const argv = ['--tour', 'a', '--tour', 'b'];

    // Act
    const parse = () => parseStillsArgs(argv);

    // Assert
    expect(parse).toThrow('--tour is given twice.');
  });

  it.each(['80', '70000', '3.5', 'abc'])('refuses the port %s', (port) => {
    // Arrange
    const argv = ['--port', port];

    // Act
    const parse = () => parseStillsArgs(argv);

    // Assert
    expect(parse).toThrow(`--port "${port}" is not a port between 1024 and 65535.`);
  });
});

describe('the run it starts', () => {
  it('hands the lane what to take, where to write it and from which commit', () => {
    // Arrange
    const args = { product: 'visual-diff', tour: 'start', port: 3299 };

    // Act
    const env = laneEnv(args, '/repo/apps/manual', 'c0ffee');

    // Assert
    expect(env).toEqual({
      STILLS_PRODUCT: 'visual-diff',
      STILLS_TOUR: 'start',
      STILLS_OUT: '/repo/apps/manual',
      STILLS_COMMIT: 'c0ffee',
      STILLS_PORT: '3299',
    });
  });

  it('sets no tour or port it was not given', () => {
    // Arrange
    const args = { product: 'visual-diff' };

    // Act
    const env = laneEnv(args, '/out', 'c');

    // Assert
    expect(Object.keys(env)).toEqual(['STILLS_PRODUCT', 'STILLS_OUT', 'STILLS_COMMIT']);
  });

  it('builds the console, then runs the docs config and no other', () => {
    // Arrange: nothing — the commands are fixed.

    // Act
    const commands = laneCommands();

    // Assert
    expect(commands.map((command) => command.join(' '))).toEqual([
      'turbo run build --filter=@gate/visual-diff-ui',
      '--filter @gate/e2e exec playwright test --config playwright.docs.config.ts',
    ]);
  });

  it('writes into the manual app when no --out is given', () => {
    // Arrange
    const args = {};

    // Act
    const root = outRootOf(args, '/repo/apps/manual', (path) => `/abs/${path}`);

    // Assert
    expect(root).toBe('/repo/apps/manual');
  });

  it('writes under --out, made absolute, when it is given', () => {
    // Arrange
    const args = { out: 'stills-run' };

    // Act
    const root = outRootOf(args, '/repo/apps/manual', (path) => `/abs/${path}`);

    // Assert
    expect(root).toBe('/abs/stills-run');
  });
});
