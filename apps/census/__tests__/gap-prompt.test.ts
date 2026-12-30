import { describe, expect, it } from 'vitest';

import { BOARD_CHECK } from '@/lib/gaps.ts';
import {
  coveragePrompt,
  crapPrompt,
  gapPrompt,
  listed,
  loadingPrompt,
  maintainabilityPrompt,
  mayShiftPrompt,
  metadataBasePrompt,
  metadataPrompt,
  targetPrompt,
} from '@/lib/gap-prompt.ts';

/**
 * What a gap row's copy button hands out: one `/sc:implement` sentence per gap
 * kind, naming the reader's own workspace path and the thing that is missing.
 */
describe('gapPrompt', () => {
  it('asks for a coverage run in an unmeasured workspace', () => {
    // Arrange & Act
    const prompt = gapPrompt(
      {
        kind: 'unmeasured-workspace',
        subject: 'packages/links',
        title: '@gate/links: measure coverage',
      },
      'packages/links',
    );

    // Assert
    expect(prompt).toBe(
      "/sc:implement measure coverage in packages/links: a vitest coverage run whose summary the census reads, beside the workspace's existing tests",
    );
  });

  it('asks for tests for an uncovered file, by its path in the repository', () => {
    // Arrange & Act
    const prompt = gapPrompt(
      {
        kind: 'uncovered-file',
        subject: '.storybook/ThemedDocsContainer.tsx',
        title: '@mape/storybook: .storybook/ThemedDocsContainer.tsx has no test',
      },
      'apps/storybook',
    );

    // Assert
    expect(prompt).toBe(
      '/sc:implement add tests for apps/storybook/.storybook/ThemedDocsContainer.tsx: AAA unit tests that cover its lines, without changing its behaviour',
    );
  });

  it('asks for each part an incomplete story lacks, in the order its title names them', () => {
    // Arrange & Act
    const prompt = gapPrompt(
      {
        kind: 'component-incomplete',
        subject: 'screens-blog-about--default',
        title: 'screens-blog-about--default: no tile, no baseline',
      },
      'apps/blog',
    );

    // Assert
    expect(prompt).toBe(
      '/sc:implement complete screens-blog-about--default in apps/blog: draw its tile on the design board, named by its variant key; have its baseline accepted through the accept-baselines workflow after a pixel review',
    );
  });

  it('asks for a story and its tile for a component no story renders', () => {
    // Arrange & Act
    const prompt = gapPrompt(
      { kind: 'story-missing', subject: 'Stack', title: '@gate/ui: Stack has no story' },
      'packages/ui',
    );

    // Assert
    expect(prompt).toBe(
      '/sc:implement add a story for Stack in packages/ui: one per variant, with its tile on the design board in the same PR',
    );
  });

  it("hands a route's missing loading state the routes card's own prompt", () => {
    // Arrange & Act
    const prompt = gapPrompt(
      {
        kind: 'route-state-missing',
        subject: '/[slug]:loading',
        title: '@gate/manual: /[slug] has no loading state',
      },
      'apps/manual',
    );

    // Assert
    expect(prompt).toBe(loadingPrompt('apps/manual', ['/[slug]']));
  });

  it("asks for a route's own not-found.tsx when that is what it lacks", () => {
    // Arrange & Act
    const prompt = gapPrompt(
      {
        kind: 'route-state-missing',
        subject: '/:not-found',
        title: '@gate/census: / has no not-found state',
      },
      'apps/census',
    );

    // Assert
    expect(prompt).toBe(
      "/sc:implement add an own not-found.tsx to apps/census for /: in the route's directory under app/, built from the design system's atoms; token-only styling, no mount animation",
    );
  });

  it("asks for the work each of a board's failing checks names", () => {
    // Arrange & Act
    const prompt = gapPrompt(
      {
        kind: 'board-incomplete',
        subject: '04-templates',
        title: `@gate/ui: 04-templates ${BOARD_CHECK.png}, ${BOARD_CHECK.console}`,
      },
      'packages/ui',
    );

    // Assert
    expect(prompt).toBe(
      '/sc:implement complete the design board 04-templates in packages/ui: export its PNG into designs/exports/; list it in visual-diff.config.json so the console opens it',
    );
  });

  it('asks to make a screenshot and its tile draw the same state, on its board', () => {
    // Arrange
    const gap = {
      kind: 'tile-mismatch',
      subject: 'screens__mobile__light__screens-visual-diff-ui-comparison--sample',
      title:
        'screens__mobile__light__screens-visual-diff-ui-comparison--sample: 77.2 % from its tile on 05-screens-visual-diff-ui-1',
    };

    // Act
    const prompt = gapPrompt(gap, 'apps/visual-diff-ui');

    // Assert
    expect(prompt).toBe(
      '/sc:implement make the screenshot screens__mobile__light__screens-visual-diff-ui-comparison--sample and its tile on designs/05-screens-visual-diff-ui-1.pen draw the same state in apps/visual-diff-ui: read the two side by side with the pixel-perfect-session skill on that variant key, then fix the story when it renders another state, or redraw the tile per designs/STANDARD.md when the board drew another; a new baseline is accepted only after a pixel review',
    );
  });

  it('asks for a drafted scenario and stops for review of the .feature', () => {
    // Arrange & Act
    const prompt = gapPrompt(
      {
        kind: 'app-unvisited',
        subject: 'apps/manual',
        title: '@gate/manual: no acceptance scenario',
      },
      'apps/manual',
    );

    // Assert
    expect(prompt).toBe(
      "/sc:implement add one acceptance scenario for apps/manual in apps/e2e/features/acceptance, with its steps and the raised scenario count in the same PR, and name it in the PR's body",
    );
  });

  it('asks to bring a function over the ceiling under it, by its file in the repository', () => {
    // Arrange & Act
    const prompt = gapPrompt(
      {
        kind: 'over-ceiling',
        subject: 'src/app/page.tsx:Page',
        title: 'web: src/app/page.tsx Page is over the complexity ceiling (34)',
      },
      'apps/web',
    );

    // Assert
    expect(prompt).toBe(
      '/sc:implement bring Page in apps/web/src/app/page.tsx under the cognitive complexity ceiling of 20: extract helpers, without changing its behaviour',
    );
  });

  it('asks to delete a dead file once nothing loads it by name', () => {
    // Arrange & Act
    const prompt = gapPrompt(
      {
        kind: 'dead-file',
        subject: 'src/lib/old.ts',
        title: 'web: src/lib/old.ts is never imported',
      },
      'apps/web',
    );

    // Assert
    expect(prompt).toBe(
      '/sc:implement delete apps/web/src/lib/old.ts: nothing imports it; first check that no script, config or entry point loads it by name',
    );
  });

  it('asks to remove an unused dependency from the package.json declaring it', () => {
    // Arrange & Act
    const prompt = gapPrompt(
      {
        kind: 'unused-dependency',
        subject: 'package.json:@scope/lodash',
        title: 'web: @scope/lodash is declared and never imported',
      },
      'apps/web',
    );

    // Assert
    expect(prompt).toBe(
      '/sc:implement remove @scope/lodash from apps/web/package.json: nothing imports it; first check that no script or config runs it by name',
    );
  });

  it('asks to extract a duplicate block, at its first instance', () => {
    // Arrange & Act
    const prompt = gapPrompt(
      {
        kind: 'duplicate-block',
        subject: 'src/a.ts:10',
        title: 'web: 3 copies of 41 lines, first at src/a.ts:10',
      },
      'apps/web',
    );

    // Assert
    expect(prompt).toBe(
      '/sc:implement extract the block duplicated at apps/web/src/a.ts:10 (3 copies of 41 lines) into one shared function every copy calls, without changing their behaviour',
    );
  });

  it('asks to break an import cycle, naming each of its files', () => {
    // Arrange & Act
    const prompt = gapPrompt(
      {
        kind: 'cycle',
        subject: 'src/a.ts>src/b.ts',
        title: 'web: import cycle src/a.ts > src/b.ts',
      },
      'apps/web',
    );

    // Assert
    expect(prompt).toBe(
      '/sc:implement break the import cycle apps/web/src/a.ts > apps/web/src/b.ts: move what they share into a module none of them imports back, without changing their behaviour',
    );
  });

  it('asks for an acceptance suite and stops for review of its first .feature', () => {
    // Arrange & Act
    const prompt = gapPrompt(
      {
        kind: 'acceptance-missing',
        subject: 'apps/web',
        title: 'web: no acceptance suite',
      },
      'apps/web',
    );

    // Assert
    expect(prompt).toBe(
      "/sc:implement set up an acceptance suite that visits apps/web: write its first scenario as a .feature, with its steps in the same PR, and name it in the PR's body",
    );
  });

  it('names a file in a workspace at the root by its own path', () => {
    // Arrange & Act
    const prompt = gapPrompt(
      {
        kind: 'dead-file',
        subject: 'lib/old.ts',
        title: 'landing: lib/old.ts is never imported',
      },
      '.',
    );

    // Assert
    expect(prompt).toBe(
      '/sc:implement delete lib/old.ts: nothing imports it; first check that no script, config or entry point loads it by name',
    );
  });

  it('still names the gap for a kind it does not know', () => {
    // Arrange & Act
    const prompt = gapPrompt(
      { kind: 'something-new', subject: 'x', title: '@gate/x: something new' },
      'packages/x',
    );

    // Assert
    expect(prompt).toBe(
      '/sc:implement close the census gap "@gate/x: something new" (something-new) in packages/x',
    );
  });
});

