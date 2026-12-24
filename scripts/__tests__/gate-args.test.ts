import { describe, expect, it } from 'vitest';

// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import { parseArgs } from '../gate/args.mjs';
// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import { TIERS } from '../gate/project.mjs';

/**
 * What `pnpm gate`'s arguments ask for. A tier nobody defined is a problem to
 * refuse, never a run: `--tier ful` used to run the fast checks and leave a
 * receipt no `--verify` could read.
 */
describe('parseArgs', () => {
  it('asks for a fast run that waits, given nothing', () => {
    // Arrange & Act
    const args = parseArgs([]);

    // Assert
    expect(args).toEqual({
      list: false,
      wait: true,
      verify: undefined,
      at: undefined,
      tier: 'fast',
      demanded: undefined,
      problem: undefined,
    });
  });

  it.each(TIERS as string[])('takes the %s tier', (tier) => {
    // Arrange & Act
    const args = parseArgs(['--tier', tier]);

    // Assert
    expect(args).toMatchObject({ tier, demanded: tier, problem: undefined });
  });

  it('names a tier that does not exist as the problem', () => {
    // Arrange & Act
    const args = parseArgs(['--tier', 'ful']);

    // Assert
    expect(args.problem).toMatch(/^--tier ful is not a tier; it is fast.* or full$/);
  });

  it.each([
    { argv: ['--verify'], ref: 'HEAD' },
    { argv: ['--verify', '--tier', 'full'], ref: 'HEAD' },
    { argv: ['--verify', 'origin/main'], ref: 'origin/main' },
  ])('verifies $ref for $argv', ({ argv, ref }) => {
    // Arrange & Act
    const args = parseArgs(argv);

    // Assert
    expect(args.verify).toBe(ref);
  });
});
