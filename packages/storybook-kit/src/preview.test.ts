// @vitest-environment jsdom
//
// jsdom rather than the suite's node default: both decorators exist to write to
// the DOM — `data-theme` on <html>, the reset on the capture target — and a stub
// of `dataset` would only assert against the stub. No story renders here; the
// decorators are handed a story that returns a sentinel.
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  CAPTURE_TARGET,
  COLOR_SCHEME_GLOBAL,
  LOCALE_GLOBAL,
  CAPTURE_THEMES,
  THEMES,
  VIEWPORTS,
} from '@gate/visual-diff/policy';
import { beforeEach, describe, expect, it } from 'vitest';
import { storybookPreview, type OwnPreview } from './preview';

const OWN: OwnPreview = {
  tags: ['autodocs'],
  parameters: { options: { storySort: { order: ['Docs', 'Atoms'] } } },
};

const preview = storybookPreview(OWN);

/**
 * The preview is the policy consumer, so every case here pins one of its
 * settings to the policy module rather than to a value written down twice. The
 * failure this guards is specific and silent: name the global `theme` in the
 * toolbar while the capture URL sets `colorScheme` and every dark shot renders
 * light, which lands as byte-identical baselines that look like a passing gate.
 */

const source = fs.readFileSync(path.join(import.meta.dirname, 'preview.tsx'), 'utf8');

const STORY = Symbol('story');

/** The decorator signature, narrowed to what these cases supply: Storybook's own
 *  `StoryContext` carries thirty fields none of this reads. */
type PreviewDecorator = (
  story: () => symbol,
  context: { globals: Record<string, string> },
) => unknown;

const decorators = (preview.decorators ?? []) as unknown as PreviewDecorator[];

const globalTypes = (preview.globalTypes ?? {}) as Record<
  string,
  { toolbar?: { items?: readonly string[] } }
>;

const initialGlobals = (preview.initialGlobals ?? {}) as Record<string, string>;

const viewportOptions = (preview.parameters?.viewport?.options ?? {}) as Record<
  string,
  { styles: { width: string; height: string } }
>;

/** The theme the toolbar starts on — the one `tokens.css` renders with no
 *  `data-theme` attribute present at all. */
const initialTheme = initialGlobals[COLOR_SCHEME_GLOBAL] as string;

/** Any theme that is not the initial one — the attribute has to be written for
 *  these and removed again on the way back. */
const otherTheme = THEMES.find((theme) => theme !== initialTheme) as string;

/** Runs every decorator over one story, once per render. They are called side by
 *  side rather than nested: each writes to a different part of the DOM, so the
 *  order Storybook composes them in cannot change what lands. */
const renderWith = (globals: Record<string, string>) => {
  for (const decorate of decorators) decorate(() => STORY, { globals });
};

beforeEach(() => {
  delete document.documentElement.dataset.theme;
  document.documentElement.removeAttribute('lang');
  document.body.innerHTML = '';
});

describe('the colorScheme global', () => {
  it('is keyed by the name policy hands both consumers', () => {
    // Arrange & Act
    const names = Object.keys(globalTypes);

    // Assert
    expect(names).toContain(COLOR_SCHEME_GLOBAL);
  });

  it('is a global rather than a parameter, so the capture URL can drive it', () => {
    // Arrange & Act
    const parameterNames = Object.keys(preview.parameters ?? {});

    // Assert
    expect(parameterNames).not.toContain(COLOR_SCHEME_GLOBAL);
  });

  it('offers exactly the themes a capture can ask for', () => {
    // Arrange & Act
    const items = globalTypes[COLOR_SCHEME_GLOBAL]?.toolbar?.items;

    // Assert
    expect(items).toEqual([...CAPTURE_THEMES]);
  });

  it('starts on a theme policy knows', () => {
    // Arrange & Act
    const start = initialGlobals[COLOR_SCHEME_GLOBAL];

    // Assert
    expect(THEMES).toContain(start);
  });
});

describe('the locale global', () => {
  it('is keyed by the name policy hands the capture URL', () => {
    // Arrange & Act
    const names = Object.keys(globalTypes);

    // Assert
    expect(names).toContain(LOCALE_GLOBAL);
  });

  it('starts unset, so a story nobody listed renders as it did before the axis', () => {
    // Arrange & Act
    const start = initialGlobals[LOCALE_GLOBAL];

    // Assert
    expect(start).toBeUndefined();
  });
});

describe('the locale decorator', () => {
  it('reaches <html> as lang', () => {
    // Arrange & Act
    renderWith({ [LOCALE_GLOBAL]: 'es' });

    // Assert
    expect(document.documentElement.getAttribute('lang')).toBe('es');
  });

  it('puts back the lang the page loaded with once no locale is set', () => {
    // Arrange
    renderWith({ [LOCALE_GLOBAL]: 'es' });

    // Act
    renderWith({});

    // Assert
    expect(document.documentElement.hasAttribute('lang')).toBe(false);
  });
});

