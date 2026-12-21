// The sandbox image's Node against the one `.nvmrc` declares. The gate refuses to
// run on another major.minor (scripts/gate/node-version.mjs), so an image on a
// floating `node:22` tag refuses every `pnpm gate` an agent runs, from the day the
// tag moves to a new minor.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { ROOT } from './helpers';

describe('the sandbox image and .nvmrc', () => {
  it('builds on the exact Node .nvmrc declares', () => {
    // Arrange
    const dockerfile = fs.readFileSync(
      path.join(ROOT, '.sandcastle', 'Dockerfile'),
      'utf8',
    );
    const declared = fs.readFileSync(path.join(ROOT, '.nvmrc'), 'utf8').trim();

    // Act
    const base = /^FROM node:(\S+)-bookworm$/m.exec(dockerfile)?.[1];

    // Assert
    expect(base).toBe(declared);
  });
});
