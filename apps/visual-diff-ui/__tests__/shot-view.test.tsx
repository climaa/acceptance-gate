// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.tsx` include means tsc typechecks this file.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PUBLISHED_STORYBOOK_LABEL,
  type ShotEntry,
  ShotView,
} from '../components/ShotView';
import type { Readings } from '../lib/readings';
import { backCalls, setSearchParams } from './stubs/next-navigation';
import { SITE_TITLE } from '../lib/site';

/**
 * The shot view: one screenshot of a set beside a design board, as a modal over
 * the set or as the page when its address is loaded cold.
 *
 * The board pane, the panes' zoom and the readings table are DesignStage's and
 * SpacingReadings' own suites; this is what the view adds around them.
 */

const SET = 'main-2026-10-16';
const KEY = 'atoms__desktop__light__atoms-badge--accent';
const TITLE = `Badge — Accent · desktop/light · ${SET}`;

const LEDGER: Readings = {
  key: KEY,
  mode: 'every',
  rows: [
    {
      label: 'ds-badge',
      property: 'padding-right',
      change: 'present',
      before: null,
      after: { px: 8, token: '--space-2', origin: 'regular', classification: 'token' },
      rect: [0, 4, 41.48, 20.8],
    },
  ],
};

const replaceState = vi.fn<History['replaceState']>();

function renderView(entry: ShotEntry, query = '') {
  setSearchParams(query);

  return render(
    <ShotView
      label={SET}
      story="Badge — Accent"
      storyId="atoms-badge--accent"
      viewport="desktop"
      theme="light"
      tier="atoms"
      homes={{}}
      shot={{
        key: KEY,
        src: `/api/sets/${SET}/shots/${KEY}.png`,
        absent: 'This screenshot could not be read.',
        caption: `screenshot · ${SET} · 1248×25`,
        alt: 'atoms-badge--accent, desktop light',
        label: 'screenshot',
      }}
      ledger={LEDGER}
      entry={entry}
    />,
  );
}

const pressedIn = (group: HTMLElement) =>
  within(group)
    .getAllByRole('button')
    .filter((button) => button.getAttribute('aria-pressed') === 'true')
    .map((button) => button.textContent);

beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    matches: query.includes('min-width'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
  window.history.replaceState = replaceState;
});

afterEach(() => {
  cleanup();
  replaceState.mockReset();
  backCalls.length = 0;
  document.title = '';
});

describe('the shot view, opened from its set', () => {
  it('opens as a dialog named for what it holds', () => {
    // Act
    renderView('set');

    // Assert
    const dialog = screen.getByRole('dialog', { name: 'Screenshot' });

    expect(within(dialog).getByRole('heading', { level: 2 }).textContent).toBe(TITLE);
  });

  // A set screenshot is no comparison: nothing to compare it to, no mode to run.
  it('offers no compare-to control and no comparison modes', () => {
    // Act
    renderView('set');

    // Assert
    expect({
      against: screen.queryByRole('group', { name: 'compare to' }),
      modes: screen.queryByRole('toolbar'),
    }).toEqual({ against: null, modes: null });
  });

  it('folds the readings to one line, because here the pixels are the point', () => {
    // Act
    renderView('set');

    // Assert
    expect(screen.getByRole('button', { name: 'show' })).toBeTruthy();
  });

  it('closes back to the set it was opened over', () => {
    // Arrange
    renderView('set');

    // Act
    fireEvent.click(screen.getByRole('button', { name: 'close' }));

    // Assert
    expect(backCalls).toEqual(['back']);
  });

  // Next holds the set mounted and does not re-apply its metadata on the way
  // back, so the view puts the set's title back itself.
  it('titles the tab while open, and gives the set its title back on close', () => {
    // Arrange
    const { unmount } = renderView('set');
    const open = document.title;

    // Act
    unmount();

    // Assert
    expect({ open, closed: document.title }).toEqual({
      open: `${TITLE} · ${SITE_TITLE}`,
      closed: `${SET} · ${SITE_TITLE}`,
    });
  });
});

