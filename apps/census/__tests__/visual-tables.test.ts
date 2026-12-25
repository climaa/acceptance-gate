// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { Boards, Inventory, TileDistances } from '@/components/VisualTables';
import type { InventoryRow } from '@/lib/inventory.ts';
import type { BoardViewRow, WorkspaceView } from '@/lib/workspace.ts';

type BoardsData = NonNullable<WorkspaceView['boards']>;
type InventoryData = NonNullable<WorkspaceView['inventory']>;
type TilesData = NonNullable<WorkspaceView['tileDistances']>;

const board = (stem: string, overrides: Partial<BoardViewRow> = {}): BoardViewRow => ({
  stem,
  png: true,
  json: true,
  tiles: true,
  console: true,
  screens: null,
  complete: true,
  links: [{ label: 'board', href: `https://example.test/${stem}.pen` }],
  ...overrides,
});

const COMPLETE: BoardsData = {
  count: 2,
  complete: 2,
  rows: [board('01-atoms'), board('02-molecules')],
  states: null,
};

const ONE_OUT: BoardsData = {
  count: 2,
  complete: 1,
  rows: [board('01-atoms'), board('02-molecules', { console: false, complete: false })],
  states: [
    { value: 'all', label: 'All 2' },
    { value: 'incomplete', label: 'Incomplete 1' },
  ],
};

const component = (name: string, tier: string, complete = true): InventoryRow => ({
  key: name,
  name,
  tier,
  story: complete,
  tiled: complete,
  baselined: complete,
  complete,
  links: [],
});

const INVENTORY: InventoryData = {
  heading: 'Components',
  count: 3,
  complete: 2,
  noun: 'component',
  rows: [
    component('Badge', 'atoms'),
    component('Card', 'molecules'),
    component('Stack', 'atoms', false),
  ],
  tiers: [
    { value: 'all', label: 'All' },
    { value: 'incomplete', label: 'Incomplete 1' },
    { value: 'atoms', label: 'atoms 2' },
    { value: 'molecules', label: 'molecules 1' },
  ],
};

/** Twelve complete atoms: two more than a tier shows before it folds. */
const FOLDED: InventoryData = {
  heading: 'Components',
  count: 12,
  complete: 12,
  noun: 'component',
  rows: Array.from({ length: 12 }, (_, i) => component(`Atom${i}`, 'atoms')),
  tiers: null,
};

const tileRow = (key: string, distance: number, size: string | null = null) => ({
  key,
  board: '01-atoms',
  distance: `${distance} %`,
  far: distance > 50,
  size,
  href: `https://example.test/shot/${key}`,
});

const TILES: TilesData = {
  count: 3,
  far: 1,
  limit: '50 %',
  line: 'over 50 %',
  bands: [
    { label: '0–5 %', count: 1, far: false },
    { label: '5–25 %', count: 0, far: false },
    { label: '25–50 %', count: 1, far: false },
    { label: 'over 50 %', count: 1, far: true },
  ],
  rows: [
    tileRow('atoms__desktop__dark__atoms-meter--full', 100),
    tileRow('atoms__desktop__light__atoms-card--x', 30, '10×10 → 10×12'),
    tileRow('atoms__desktop__light__atoms-badge--accent', 0),
  ],
  foot: 'Every one of 3, farthest first.',
};

/**
 * The Visual tables filter in the browser: Boards by state, Components by tier.
 * A filter with nothing to choose is not drawn, and every mark says in words
 * what its ✓, ✕ or dash stands for.
 */
