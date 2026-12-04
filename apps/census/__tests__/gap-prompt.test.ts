import { describe, expect, it } from 'vitest';

import { BOARD_CHECK } from '@/lib/gaps.ts';
import { gapPrompt, listed, loadingPrompt } from '@/lib/gap-prompt.ts';

/**
 * What a gap row's copy button hands out: one `/sc:implement` sentence per gap
 * kind, naming the reader's own workspace path and the thing that is missing.
 */
describe('gapPrompt', () => {
  it('asks for a coverage run in an unmeasured workspace', () => {
    const prompt = gapPrompt(
      {
        kind: 'unmeasured-workspace',
        subject: 'packages/links',
        title: '@gate/links: measure coverage',
      },
      'packages/links',
    );

    expect(prompt).toBe(
      "/sc:implement measure coverage in packages/links: a vitest coverage run whose summary the census reads, beside the workspace's existing tests",
    );
  });

  it('asks for tests for an uncovered file, by its path in the repository', () => {
    const prompt = gapPrompt(
      {
        kind: 'uncovered-file',
        subject: '.storybook/ThemedDocsContainer.tsx',
        title: '@mape/storybook: .storybook/ThemedDocsContainer.tsx has no test',
      },
      'apps/storybook',
    );

    expect(prompt).toBe(
      '/sc:implement add tests for apps/storybook/.storybook/ThemedDocsContainer.tsx: AAA unit tests that cover its lines, without changing its behaviour',
    );
  });

  it('asks for each part an incomplete story lacks, in the order its title names them', () => {
    const prompt = gapPrompt(
      {
        kind: 'component-incomplete',
        subject: 'screens-blog-about--default',
        title: 'screens-blog-about--default: no tile, no baseline',
      },
      'apps/blog',
    );

    expect(prompt).toBe(
      '/sc:implement complete screens-blog-about--default in apps/blog: draw its tile on the design board, named by its variant key; have its baseline accepted through the accept-baselines workflow after a pixel review',
    );
  });

  it('asks for a story and its tile for a component no story renders', () => {
    const prompt = gapPrompt(
      { kind: 'story-missing', subject: 'Stack', title: '@gate/ui: Stack has no story' },
      'packages/ui',
    );

    expect(prompt).toBe(
      '/sc:implement add a story for Stack in packages/ui: one per variant, with its tile on the design board in the same PR',
    );
  });

  it("hands a route's missing loading state the routes card's own prompt", () => {
    const prompt = gapPrompt(
      {
        kind: 'route-state-missing',
        subject: '/[slug]:loading',
        title: '@gate/manual: /[slug] has no loading state',
      },
      'apps/manual',
    );

    expect(prompt).toBe(loadingPrompt('apps/manual', ['/[slug]']));
  });

  it("asks for a route's own not-found.tsx when that is what it lacks", () => {
    const prompt = gapPrompt(
      {
        kind: 'route-state-missing',
        subject: '/:not-found',
        title: '@gate/census: / has no not-found state',
      },
      'apps/census',
    );

    expect(prompt).toBe(
      "/sc:implement add an own not-found.tsx to apps/census for /: in the route's directory under app/, built from the design system's atoms; token-only styling, no mount animation",
    );
  });

  it("asks for the work each of a board's failing checks names", () => {
    const prompt = gapPrompt(
      {
        kind: 'board-incomplete',
        subject: '04-templates',
        title: `@gate/ui: 04-templates ${BOARD_CHECK.png}, ${BOARD_CHECK.console}`,
      },
      'packages/ui',
    );

    expect(prompt).toBe(
      '/sc:implement complete the design board 04-templates in packages/ui: export its PNG into designs/exports/; list it in visual-diff.config.json so the console opens it',
    );
  });

  it('asks for a drafted scenario and stops for review of the .feature', () => {
    const prompt = gapPrompt(
      {
        kind: 'app-unvisited',
        subject: 'apps/manual',
        title: '@gate/manual: no acceptance scenario',
      },
      'apps/manual',
    );

    expect(prompt).toBe(
      '/sc:implement draft one acceptance scenario for apps/manual in apps/e2e/features/acceptance: stop for owner review of the .feature before writing any step',
    );
  });

  it('still names the gap for a kind it does not know', () => {
    const prompt = gapPrompt(
      { kind: 'something-new', subject: 'x', title: '@gate/x: something new' },
      'packages/x',
    );

    expect(prompt).toBe(
      '/sc:implement close the census gap "@gate/x: something new" (something-new) in packages/x',
    );
  });
});

describe('listed', () => {
  it('joins one, two and three names as prose', () => {
    expect([listed(['/']), listed(['/', '/a']), listed(['/', '/a', '/b'])]).toEqual([
      '/',
      '/ and /a',
      '/, /a and /b',
    ]);
  });
});