describe('listed', () => {
  it('joins one, two and three names as prose', () => {
    // Act & Assert
    expect([listed(['/']), listed(['/', '/a']), listed(['/', '/a', '/b'])]).toEqual([
      '/',
      '/ and /a',
      '/, /a and /b',
    ]);
  });
});

/** What a file's Coverage pill copies: `/sc:test` on that file, by its path in the repository. */
describe('coveragePrompt', () => {
  it('names the file under its workspace path', () => {
    // Arrange & Act
    const prompt = coveragePrompt('packages/logger', 'src/bugsink.ts');

    // Assert
    expect(prompt).toBe('/sc:test packages/logger/src/bugsink.ts --type unit --coverage');
  });

  it('adds nothing for a workspace at the repository root', () => {
    // Arrange & Act
    const prompt = coveragePrompt('.', 'scripts/gate.mjs');

    // Assert
    expect(prompt).toBe('/sc:test scripts/gate.mjs --type unit --coverage');
  });
});

/** What a file's Maintainability pill copies: `/sc:analyze` on that file, by its path in the repository. */
describe('maintainabilityPrompt', () => {
  it('names the file under its workspace path, with a deep quality focus', () => {
    // Arrange & Act
    const prompt = maintainabilityPrompt('packages/logger', 'src/bugsink.ts');

    // Assert
    expect(prompt).toBe(
      '/sc:analyze packages/logger/src/bugsink.ts --focus quality --depth deep',
    );
  });

  it('adds nothing for a workspace at the repository root', () => {
    // Arrange & Act
    const prompt = maintainabilityPrompt('.', 'scripts/gate.mjs');

    // Assert
    expect(prompt).toBe('/sc:analyze scripts/gate.mjs --focus quality --depth deep');
  });
});

