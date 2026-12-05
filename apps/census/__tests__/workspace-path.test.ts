import { describe, expect, it } from 'vitest';

import { holds } from '@/lib/workspace-path.ts';

/** A path belongs to a workspace by prefix; the root workspace, `.`, holds them all. */
describe('holds', () => {
  it('holds a path under the workspace folder', () => {
    const held = holds('packages/ui', 'packages/ui/src/Badge.tsx');

    expect(held).toBe(true);
  });

  it('does not hold a sibling that only shares the prefix', () => {
    const held = holds('packages/ui', 'packages/ui-kit/src/Badge.tsx');

    expect(held).toBe(false);
  });

  it('holds every path in the root workspace of a single-package repository', () => {
    const held = holds('.', 'src/app/page.tsx');

    expect(held).toBe(true);
  });
});
