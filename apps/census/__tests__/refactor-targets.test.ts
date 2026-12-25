// @vitest-environment jsdom
import { act, createElement } from 'react';
import { describe, expect, it } from 'vitest';

import { RefactorTargets } from '@/components/RefactorTargets';
import type { AcceptedView, TargetView } from '@/lib/targets.ts';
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

  const accepted: AcceptedView[] = [
    {
      files: [
        { path: 'apps/web/a.ts', href: 'https://github.com/a' },
        { path: 'scripts/b.mjs', href: 'https://github.com/b' },
      ],
      reason: 'One release bumps both.',
    },
  ];
  const toggle = () => find('.census-accepted__toggle');
  const panel = () => find('.census-accepted');

  it('draws no archive button and no panel when no coupling is accepted', () => {
    // Arrange & Act
    render(createElement(RefactorTargets, { targets: [target], count: 1 }));

    // Assert
    expect([toggle(), panel()]).toEqual([null, null]);
  });

  it('keeps the accepted couplings hidden behind a button that names how many there are', () => {
    // Arrange & Act
    render(createElement(RefactorTargets, { targets: [target], count: 1, accepted }));

    // Assert
    expect(toggle()?.getAttribute('aria-label')).toBe('1 accepted coupling');
    expect(toggle()?.getAttribute('aria-expanded')).toBe('false');
    expect(toggle()?.getAttribute('aria-controls')).toBe(panel()?.id);
    expect(panel()?.hidden).toBe(true);
  });

  it('shows each pair with its reason once the button is pressed', () => {
    // Arrange
    render(createElement(RefactorTargets, { targets: [target], count: 1, accepted }));

    // Act
    act(() => toggle()?.click());

    // Assert
    expect(toggle()?.getAttribute('aria-expanded')).toBe('true');
    expect(panel()?.hidden).toBe(false);
    expect(find('.census-accepted__pair')?.textContent).toBe(
      'apps/web/a.tsscripts/b.mjsOne release bumps both.',
    );
  });

  it('hides them again on a second press', () => {
    // Arrange
    render(
      createElement(RefactorTargets, {
        targets: [target],
        count: 1,
        accepted,
        acceptedOpen: true,
      }),
    );

    // Act
    act(() => toggle()?.click());

    // Assert
    expect(panel()?.hidden).toBe(true);
  });

  it('still offers them when accepting them left no target', () => {
    // Arrange & Act
    render(createElement(RefactorTargets, { targets: [], count: 0, accepted }));

    // Assert
    expect(find('.census-targets')).toBeNull();
    expect(find('.census-caption')?.textContent).toBe('not counted above');
    expect(toggle()).not.toBeNull();
  });
});
