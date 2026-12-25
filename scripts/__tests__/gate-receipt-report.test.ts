import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const found = vi.hoisted(() => ({ receipt: null as null | Record<string, string> }));

vi.mock('../gate/receipt.mjs', () => ({
  findReceipt: () => found.receipt,
  treeOf: () => 'f'.repeat(40),
}));

vi.mock('../gate/project.mjs', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  TIERS: ['fast', 'release', 'full'],
}));

vi.mock('../gate/manifest.mjs', () => {
  const lint = { name: 'lint' };
  const shots = { name: 'shots' };
  const bench = { name: 'bench' };
  const byTier: Record<string, object[]> = {
    fast: [lint],
    release: [lint, shots],
    full: [lint, shots, bench],
  };

  return { checksFor: (tier: string) => byTier[tier] };
});

// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import { reportReceipt } from '../gate/receipt-report.mjs';

/** `pnpm gate --verify`, over three tiers: a stronger receipt answers for a weaker
 *  tier, and a weaker one says which checks never ran. */
describe('reportReceipt', () => {
  let out: string;

  beforeEach(() => {
    out = '';
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      out += String(chunk);
      return true;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('says so when no receipt speaks for the tree', () => {
    // Arrange
    found.receipt = null;

    // Act
    const answers = reportReceipt('main', undefined);

    // Assert
    expect(answers).toBe(false);
    expect(out).toContain('✗ no receipt for main (tree ffffffffffff)');
  });

  it.each(['fast', 'release', undefined])('takes a release receipt for %s', (tier) => {
    // Arrange
    found.receipt = { sha: 'abcdef0123', at: 'then', tier: 'release' };

    // Act
    const answers = reportReceipt('main', tier);

    // Assert
    expect(answers).toBe(true);
    expect(out).toBe('✓ main verified (release) — receipt on abcdef0, then\n');
  });

  it('names the checks a weaker receipt never ran', () => {
    // Arrange
    found.receipt = { sha: 'abcdef0123', at: 'then', tier: 'fast' };

    // Act
    const answers = reportReceipt('main', 'full');

    // Assert
    expect(answers).toBe(false);
    expect(out).toContain('✗ main verified at the fast tier, not full');
    expect(out).toContain('shots, bench never ran for this tree');
    expect(out).toContain('`pnpm gate --tier full` writes the stronger receipt');
  });
});