/**
 * The title as the way out to the story itself (x-visual-diff-pages): the place half of it
 * opens the dev Storybook while developing, and a glyph beside it opens the
 * published one. Both in the shot's own theme, as the set viewer's links are.
 */
describe('the shot view’s title', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('opens the story in the published Storybook, in the shot’s theme', () => {
    // Act
    renderView('direct');

    // Assert
    const link = screen.getByRole('link', { name: PUBLISHED_STORYBOOK_LABEL });

    expect(link.getAttribute('href')).toBe(
      'https://storybook.carloslima.dev/index.html?path=/story/atoms-badge--accent&globals=colorScheme:light',
    );
    expect(link.getAttribute('target')).toBe('_blank');
  });

  it('draws the place as a link to the dev Storybook while developing', () => {
    // Arrange
    vi.stubEnv('NODE_ENV', 'development');
    // Act
    renderView('direct');

    // Assert
    const link = screen.getByRole('link', {
      name: `desktop/light · ${SET} — dev Storybook`,
    });

    expect(link.textContent).toBe(`desktop/light · ${SET}`);
    expect(link.getAttribute('href')).toBe(
      'http://localhost:6006/index.html?path=/story/atoms-badge--accent&globals=colorScheme:light',
    );
  });

  // localhost:6006 answers nothing on a deployed console, and a dead link
  // beside a live one is worse than none.
  it('leaves the place as plain text anywhere but development', () => {
    // Act
    renderView('direct');

    // Assert
    const heading = screen.getByRole('heading', { level: 2 });

    expect(heading.textContent).toBe(TITLE);
    expect(within(heading).queryByRole('link')).toBeNull();
  });
});

describe('the shot view, loaded on its own', () => {
  it('is the page, with the way back to the set in place of a close button', () => {
    // Act
    renderView('direct');

    // Assert
    expect({
      dialog: screen.queryByRole('dialog'),
      close: screen.queryByRole('button', { name: 'close' }),
      back: screen.getByRole('link', { name: `← set ${SET}` }).getAttribute('href'),
    }).toEqual({ dialog: null, close: null, back: `/set/${SET}` });
  });

  it('opens the readings, with the room a page has', () => {
    // Act
    renderView('direct');

    // Assert
    expect(screen.getByRole('table', { name: 'Spacing readings' })).toBeTruthy();
  });
});

describe('the shot view’s board', () => {
  // The picker is drawn once the board's tile map has answered: until then the
  // pane holds the place of the story's crop (BoardPane, PendingCrop). jsdom's
  // fetch answers nothing here, so the map is unreachable and the whole board,
  // with its picker, is what opens.
  it('opens on the board the tier lives on', async () => {
    // Act
    renderView('direct');

    // Assert
    const picker = await screen.findByRole('group', { name: 'board' });
    expect(pressedIn(picker)).toEqual(['atoms 1']);
  });

  it('opens on the board the address names', async () => {
    // Act
    renderView('direct', 'board=05-pages');

    // Assert
    const picker = await screen.findByRole('group', { name: 'board' });
    expect(pressedIn(picker)).toEqual(['pages']);
  });

  it('writes a picked board into the address, and keeps the tier’s own board bare', async () => {
    // Arrange
    renderView('direct', 'board=05-pages');
    const picker = await screen.findByRole('group', { name: 'board' });

    // Act
    fireEvent.click(within(picker).getByRole('button', { name: 'flows' }));
    fireEvent.click(within(picker).getByRole('button', { name: 'atoms 1' }));

    // Assert
    expect(replaceState.mock.calls.map((call) => call[2])).toEqual([
      `/set/${SET}/shot/${KEY}?board=06-flows-decisions`,
      `/set/${SET}/shot/${KEY}`,
    ]);
  });
});
