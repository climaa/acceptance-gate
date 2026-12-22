// @vitest-environment jsdom
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { DeadCodeScreen, DeadKindScreen } from '@/components/DeadCodeScreen';
import type { DeadKind } from '@/lib/dead-code-pages.ts';
import { homeView } from '@/lib/home.ts';
import type { DeadCode, Measurement } from '@/lib/measurement.ts';
import { sample, SAMPLE_DAY } from './sample';

const VIEW = homeView(sample(), SAMPLE_DAY);
const EMPTY = homeView({ state: 'empty' }, 0);

/** The sample with its dead code changed. */
function viewWith(health: {
  dead?: Partial<Measurement['health']['dead']>;
  deadCode?: DeadCode | undefined;
}) {
  const committed = sample();
  const { measurement } = committed;
  return homeView(
    {
      ...committed,
      measurement: {
        ...measurement,
        health: {
          ...measurement.health,
          ...health,
          dead: { ...measurement.health.dead, ...health.dead },
        },
      },
    },
    SAMPLE_DAY,
  );
}

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const render = (screen: ReactElement) => act(() => root.render(screen));
const texts = (selector: string) =>
  [...host.querySelectorAll(selector)].map((el) => el.textContent);
const kind = (name: DeadKind, view = VIEW) =>
  render(createElement(DeadKindScreen, { view, kind: name }));

describe('DeadCodeScreen', () => {
  it('counts by priority, and draws a slice and a row per kind', () => {
    // Act
    render(createElement(DeadCodeScreen, { view: VIEW }));

    // Assert
    expect(texts('.census-priority__count')).toEqual(['2', '3', '75', '49']);
    expect(host.querySelectorAll('.ds-pie__slice')).toHaveLength(4);
    expect(texts('.census-kind__name strong')).toEqual([
      'Unused exports',
      'Unused files',
      'Unused types',
      'Unlisted dependencies',
      'Circular dependencies',
    ]);
    expect(
      [...host.querySelectorAll('.census-kind a')].map((a) => a.getAttribute('href')),
    ).not.toContain('/dimension/health/dead-code/cycles');
  });

  it('leaves the pie one plain circle when nothing is dead', () => {
    // Arrange
    const view = viewWith({
      dead: { files: 0, exports: 0, types: 0, unlistedDeps: 0, cycles: 0 },
      deadCode: { files: [], exports: [], types: [], unlistedDeps: [], cycles: [] },
    });

    // Act
    render(createElement(DeadCodeScreen, { view }));

    // Assert
    expect(host.querySelector('.ds-pie')).not.toBeNull();
    expect(host.querySelectorAll('.ds-pie__slice')).toHaveLength(0);
    expect(host.querySelectorAll('a')).toHaveLength(0);
  });

  it('shows the counts and how to list them where the paths were not kept', () => {
    // Act
    render(createElement(DeadCodeScreen, { view: viewWith({ deadCode: undefined }) }));

    // Assert
    expect(host.querySelector('.census-priorities')).toBeNull();
    expect(host.querySelectorAll('.ds-pie__slice')).toHaveLength(4);
    expect(host.textContent).toContain('Run pnpm census:measure to list them.');
  });

  it('is the empty page with nothing committed', () => {
    // Act
    render(createElement(DeadCodeScreen, { view: EMPTY }));

    // Assert
    expect(texts('h1')).toEqual(['Dead code']);
    expect(host.querySelector('.ds-pie')).toBeNull();
  });
});

describe('DeadKindScreen', () => {
  const button = (name: string) =>
    [...host.querySelectorAll('button')].find((b) => b.textContent === name);

  it('cards each priority, highest first, with one prompt for all of it', () => {
    // Act
    kind('exports');

    // Assert
    expect(texts('h2').slice(1)).toEqual(['medium priority: 3', 'low priority: 73']);
    expect(
      host.querySelector(
        '[aria-label="Copy /sc:cleanup prompt for all 73 low unused exports"]',
      ),
    ).not.toBeNull();
  });

  it('folds a long list, and moves the focus to the first row it reveals', () => {
    // Arrange
    kind('exports');
    expect(host.querySelectorAll('.census-dead-item')).toHaveLength(3 + 5);

    // Act
    act(() => button('Show 68 more')!.click());

    // Assert
    const rows = host.querySelectorAll('.census-dead-item');
    expect(rows).toHaveLength(76);
    expect(document.activeElement).toBe(rows[3 + 5]);
    expect(button('Show 68 more')).toBeUndefined();
  });

  it.each([
    ['cycles', VIEW, 'Nothing to list here.'],
    ['types', viewWith({ dead: { types: undefined } }), 'Nothing to list here.'],
    ['files', viewWith({ deadCode: undefined }), 'Run pnpm census:measure'],
  ] as const)('says why %s lists nothing', (name, view, message) => {
    // Act
    kind(name, view);

    // Assert
    expect(host.textContent).toContain(message);
    expect(host.querySelectorAll('.census-dead-item')).toHaveLength(0);
  });

  it('is the empty page, under its own title, with nothing committed', () => {
    // Act
    kind('files', EMPTY);

    // Assert
    expect(texts('h1')).toEqual(['Unused files']);
  });
});
