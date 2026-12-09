import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  portFrom,
  serveStorybook,
  STORYBOOK_STATIC,
} from '../scripts/serve-storybook.mjs';

describe('portFrom', () => {
  it.each([
    ['3204', 3204],
    ['1', 1],
    ['65535', 65535],
  ])('reads %s as port %d', (arg, port) => {
    // Arrange & Act & Assert
    expect(portFrom(arg)).toBe(port);
  });

  it.each([[undefined], [''], ['0'], ['-1'], ['65536'], ['3204.5'], ['abc']])(
    'refuses %s',
    (arg) => {
      // Arrange & Act & Assert
      expect(portFrom(arg)).toBeNull();
    },
  );
});

describe('STORYBOOK_STATIC', () => {
  it("is the storybook app's build directory", () => {
    // Arrange & Act & Assert
    expect(
      path.relative(path.join(import.meta.dirname, '..', '..'), STORYBOOK_STATIC),
    ).toBe(path.join('storybook', 'storybook-static'));
  });
});

describe('serveStorybook', () => {
  let root: string;

  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'serve-storybook-'));
    await writeFile(path.join(root, 'index.json'), '{"v":5}');
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('serves the build on the port it is given', async () => {
    // Arrange: a port known to be free, freed again
    const probe = await serveStorybook(0, root);
    const { port } = probe;
    await probe.close();

    // Act
    const server = await serveStorybook(port, root);
    const response = await fetch(`http://127.0.0.1:${port}/index.json`);

    // Assert
    expect(server.port).toBe(port);
    expect(await response.text()).toBe('{"v":5}');

    await server.close();
  });
});
