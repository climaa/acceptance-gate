// Every literal below is imported: the toolbar and the capture matrix are the same
// numbers, named once in policy. The bug this shape forbids is a quiet one — name
// the global `theme` here while the capture URL sets `colorScheme` and every dark
// shot renders light, landing as baselines that differ from nothing forever.
//
// Policy is a JSDoc-typed `.mjs` — it is loaded by ESLint and by the capture CLI as
// well as through Vite here — which is what `allowJs` in this app's tsconfig is for.
import {
  CAPTURE_TARGET,
  COLOR_SCHEME_GLOBAL,
  LOCALE_GLOBAL,
  CAPTURE_THEMES,
  VIEWPORTS,
} from '@gate/visual-diff/policy';
import type { Decorator, Preview } from '@storybook/nextjs-vite';

import { applyColorScheme, UNSET_THEME } from './color-scheme';
import { applyLocale } from './locale';
import { renderOnlySource } from './story-source';
import { ThemedDocsContainer } from './ThemedDocsContainer';

/** `data-theme` on `<html>`, never the OS colour-scheme media query: a media query
 *  cannot be set from a capture URL, so a differ driving it would be blind to one
 *  whole half of the matrix. Only reaches stories — see ThemedDocsContainer for why
 *  a pure-MDX docs page needs its own hook into the same global. */
const withColorScheme: Decorator = (Story, { globals }) => {
  applyColorScheme(globals[COLOR_SCHEME_GLOBAL] ?? UNSET_THEME);

  return Story();
};

/** `lang` on `<html>` for a story captured on the locale axis. The global is only
 *  ever set by the capture URL of a listed story, so every other render leaves the
 *  attribute as the page shipped it. */
const withLocale: Decorator = (Story, { globals }) => {
  applyLocale(globals[LOCALE_GLOBAL]);

  return Story();
};

/** The differ shoots this element, so whatever the canvas puts around a story —
 *  padding, a layout of its own — is inside every baseline. Left as Storybook styles
 *  it, a component that grows shifts the pixels below it and churns baselines for
 *  stories that did not change. */
const withFlatRoot: Decorator = (Story) => {
  // Absent on a docs page, and on the first render before the canvas has mounted.
  const root = document.querySelector<HTMLElement>(CAPTURE_TARGET);

  if (root) {
    root.style.display = 'block';
    root.style.padding = '0';
  }

  return Story();
};

/** One toolbar entry per captured viewport, keyed by the policy name, so a viewport
 *  added there shows up here with no second edit. No initial value: the differ sizes
 *  its own browser, and pinning one would letterbox every story for a reader who
 *  only wanted to browse. */
const viewportOptions = Object.fromEntries(
  Object.entries(VIEWPORTS).map(([name, { width, height }]) => [
    name,
    { name, styles: { width: `${width}px`, height: `${height}px` } },
  ]),
);

/** What a repository's `preview.tsx` states: the two fields Storybook reads off its
 *  source, required so neither is forgotten, and whatever else is its own. */
export type OwnPreview = Preview & {
  tags: string[];
  parameters: { options: { storySort: { order: unknown[] } } };
};

/**
 * The `preview.tsx` every repository of the family shares, with `own` laid over it.
 *
 * A repository's `preview.tsx` calls this with an object literal and writes its tags
 * and its sidebar order in it. Storybook reads both off that file's source without
 * running it: an order imported from here fails the index, and tags set here are
 * dropped from it in silence, taking every generated docs page with them
 * (`checks/docs.ts` holds both). The stylesheet is imported there too: it is the
 * repository's own.
 */
export function storybookPreview(own: OwnPreview): Preview {
  return {
    ...own,
    // A global rather than a parameter: only a global can be set from the capture URL,
    // which is what keeps the differ thin.
    globalTypes: {
      [COLOR_SCHEME_GLOBAL]: {
        description: 'Theme the story renders in',
        toolbar: {
          title: 'Theme',
          icon: 'contrast',
          items: [...CAPTURE_THEMES],
          // Reads the theme on screen back into the toolbar: the one thing a reader
          // has to be able to check by eye is which half of the matrix they are
          // looking at.
          dynamicTitle: true,
        },
      },
      // Declared so a capture URL may set it — Storybook drops a URL global it has no
      // type for — but with no toolbar and no initial value: an unset global changes
      // no render. A repository with translated UI lays its own over it.
      [LOCALE_GLOBAL]: {
        description: 'Locale a listed story renders in',
      },
      ...own.globalTypes,
    },
    initialGlobals: { [COLOR_SCHEME_GLOBAL]: UNSET_THEME, ...own.initialGlobals },
    parameters: {
      // Every Docs page under src/docs is pure MDX with no <Story>/<Canvas> embed, so
      // withColorScheme above never runs for one — this is the other half of the fix.
      // "Show code" on a render-only story is its JSX, not the CSF object around it.
      docs: {
        container: ThemedDocsContainer,
        source: { transform: renderOnlySource },
      },
      viewport: { options: viewportOptions },
      ...own.parameters,
    },
    decorators: [
      withColorScheme,
      withLocale,
      withFlatRoot,
      ...[own.decorators ?? []].flat(),
    ],
  };
}