/** What a file's CRAP pill copies: `/sc:improve` on that file, keeping its behaviour. */
describe('crapPrompt', () => {
  it('names the file under its workspace path, as a safe maintainability pass', () => {
    // Arrange & Act
    const prompt = crapPrompt('packages/logger', 'src/bugsink.ts');

    // Assert
    expect(prompt).toBe(
      '/sc:improve packages/logger/src/bugsink.ts --type maintainability --safe',
    );
  });

  it('adds nothing for a workspace at the repository root', () => {
    // Arrange & Act
    const prompt = crapPrompt('.', 'scripts/gate.mjs');

    // Assert
    expect(prompt).toBe('/sc:improve scripts/gate.mjs --type maintainability --safe');
  });
});

/** What a line that may shift the page copies: one command per cause, never a verdict. */
describe('mayShiftPrompt', () => {
  it('asks for an image’s size, once CSS is known not to give it', () => {
    // Arrange
    const row = {
      file: 'content/posts/glitchtip.mdx',
      line: 39,
      cause: 'image-without-size',
    } as const;

    // Act
    const prompt = mayShiftPrompt('apps/blog', row);

    // Assert
    expect(prompt).toBe(
      '/sc:improve apps/blog/content/posts/glitchtip.mdx --type performance --safe the <img> at line 39 may shift the page when it arrives, since it does not state both width and height: first check whether CSS already gives it its size, and only if it does not, reserve its space with the width and height of the image, keeping its proportions where CSS caps its width',
    );
  });

  it('asks for a fallback of the content’s size, in a workspace at the repository root', () => {
    // Arrange
    const row = {
      file: 'app/layout.tsx',
      line: 120,
      cause: 'suspense-without-fallback',
    } as const;

    // Act
    const prompt = mayShiftPrompt('.', row);

    // Assert
    expect(prompt).toBe(
      "/sc:improve app/layout.tsx --type performance --safe the <Suspense> at line 120 may shift the page when its content arrives, since its fallback draws nothing: first check whether CSS already holds that space or the content takes none, and only if neither is so, reserve it with a fallback of the content's size",
    );
  });
});

