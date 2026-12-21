// @vitest-environment jsdom
import { act, createElement } from 'react';
import { describe, expect, it } from 'vitest';

import { withLayoutShift } from '@/app/_screens/layout-shift.ts';
import { LayoutShift } from '@/components/LayoutShift';
import { WorkspaceScreen } from '@/components/WorkspaceScreen';
import type { LayoutShiftView } from '@/lib/layout-shift-view.ts';
import { workspaceView, type WorkspaceView } from '@/lib/workspace.ts';
import { clipboardHarness } from './clipboard-harness';
import { sample } from './sample';

const committed = withLayoutShift(sample());
const page = workspaceView(committed.measurement, 'blog', committed.map)!;
const card = page.layoutShift!;

/** The Layout shift card, by its heading, its lists' names and its controls. */
describe('LayoutShift', () => {
  const { writeText, render, find } = clipboardHarness();
  const mount = (view: LayoutShiftView = card) =>
    render(createElement(LayoutShift, { view }));
  const all = (selector: string) => [
    ...document.body.querySelectorAll<HTMLElement>(selector),
  ];
  /** The list of this name, whether it states it or its heading does. */
  const list = (name: string) =>
    all('ul').find(
      (ul) =>
        (ul.ariaLabel ??
          document.getElementById(ul.getAttribute('aria-labelledby')!)?.textContent) ===
        name,
    )!;
  const press = (label: string) =>
    act(async () => find(`button[aria-label="${label}"]`)!.click());

  it('is headed by its title, where the sidebar and a gap’s link land', () => {
    // Arrange & Act
    mount();

    // Assert
    const heading = find('h2')!;
    expect(heading.textContent).toBe('Layout shift · Next.js');
    expect([heading.id, heading.tabIndex]).toEqual(['census-shift-title', -1]);
  });

  it('lists the routes, each with its band in words beside a hidden bar', () => {
    // Arrange & Act
    mount();

    // Assert
    const [first, ...rest] = [...list('Measured routes').children];
    expect(rest).toHaveLength(9);
    expect(first?.textContent).toContain('/gallery');
    expect(first?.textContent).toContain('0.462 mobile');
    expect(first?.textContent).toContain('poor');
    expect(first?.querySelector('.ds-shift-bar')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
  });

  it('folds the rest behind a native control that says how many', () => {
    // Arrange & Act
    mount();

    // Assert
    const fold = find('details')!;
    expect(fold.hasAttribute('open')).toBe(false);
    expect(fold.querySelector('summary')?.textContent).toBe(
      'Show 2 more routesHide 2 routes',
    );
    expect(list('More measured routes').children).toHaveLength(2);
  });

  it('copies the whole selector of what moved, and nothing else', async () => {
    // Arrange
    mount();

    // Act
    await press('Copy the selector of what moved on /gallery');

    // Assert
    expect(writeText).toHaveBeenCalledExactlyOnceWith(
      '#main>section.gallery>ul.gallery__grid>li.gallery__item',
    );
    expect(all('[role="status"]').map((s) => s.textContent)).toContain('Selector copied');
  });

  it('copies a line’s own command from a button named for it', async () => {
    // Arrange
    mount();

    // Act
    await press(
      'Copy /sc:improve prompt for content/posts/the-research-said-glitchtip.mdx:39, <img> without width and height',
    );

    // Assert
    expect(writeText).toHaveBeenCalledOnce();
    expect(writeText.mock.calls[0]?.[0]).toMatch(
      /^\/sc:improve apps\/blog\/content\/posts\/the-research-said-glitchtip\.mdx .*line 39/,
    );
    const labels = all('.census-shift__places button').map((b) => b.ariaLabel);
    expect(new Set(labels).size).toBe(4);
  });

  it('folds the lines past the tenth, each still with a command of its own', () => {
    // Arrange
    const mayShift = card.mayShift!;
    const hidden = { ...mayShift.rows[0]!, id: 'eleventh', label: 'Copy the eleventh' };
    const folded = { rows: [hidden], show: 'Show 1 more place', hide: 'Hide 1 place' };

    // Act
    mount({ ...card, readings: null, mayShift: { ...mayShift, folded } });

    // Assert
    const more = list('More places that may shift');
    expect(more.closest('details')?.querySelector('summary')?.textContent).toBe(
      'Show 1 more placeHide 1 place',
    );
    expect(more.querySelector('button')?.ariaLabel).toBe('Copy the eleventh');
  });

  it('says why nothing was measured, and still lists the code', () => {
    // Arrange
    const notConfirmed = {
      heading: '1 route not confirmed',
      rows: [{ route: '/a', badges: [], state: 'Over 0.1 last time' }],
    };

    // Act
    mount({
      ...card,
      readings: {
        state: 'unmeasured',
        title: 'Not measured',
        reason: 'The control failed.',
        notConfirmed,
      },
    });

    // Assert
    expect(find('.ds-empty')?.textContent).toBe('Not measuredThe control failed.');
    expect(list('1 route not confirmed').children).toHaveLength(1);
    expect(list('4 places in the code may shift').children).toHaveLength(4);
    expect(find('.ds-shift-bar')).toBeNull();
  });

  it('draws the reason alone when nothing waits and no code may shift', () => {
    // Arrange & Act
    mount({
      ...card,
      mayShift: null,
      readings: {
        state: 'unmeasured',
        title: 'Not measured',
        reason: 'The control failed.',
        notConfirmed: null,
      },
    });

    // Assert
    expect(all('ul')).toEqual([]);
  });

  it('gives each address no route answers a line, when there are more than one', () => {
    // Arrange
    const readings = card.readings!;
    if (readings.state !== 'measured') throw new Error('expected a measured card');
    const unmatched = { text: '2 URLs match no known route:', lines: ['/x', '/y'] };

    // Act
    mount({ ...card, readings: { ...readings, unmatched } });

    // Assert
    expect(all('.census-shift__unmatched li').map((li) => li.textContent)).toEqual([
      '/x',
      '/y',
    ]);
  });
});

describe('WorkspaceScreen with a Layout shift card', () => {
  const { render, find } = clipboardHarness();
  const mount = (view: WorkspaceView) => render(createElement(WorkspaceScreen, { view }));

  it('draws it after Screen states and before the screens', () => {
    // Arrange & Act
    mount(page);

    // Assert
    const ids = [...document.querySelectorAll('h2')].map((h) => h.id).filter(Boolean);
    expect(ids.slice(ids.indexOf('census-states-title'))).toEqual([
      'census-states-title',
      'census-shift-title',
      'census-inventory-title',
    ]);
  });

  it('takes a row to its gap, and the gap back to the card', () => {
    // Arrange & Act
    mount(page);

    // Assert
    const there = find<HTMLAnchorElement>('.census-shift a.census-jump')!;
    const gap = document.getElementById(
      decodeURIComponent(there.getAttribute('href')!.slice(1)),
    )!;
    expect(there.textContent).toBe('See its gap: /gallery');
    expect(gap.textContent).toContain('/gallery shifts 0.462');
    const back = gap.querySelector('a.census-jump')!;
    expect(back.textContent).toBe('See it in Layout shift');
    expect(document.querySelector(back.getAttribute('href')!)?.tagName).toBe('H2');
  });

  it('draws none for a measurement made before layout shift was read', () => {
    // Arrange
    const { measurement, map } = sample();

    // Act
    mount(workspaceView(measurement, 'blog', map)!);

    // Assert
    expect(find('.census-shift')).toBeNull();
    expect(find('#census-shift-title')).toBeNull();
    expect(find('.census-jump')).toBeNull();
  });
});
