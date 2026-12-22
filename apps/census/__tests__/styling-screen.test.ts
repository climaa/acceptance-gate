// @vitest-environment jsdom
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { StylingKindScreen, StylingScreen } from '@/components/StylingScreen';
import { homeView } from '@/lib/home.ts';
import { sample, SAMPLE_DAY } from './sample';

const VIEW = homeView(sample(), SAMPLE_DAY);
const EMPTY = homeView({ state: 'empty' }, 0);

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

describe('StylingScreen', () => {
  it('counts three priorities, with no high, and links every kind', () => {
    // Act
    render(createElement(StylingScreen, { view: VIEW }));

    // Assert
    expect(texts('.census-priority .ds-badge')).toEqual(['medium', 'low', 'to verify']);
    expect(host.querySelectorAll('.ds-pie__slice')).toHaveLength(5);
    expect(
      [...host.querySelectorAll('.census-kind a')].map((a) => a.getAttribute('href')),
    ).toEqual(
      [
        'complex-selectors',
        'unused-classes',
        'duplicate-blocks',
        'token-drift',
        'important',
      ].map((kind) => `/dimension/health/styling/${kind}`),
    );
  });

  it('is the empty page with nothing committed', () => {
    // Act
    render(createElement(StylingScreen, { view: EMPTY }));

    // Assert
    expect(texts('h1')).toEqual(['Styling health']);
    expect(host.querySelector('.ds-pie')).toBeNull();
  });
});

describe('StylingKindScreen', () => {
  it('lists a kind with one prompt for each finding and one for all', () => {
    // Act
    render(createElement(StylingKindScreen, { view: VIEW, kind: 'duplicate-blocks' }));

    // Assert
    expect(host.querySelectorAll('.census-finding')).toHaveLength(4);
    expect(
      host.querySelector(
        '[aria-label="Copy /sc:improve prompt for all 3 medium duplicate blocks"]',
      ),
    ).not.toBeNull();
  });
});