describe('the theme decorator', () => {
  it.each(THEMES.filter((theme) => theme !== initialTheme))(
    '%s reaches <html> as data-theme',
    (theme) => {
      // Arrange & Act
      renderWith({ [COLOR_SCHEME_GLOBAL]: theme });

      // Assert
      expect(document.documentElement.dataset.theme).toBe(theme);
    },
  );

  it('clears the attribute a previous story left behind', () => {
    // Arrange
    renderWith({ [COLOR_SCHEME_GLOBAL]: otherTheme });

    // Act
    renderWith({ [COLOR_SCHEME_GLOBAL]: initialTheme });

    // Assert
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it('leaves the root unset when the toolbar has no value yet', () => {
    // Arrange & Act
    renderWith({});

    // Assert
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it('never asks the operating system what theme to render', () => {
    // Arrange & Act
    const media = source.includes('prefers-color-scheme');

    // Assert
    expect(media).toBe(false);
  });
});

describe('the viewport globals', () => {
  it('are the viewports policy captures at, keyed the same way', () => {
    // Arrange & Act
    const names = Object.keys(viewportOptions);

    // Assert
    expect(names).toEqual(Object.keys(VIEWPORTS));
  });

  it.each(Object.entries(VIEWPORTS))('%s is policy’s pixels', (name, size) => {
    // Arrange & Act
    const styles = viewportOptions[name]?.styles;

    // Assert
    expect(styles).toEqual({ width: `${size.width}px`, height: `${size.height}px` });
  });

  // Deliberately unpinned: the differ sizes its own browser, and a starting
  // viewport would letterbox every story for a reader who only wanted to browse.
  // Delete this case with the decision, never around it.
  it('starts on no viewport at all', () => {
    // Arrange & Act
    const start = initialGlobals.viewport;

    // Assert
    expect(start).toBeUndefined();
  });
});

describe('the capture-target reset', () => {
  it('flattens the element every non-fullpage shot is taken of', () => {
    // Arrange
    document.body.innerHTML = `<div id="${CAPTURE_TARGET.slice(1)}" style="padding:1rem"></div>`;
    const root = document.querySelector<HTMLElement>(CAPTURE_TARGET);

    // Act
    renderWith({ [COLOR_SCHEME_GLOBAL]: initialTheme });

    // Assert
    expect({ display: root?.style.display, padding: root?.style.padding }).toEqual({
      display: 'block',
      padding: '0px',
    });
  });

  it('renders a story mounted somewhere the target does not exist', () => {
    // Arrange & Act
    const render = () => renderWith({ [COLOR_SCHEME_GLOBAL]: initialTheme });

    // Assert
    expect(render).not.toThrow();
  });
});

describe('the policy literals', () => {
  // A hand-copied value here is the drift the policy module exists to prevent,
  // and nothing else in the repo would notice it: the toolbar would keep working
  // while the differ captured a viewport Storybook never renders at.
  const restatements = [
    CAPTURE_TARGET,
    ...Object.values(VIEWPORTS).flatMap(({ width, height }) => [
      String(width),
      String(height),
    ]),
  ];

  it.each(restatements)('%s is imported, never written here', (literal) => {
    // Arrange & Act
    const restated = source.includes(literal);

    // Assert
    expect(restated).toBe(false);
  });
});

describe('every decorator', () => {
  it.each(decorators.map((decorate, index) => [index, decorate] as const))(
    'renders the story it wraps (%i)',
    (_index, decorate) => {
      // Arrange & Act
      const rendered = decorate(() => STORY, {
        globals: { [COLOR_SCHEME_GLOBAL]: initialTheme },
      });

      // Assert
      expect(rendered).toBe(STORY);
    },
  );
});

describe('what a repository lays over it', () => {
  const extra = () => STORY as never;
  const laid = storybookPreview({
    ...OWN,
    globalTypes: { [LOCALE_GLOBAL]: { description: 'own' } },
    initialGlobals: { [LOCALE_GLOBAL]: 'en' },
    parameters: { ...OWN.parameters, a11y: { test: 'error' } },
    decorators: extra,
  });

  it('reaches the preview: tags, order and parameters', () => {
    // Arrange & Act & Assert
    expect(laid.tags).toEqual(['autodocs']);
    expect(laid.parameters).toMatchObject({
      options: OWN.parameters.options,
      a11y: { test: 'error' },
    });
  });

  it('leaves the shared parameters and globals in place', () => {
    // Arrange & Act & Assert
    expect(laid.parameters).toMatchObject({
      docs: preview.parameters?.docs,
      viewport: preview.parameters?.viewport,
    });
    expect(laid.globalTypes).toMatchObject({
      [COLOR_SCHEME_GLOBAL]: globalTypes[COLOR_SCHEME_GLOBAL],
      [LOCALE_GLOBAL]: { description: 'own' },
    });
    expect(laid.initialGlobals).toEqual({ ...initialGlobals, [LOCALE_GLOBAL]: 'en' });
  });

  it('runs its decorators after the shared ones', () => {
    // Arrange & Act & Assert
    expect(laid.decorators).toEqual([...decorators, extra]);
  });
});
