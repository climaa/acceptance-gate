// @vitest-environment jsdom
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';

import { RefactorTargets } from '@/components/RefactorTargets';
import type { TargetView } from '@/lib/targets.ts';
import { clipboardHarness } from './clipboard-harness';

/** A refactor target row ends in the copy button its gap rows carry, named for the target. */
describe('RefactorTargets', () => {
  const { render, find } = clipboardHarness();

  const target: TargetView = {
    path: 'apps/census/lib/home.ts',
    href: 'https://github.com/climaa/acceptance-gate/blob/abc123/apps/census/lib/home.ts',
    action: 'make a hidden coupling explicit',
    effort: 'high',
    priority: 30.4,
    prompt: '/sc:improve apps/census/lib/home.ts --type maintainability --safe',
  };

  it("names each row's button for its SuperClaude prompt and keeps its status out of sight", () => {
    // Arrange & Act
    render(createElement(RefactorTargets, { targets: [target], count: 1 }));

    // Assert
    const button = find('.census-target button');
    expect(button?.getAttribute('aria-label')).toBe(
      'Copy SuperClaude prompt for apps/census/lib/home.ts',
    );
    expect(find('.census-target [role="status"]')?.className).toBe('ds-visually-hidden');
  });
});