/** What a refactor target row copies: a SuperClaude command from fallow's whole recommendation. */
describe('targetPrompt', () => {
  it.each([
    [
      'Remove 2 unused exports to reduce surface area (50% dead)',
      '/sc:cleanup apps/census/components/HomeScreen.tsx --type code --safe remove its 2 unused exports: nothing imports them; first check that no script or config uses them by name',
    ],
    [
      'Remove 1 unused export to reduce surface area (25% dead)',
      '/sc:cleanup apps/census/components/HomeScreen.tsx --type code --safe remove its unused export: nothing imports it; first check that no script or config uses it by name',
    ],
    [
      'Changes with globals.css in 21 commits (59% coupling) without an import, make the dependency explicit or move the shared logic into one module',
      '/sc:improve apps/census/components/HomeScreen.tsx --type maintainability --safe it changed with a file named globals.css in 21 commits (59%) without importing it: make the dependency explicit or move the shared logic into one module, without changing behaviour',
    ],
    [
      'Split high-impact file (412 LOC), 5 dependents amplify every change',
      '/sc:improve apps/census/components/HomeScreen.tsx --type maintainability --safe split its 412 lines into smaller modules (5 dependents amplify every change), keeping its exports and behaviour',
    ],
    [
      '3 complex functions lack test coverage path, add tests before modifying',
      '/sc:test apps/census/components/HomeScreen.tsx --type unit --coverage',
    ],
    [
      'Break the cycle',
      '/sc:improve apps/census/components/HomeScreen.tsx --safe Break the cycle',
    ],
  ])('reads %j', (recommendation, expected) => {
    // Arrange
    const file = 'apps/census/components/HomeScreen.tsx';

    // Act
    const prompt = targetPrompt(file, recommendation);

    // Assert
    expect(prompt).toBe(expected);
  });

  it("hands out the Maintainability pill's analysis without a recommendation", () => {
    // Arrange & Act
    const prompt = targetPrompt('lib/home.ts', undefined);

    // Assert
    expect(prompt).toBe('/sc:analyze lib/home.ts --focus quality --depth deep');
  });
});

describe('the metadata prompts', () => {
  it.each([
    [
      'metadata-missing',
      '/privacy',
      '/sc:implement give /privacy in apps/web metadata of its own: export metadata from',
    ],
    [
      'metadata-base-missing',
      'app/layout.tsx',
      '/sc:implement set metadataBase in apps/web/app/layout.tsx: the app',
    ],
  ] as const)('ask, for %s, for what is missing and where', (kind, subject, start) => {
    // Arrange & Act
    const prompt = gapPrompt({ kind, subject, title: 'x' }, 'apps/web');

    // Assert
    expect(prompt.startsWith(start)).toBe(true);
  });

  it('say where an app meant to have no metadataBase is listed', () => {
    // Arrange & Act
    const prompt = metadataBasePrompt('apps/web', 'app/layout.tsx');

    // Assert
    expect(prompt).toContain(
      'list apps/web in noMetadataBase in census.config.json, with the reason',
    );
  });

  it('name every route of a group', () => {
    // Arrange & Act
    const prompt = metadataPrompt('apps/web', ['/a', '/b']);

    // Assert
    expect(prompt).toContain('give /a and /b in apps/web metadata of their own');
  });
});