describe('VisualTables', () => {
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

  const rows = () => [...host.querySelectorAll('tbody tr')];
  const button = (name: string) =>
    [...host.querySelectorAll('button')].find((b) => b.textContent === name);
  const text = () => host.textContent ?? '';

  describe('Boards', () => {
    it('says every board is complete and draws no filter', () => {
      // Arrange & Act
      act(() => root.render(createElement(Boards, { data: COMPLETE })));

      // Assert
      expect(text()).toContain('2/2 complete');
      expect(host.querySelector('[role="group"]')).toBeNull();
      expect(rows()).toHaveLength(2);
    });

    it('names the check that does not apply, and the one a board fails', () => {
      // Arrange & Act
      act(() => root.render(createElement(Boards, { data: ONE_OUT })));

      // Assert
      expect(text()).toContain('no screen story behind every tile check applies');
      expect(text()).toContain('no place in the console');
      expect(text()).toContain('has a PNG');
    });

    it('shows only the incomplete boards when that filter is pressed', () => {
      // Arrange
      act(() => root.render(createElement(Boards, { data: ONE_OUT })));

      // Act
      act(() => button('Incomplete 1')!.click());

      // Assert
      expect(text()).toContain('1 incomplete');
      expect(button('Incomplete 1')!.getAttribute('aria-pressed')).toBe('true');
      expect(rows().map((row) => row.querySelector('strong')?.textContent)).toEqual([
        '02-molecules',
      ]);
    });

    it('explains the screens column on a workspace of tier boards only', () => {
      // Arrange & Act
      act(() => root.render(createElement(Boards, { data: COMPLETE })));

      // Assert
      expect(text()).toContain('Screens applies to a screens board only');
    });

    it('leaves that note out once a screens board is listed', () => {
      // Arrange
      const data = {
        ...COMPLETE,
        rows: [board('05-screens-census-1', { screens: true })],
      };

      // Act
      act(() => root.render(createElement(Boards, { data })));

      // Assert
      expect(text()).not.toContain('Screens applies');
    });
  });

  describe('Inventory', () => {
    it('shows every tier at first, and one tier once it is pressed', () => {
      // Arrange
      act(() => root.render(createElement(Inventory, { data: INVENTORY })));
      const all = rows().length;

      // Act
      act(() => button('molecules 1')!.click());

      // Assert
      expect(all).toBe(3);
      expect(rows().map((row) => row.querySelector('strong')?.textContent)).toEqual([
        'Card',
      ]);
    });

    it('says how many components are incomplete, and lists only them when asked', () => {
      // Arrange
      act(() => root.render(createElement(Inventory, { data: INVENTORY })));
      const badge = text().includes('1 incomplete');

      // Act
      act(() => button('Incomplete 1')!.click());

      // Assert
      expect(badge).toBe(true);
      expect(rows().map((row) => row.querySelector('strong')?.textContent)).toEqual([
        'Stack',
      ]);
    });

    it('says every component is complete when none lacks a part', () => {
      // Arrange & Act
      act(() => root.render(createElement(Inventory, { data: FOLDED })));

      // Assert
      expect(text()).toContain('12/12 complete');
      expect(text()).not.toContain('incomplete');
    });

    it('folds the rows past ten, and shows them all when its button is pressed', () => {
      // Arrange
      act(() => root.render(createElement(Inventory, { data: FOLDED })));
      const folded = rows().length;

      // Act
      act(() => button('Show 2 more components, each with all three')!.click());

      // Assert
      expect(folded).toBe(10);
      expect(rows()).toHaveLength(12);
      expect(button('Show 2 more components, each with all three')).toBeUndefined();
    });

    it('draws no tier filter when the rows are one tier', () => {
      // Arrange & Act
      act(() =>
        root.render(createElement(Inventory, { data: { ...INVENTORY, tiers: null } })),
      );

      // Assert
      expect(host.querySelector('[role="group"]')).toBeNull();
    });
  });
  describe('TileDistances', () => {
    it('counts the rows past the line and lists each with its shot', () => {
      // Arrange & Act
      act(() => root.render(createElement(TileDistances, { data: TILES })));

      // Assert
      expect(text()).toContain('1 over 50 %');
      expect(text()).toContain('Past 50 % the screenshot no longer draws its tile');
      expect(rows()).toHaveLength(3);
      expect(
        host
          .querySelector('a[aria-label="atoms__desktop__dark__atoms-meter--full: shot"]')
          ?.getAttribute('href'),
      ).toBe('https://example.test/shot/atoms__desktop__dark__atoms-meter--full');
    });

    it('opens the same shot in a new tab beside the shot link', () => {
      // Arrange
      const key = 'atoms__desktop__dark__atoms-meter--full';

      // Act
      act(() => root.render(createElement(TileDistances, { data: TILES })));

      // Assert
      const here = host.querySelector(`a[aria-label="${key}: shot"]`);
      const away = host.querySelector(`a[aria-label="${key}: shot, new tab"]`);
      expect(here?.getAttribute('target')).toBeNull();
      expect(away?.getAttribute('href')).toBe(`https://example.test/shot/${key}`);
      expect(away?.getAttribute('target')).toBe('_blank');
      expect(away?.getAttribute('rel')).toContain('noopener');
    });

    it('marks a far distance, and a missing size with a dash of its own', () => {
      // Arrange & Act
      act(() => root.render(createElement(TileDistances, { data: TILES })));

      // Assert
      const [far, near] = rows();
      expect(far!.querySelector('.census-mark--no')?.textContent).toBe('100 %');
      expect(far!.querySelector('.census-tile-none')?.textContent).toBe('—same size');
      expect(near!.textContent).toContain('10×10 → 10×12');
      expect(near!.querySelector('.census-mark--no')).toBeNull();
    });

    it('lets a key break after each __ and before its --variant, kept whole', () => {
      // Arrange & Act
      act(() => root.render(createElement(TileDistances, { data: TILES })));

      // Assert
      const key = host.querySelector('.census-tile-key')!;
      expect(key.textContent).toBe('atoms__desktop__dark__atoms-meter--full');
      expect(key.innerHTML).toBe(
        'atoms__<wbr>desktop__<wbr>dark__<wbr>atoms-meter<wbr><span class="census-tile-key__variant">--full</span>',
      );
    });

    it('says none is past the line when none is', () => {
      // Arrange
      const clean = { ...TILES, far: 0, rows: [TILES.rows[2]!] };

      // Act
      act(() => root.render(createElement(TileDistances, { data: clean })));

      // Assert
      expect(text()).toContain('none over 50 %');
    });
  });
});
