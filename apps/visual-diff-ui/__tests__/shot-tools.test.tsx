// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Activity } from 'react';
// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.tsx` include means tsc typechecks this file.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { zoomIndexOf } from '../lib/overlay-params';
import { ShotView } from '../components/ShotView';
import { setSearchParams } from './stubs/next-navigation';

/**
 * The shot view's visual-comparison tools (#540): one view for both panes, a
 * crop of the board pinned beside the screenshot, and the crop laid on it.
 *
 * The cut itself — fetching the board's export scale, drawing the region into a
 * canvas — needs a browser jsdom does not have, so the hook that makes it is
 * replaced by one that hands back a crop for any rect it is given. What is
 * asserted is the view around it. The tile map is a stub each test sets: none
 * by default, so the board opens whole unless a test hands it a tier board's tiles.
 */

/** `undefined` is a map not answered yet; `null`, a board with none. */
const tileMap = vi.hoisted(() => ({
  tiles: null as Record<string, number[]> | null | undefined,
}));

vi.mock('../hooks/useBoardCrop', () => ({
  useBoardTiles: () => tileMap.tiles,
  useBoardCrop: (_board: string, rect: { width: number; height: number } | null) =>
    rect
      ? {
          url: 'blob:crop',
          width: rect.width / 2,
          height: rect.height / 2,
          region: { width: rect.width / 2, height: rect.height / 2 },
        }
      : null,
}));

const SET = 'main-2026-10-16';
const KEY = 'atoms__desktop__light__atoms-badge--accent';
const AT = `/set/${SET}/shot/${KEY}`;

const replaceState = vi.fn<History['replaceState']>();

function shotView(viewport = 'desktop') {
  return (
    <ShotView
      label={SET}
      story="Badge — Accent"
      storyId="atoms-badge--accent"
      viewport={viewport}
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
      ledger={null}
      entry="direct"
    />
  );
}

function renderView(query = '') {
  setSearchParams(query);

  return render(shotView());
}

const pressed = (name: string) =>
  screen.getByRole('button', { name }).getAttribute('aria-pressed');
const viewGroup = () => screen.getByRole('group', { name: 'view' });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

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
  tileMap.tiles = null;
});

describe('the shot view’s layout', () => {
  it('opens side by side, with the overlay offered beside it', () => {
    // Act
    renderView();

    // Assert
    const options = within(viewGroup()).getAllByRole('button');
    expect(
      options.map((option) => [option.textContent, option.getAttribute('aria-pressed')]),
    ).toEqual([
      ['side by side', 'true'],
      ['overlay', 'false'],
    ]);
  });

  // Regression: the toggle was left out by a width read in script, which the
  // server cannot know, so a phone's head reflowed at hydration. It is always
  // drawn now, and the stylesheet hides it below the breakpoint.
  it('draws the split toggle at any width, for the stylesheet to hide on a phone', () => {
    // Arrange
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
    const css = readFileSync(path.join(process.cwd(), 'app/styles/modal.css'), 'utf8');

    // Act
    renderView();

    // Assert
    expect({
      split: screen
        .getByRole('button', { name: 'stack the board over the screenshot' })
        .classList.contains('vd-view-split'),
      hidden:
        /@media \(max-width: 767\.98px\) \{\s*\.vd-compare__head \.vd-view-split \{\s*display: none;/.test(
          css,
        ),
    }).toEqual({ split: true, hidden: true });
  });

  it('holds both panes to one view until the sync is released', () => {
    // Arrange
    renderView();
    const before = pressed('zoom and pan both panes together');

    // Act
    press('zoom and pan both panes together');

    // Assert
    expect([before, pressed('zoom and pan both panes together')]).toEqual([
      'true',
      'false',
    ]);
  });

  it('starts the sync afresh when it is turned back on', () => {
    // Arrange
    renderView();

    // Act
    press('zoom and pan both panes together');
    press('zoom and pan both panes together');

    // Assert
    expect(pressed('zoom and pan both panes together')).toBe('true');
  });

  it('offers a crop toggle on the board’s zoom row', () => {
    // Arrange
    renderView();

    // Act
    press('crop the board');

    // Assert
    expect(pressed('crop the board')).toBe('true');
  });

  it('stacks the board over the screenshot, and offers to put it back beside', () => {
    // Arrange
    renderView();

    // Act
    press('stack the board over the screenshot');

    // Assert
    expect({
      back: screen.queryByRole('button', { name: 'put the board beside the screenshot' }),
      stack: screen.queryByRole('button', {
        name: 'stack the board over the screenshot',
      }),
    }).toEqual({ back: expect.any(HTMLButtonElement), stack: null });
  });

  it('puts a stacked board back beside the screenshot', () => {
    // Arrange
    renderView();
    press('stack the board over the screenshot');

    // Act
    press('put the board beside the screenshot');

    // Assert
    expect(
      screen.queryByRole('button', { name: 'stack the board over the screenshot' }),
    ).not.toBeNull();
  });
});

describe('the shot view’s crop', () => {
  it('pins the crop the address carries, and says what it is', () => {
    // Act
    renderView('crop=325,487,130,65');

    // Assert
    expect({
      label: screen.getByText('crop · atoms 1') !== null,
      alt:
        screen.getByRole('img', { name: 'a crop of the atoms 1 design board' }) !== null,
    }).toEqual({ label: true, alt: true });
  });

  // Regression, 18 Oct 2026: once a crop was pinned the crop toggle left the
  // zoom row, so a reader could not refine the region — only clear it.
  it('keeps the crop toggle beside a pinned crop, to draw the region again', () => {
    // Arrange
    renderView('crop=325,487,130,65');

    // Act
    press('crop the board');

    // Assert
    expect({
      cleared: replaceState.mock.calls.at(-1)?.[2],
      cropping: pressed('crop the board'),
    }).toEqual({ cleared: `${AT}?crop=`, cropping: 'true' });
  });

  it('clears the crop from the address, back to the whole board', () => {
    // Arrange
    renderView('crop=325,487,130,65');

    // Act
    press('clear the crop');

    // Kept as an empty `crop=`: no crop at all would open on the story's tile.
    // Assert
    expect(replaceState.mock.calls.at(-1)?.[2]).toBe(`${AT}?crop=`);
  });

  // Regression, 18 Oct 2026: the cleared crop's zoom — 416% on a Badge tile —
  // stayed on the shared view, so the whole board opened magnified on a corner.
  it('drops the crop’s zoom with it, so both panes open fitted', () => {
    // Arrange
    renderView('crop=325,487,130,65');
    fireEvent.click(screen.getAllByRole('button', { name: 'zoom in' })[0]!);
    const zoomed = screen.queryAllByText('150%').length;

    // Act
    press('clear the crop');

    // Assert
    expect({ zoomed, after: screen.queryAllByText('150%').length }).toEqual({
      zoomed: 2,
      after: 0,
    });
  });

  it('opens on the story’s tile when the address carries no crop', () => {
    // Arrange
    tileMap.tiles = {
      [KEY]: [93, 555, 1823, 37],
      'atoms__desktop__light__atoms-button--primary': [93, 1312, 1823, 58],
    };

    // Act
    renderView();

    // Assert
    expect(screen.getByText('crop · Badge — Accent tile')).not.toBeNull();
  });

  // Regression: the whole board and its picker were drawn until the tile was
  // cut, and the screenshot below jumped when the crop's shorter row replaced
  // them (census read 0.105 on a phone).
  it('holds the crop’s place while the board’s tile map has not answered', () => {
    // Arrange
    tileMap.tiles = undefined;

    // Act
    renderView();

    // Assert
    expect({
      label: screen.queryByText('crop · Badge — Accent tile') !== null,
      busy: screen.getByRole('group', { name: 'design board' }).getAttribute('aria-busy'),
      picker: screen.queryByRole('group', { name: 'board' }),
    }).toEqual({ label: true, busy: 'true', picker: null });
  });

  // A board with no tile map answers none: a held crop's row would only swap
  // to the whole board when it did, the same jump on another address.
  it('waits for no crop on a board that draws no tiles', () => {
    // Arrange
    tileMap.tiles = undefined;

    // Act
    renderView('board=05-pages');

    // Assert
    expect({
      picker: screen.queryByRole('group', { name: 'board' }) !== null,
      label: screen.queryByText('crop · Badge — Accent tile'),
    }).toEqual({ picker: true, label: null });
  });

  it('waits for no crop when the address asks for the whole board', () => {
    // Arrange
    tileMap.tiles = undefined;

    // Act
    renderView('crop=');

    // Assert
    expect(screen.queryByRole('group', { name: 'board' })).not.toBeNull();
  });

  it('opens on the whole board when the address asks for it with an empty crop', () => {
    // Arrange
    tileMap.tiles = { [KEY]: [93, 555, 1823, 37] };

    // Act
    renderView('crop=');

    // Assert
    expect(screen.queryByRole('button', { name: 'clear the crop' })).toBeNull();
  });

  it('opens on the whole board for a story the board draws no tile for', () => {
    // Arrange
    tileMap.tiles = {
      'atoms__desktop__light__atoms-button--primary': [93, 1312, 1823, 58],
    };

    // Act
    renderView();

    // Assert
    expect(screen.queryByRole('button', { name: 'clear the crop' })).toBeNull();
  });

  // A crop is in one board's pixels: another board has nothing at those pixels.
  it('drops the crop when another board is picked', () => {
    // Arrange
    renderView();

    // Act
    fireEvent.click(
      within(screen.getByRole('group', { name: 'board' })).getByRole('button', {
        name: 'pages',
      }),
    );

    // Assert
    expect(replaceState.mock.calls.at(-1)?.[2]).toBe(`${AT}?board=05-pages`);
  });
});

describe('the shot view’s overlay', () => {
  // Regression, 31 Oct 2026: a 1248×524 desktop shot scrolled inside the
  // overlay's fixed-height pane. A desktop shot fits the pane; a mobile one,
  // tall by nature, keeps the scroll.
  it.each([
    ['desktop', true],
    ['mobile', false],
  ])('sizes the pane to a %s shot: %s', (viewport, fits) => {
    // Arrange
    setSearchParams('');
    const { container } = render(shotView(viewport));

    // Act
    fireEvent.click(within(viewGroup()).getByRole('button', { name: 'overlay' }));

    // Assert
    expect(container.querySelector('.vd-overlay__pane')?.hasAttribute('data-fit')).toBe(
      fits,
    );
  });

  it('asks for a crop rather than laying a whole board on a shot', () => {
    // Arrange
    renderView();

    // Act
    fireEvent.click(within(viewGroup()).getByRole('button', { name: 'overlay' }));

    // Assert
    expect(screen.getByText(/Crop a region of the board/)).toBeTruthy();
  });

  it('goes back beside the board, ready to crop, when asked', () => {
    // Arrange
    renderView();
    fireEvent.click(within(viewGroup()).getByRole('button', { name: 'overlay' }));

    // Act
    fireEvent.click(screen.getAllByRole('button', { name: 'crop the board' }).at(-1)!);

    // Assert
    expect({
      layout: within(viewGroup())
        .getByRole('button', { name: 'side by side' })
        .getAttribute('aria-pressed'),
      cropping: pressed('crop the board'),
    }).toEqual({ layout: 'true', cropping: 'true' });
  });

  it('lays the crop on the screenshot at half strength', () => {
    // Arrange & Act
    const { container } = renderView('crop=0,0,200,100');
    fireEvent.click(within(viewGroup()).getByRole('button', { name: 'overlay' }));

    // Assert
    const crop = container.querySelector<HTMLImageElement>('.vd-overlay__crop');
    expect({
      src: crop?.getAttribute('src'),
      opacity: crop?.style.opacity,
      width: crop?.style.width,
    }).toEqual({
      src: 'blob:crop',
      opacity: '0.5',
      width: '100px',
    });
  });

  it('follows the opacity slider', () => {
    // Arrange
    const { container } = renderView('crop=0,0,200,100');
    fireEvent.click(within(viewGroup()).getByRole('button', { name: 'overlay' }));

    // Act
    fireEvent.change(screen.getByRole('slider', { name: 'board opacity' }), {
      target: { value: '80' },
    });

    // Assert
    expect(
      container.querySelector<HTMLImageElement>('.vd-overlay__crop')?.style.opacity,
    ).toBe('0.8');
  });

  it('nudges the crop with the arrows, and says by how much', () => {
    // Arrange
    const { container } = renderView('crop=0,0,200,100');
    fireEvent.click(within(viewGroup()).getByRole('button', { name: 'overlay' }));
    const pane = screen.getByRole('group', {
      name: 'the screenshot with the board crop over it',
    });

    // Act
    fireEvent.keyDown(pane, { key: 'ArrowRight' });
    fireEvent.keyDown(pane, { key: 'ArrowUp', shiftKey: true });

    // Assert
    expect({
      left: container.querySelector<HTMLImageElement>('.vd-overlay__crop')?.style.left,
      said: screen.getByText(/offset \+1, −10/) !== null,
    }).toEqual({ left: '1px', said: true });
  });

  it('nudges the screenshot instead when the toggle hands it the move', () => {
    // Arrange
    const { container } = renderView('crop=0,0,200,100');
    fireEvent.click(within(viewGroup()).getByRole('button', { name: 'overlay' }));
    const moves = screen.getByRole('group', { name: 'moves' });

    // Act
    fireEvent.click(within(moves).getByRole('button', { name: 'screenshot' }));
    fireEvent.keyDown(
      screen.getByRole('group', { name: 'the screenshot with the board crop over it' }),
      { key: 'ArrowRight' },
    );

    // Assert
    expect({
      shot: container.querySelector<HTMLImageElement>('.vd-overlay__shot')?.style.left,
      crop: container.querySelector<HTMLImageElement>('.vd-overlay__crop')?.style.left,
      pressed: within(moves)
        .getByRole('button', { name: 'screenshot' })
        .getAttribute('aria-pressed'),
    }).toEqual({ shot: '1px', crop: '0px', pressed: 'true' });
  });

  it('nudges with buttons, for a reader with no arrow keys', () => {
    // Arrange
    const { container } = renderView('crop=0,0,200,100');
    fireEvent.click(within(viewGroup()).getByRole('button', { name: 'overlay' }));

    // Act
    fireEvent.click(screen.getByRole('button', { name: 'nudge down' }));
    fireEvent.click(screen.getByRole('button', { name: 'nudge left' }), {
      shiftKey: true,
    });

    // Assert
    expect({
      top: container.querySelector<HTMLImageElement>('.vd-overlay__crop')?.style.top,
      left: container.querySelector<HTMLImageElement>('.vd-overlay__crop')?.style.left,
      said: screen.getByText(/offset −10, \+1/).getAttribute('aria-live'),
    }).toEqual({ top: '1px', left: '-10px', said: 'polite' });
  });

  // Regression, 18 Oct 2026: the grid toggle stayed on the overlay's toolbar,
  // pressed and did nothing — the overlay drew no grid.
  it('lays the grid over the screenshot when the grid is on', () => {
    // Arrange
    const { container } = renderView('crop=0,0,200,100');
    fireEvent.click(within(viewGroup()).getByRole('button', { name: 'overlay' }));

    // Act
    fireEvent.click(screen.getByRole('button', { name: 'grid' }));

    // Assert
    expect({
      drawn: container.querySelector('.vd-overlay .ds-panzoom__grid') !== null,
      said: screen.queryByText('grid 16 px') !== null,
    }).toEqual({ drawn: true, said: true });
  });

  it('opens the overlay on the difference blend, and lays it normally once normal is chosen', () => {
    // Arrange
    const { container } = renderView('crop=0,0,200,100');
    fireEvent.click(within(viewGroup()).getByRole('button', { name: 'overlay' }));
    const blend = screen.getByRole('group', { name: 'blend' });
    const crop = () => container.querySelector<HTMLImageElement>('.vd-overlay__crop');
    const before = crop()?.dataset.blend;

    // Act
    fireEvent.click(within(blend).getByRole('button', { name: 'normal' }));

    // Assert
    expect({
      before,
      after: crop()?.dataset.blend,
      pressed: within(blend)
        .getByRole('button', { name: 'normal' })
        .getAttribute('aria-pressed'),
    }).toEqual({ before: 'difference', after: 'normal', pressed: 'true' });
  });

  it('zooms the shot and the crop together', () => {
    // Arrange
    const { container } = renderView('crop=0,0,200,100');
    fireEvent.click(within(viewGroup()).getByRole('button', { name: 'overlay' }));

    // Act
    fireEvent.click(screen.getByRole('button', { name: 'zoom in' }));

    // Assert
    expect({
      readout: screen.getByText('150%') !== null,
      width: container.querySelector<HTMLImageElement>('.vd-overlay__crop')?.style.width,
    }).toEqual({ readout: true, width: '150px' });
  });

  it('zooms back out, the crop with it', () => {
    // Arrange
    const { container } = renderView('crop=0,0,200,100&view=overlay&zoom=150');

    // Act
    fireEvent.click(screen.getByRole('button', { name: 'zoom out' }));

    // Assert
    expect({
      readout: screen.getByText('100%') !== null,
      width: container.querySelector<HTMLImageElement>('.vd-overlay__crop')?.style.width,
    }).toEqual({ readout: true, width: '100px' });
  });

  it('sizes the layers from the screenshot once it loads', () => {
    // Arrange
    const { container } = renderView('crop=0,0,200,100&view=overlay&zoom=150');
    const shot = container.querySelector<HTMLImageElement>('.vd-overlay__shot');
    if (!shot) throw new Error('no screenshot in the overlay');
    Object.defineProperty(shot, 'naturalWidth', { value: 200 });
    Object.defineProperty(shot, 'naturalHeight', { value: 25 });

    // Act
    fireEvent.load(shot);

    // Assert
    expect(container.querySelector<HTMLElement>('.vd-overlay__layers')?.style.width).toBe(
      '300px',
    );
  });
});

describe('the shot view’s keys', () => {
  it('releases the sync on s, lays the crop on o, and crops on c', () => {
    // Arrange
    renderView();

    // Act
    fireEvent.keyDown(document, { key: 's' });
    fireEvent.keyDown(document, { key: 'c' });
    const sync = pressed('zoom and pan both panes together');
    const cropping = pressed('crop the board');
    fireEvent.keyDown(document, { key: 'o' });

    // Assert
    expect({
      sync,
      cropping,
      overlay: within(viewGroup())
        .getByRole('button', { name: 'overlay' })
        .getAttribute('aria-pressed'),
    }).toEqual({ sync: 'false', cropping: 'true', overlay: 'true' });
  });

  it('leaves a letter typed into a field alone', () => {
    // Arrange
    renderView('crop=0,0,200,100');
    fireEvent.click(within(viewGroup()).getByRole('button', { name: 'overlay' }));

    // Act
    fireEvent.keyDown(screen.getByRole('slider', { name: 'board opacity' }), {
      key: 'o',
    });

    // Assert
    expect(
      within(viewGroup())
        .getByRole('button', { name: 'overlay' })
        .getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('leaves a browser shortcut alone', () => {
    // Arrange
    renderView();

    // Act
    fireEvent.keyDown(document, { key: 's', metaKey: true });

    // Assert
    expect(pressed('zoom and pan both panes together')).toBe('true');
  });
});

// Regression, 18 Oct 2026: switching side by side → overlay at 338% dropped the
// overlay back to 100%. The overlay starts at the step nearest the panes' zoom.
describe('the overlay’s starting zoom', () => {
  it('starts where the synced panes were, on its own steps', () => {
    // Act & Assert
    expect([undefined, 1, 1.5, 2.25, 3.375, 3.4, 50].map(zoomIndexOf)).toEqual([
      0, 0, 1, 2, 3, 3, 5,
    ]);
  });
});

describe('the overlay in the address', () => {
  const crop = (container: HTMLElement) =>
    container.querySelector<HTMLImageElement>('.vd-overlay__crop');

  it('opens a shared overlay as it was left: blend, opacity, nudges and zoom', () => {
    // Act
    const { container } = renderView(
      'crop=0,0,200,100&view=overlay&blend=difference&opacity=80&offset=-14,-11&shot=2,0&zoom=150',
    );

    // Assert
    expect({
      blend: crop(container)?.dataset.blend,
      opacity: crop(container)?.style.opacity,
      left: crop(container)?.style.left,
      shot: container.querySelector<HTMLImageElement>('.vd-overlay__shot')?.style.left,
      zoom: screen.getByText('150%') !== null,
      said: screen.getByText(/offset −14, −11/) !== null,
    }).toEqual({
      blend: 'difference',
      opacity: '0.8',
      left: '-21px',
      shot: '3px',
      zoom: true,
      said: true,
    });
  });

  it('writes the overlay into the address when it is laid on', () => {
    // Arrange
    renderView('crop=0,0,200,100');

    // Act
    fireEvent.click(within(viewGroup()).getByRole('button', { name: 'overlay' }));

    // Assert
    expect(replaceState.mock.calls.at(-1)?.[2]).toBe(
      `${AT}?crop=0,0,200,100&view=overlay&blend=difference`,
    );
  });

  it('writes each change to the alignment, so the link follows it', () => {
    // Arrange
    renderView('crop=0,0,200,100&view=overlay');
    const pane = screen.getByRole('group', {
      name: 'the screenshot with the board crop over it',
    });

    // Act
    fireEvent.click(
      within(screen.getByRole('group', { name: 'blend' })).getByRole('button', {
        name: 'normal',
      }),
    );
    fireEvent.keyDown(pane, { key: 'ArrowLeft', shiftKey: true });

    // Assert
    expect(replaceState.mock.calls.at(-1)?.[2]).toBe(
      `${AT}?crop=0,0,200,100&view=overlay&blend=normal&offset=-10,0`,
    );
  });

  it('takes the overlay out of the address when the view goes back beside', () => {
    // Arrange
    renderView('crop=0,0,200,100&view=overlay&blend=difference');

    // Act
    fireEvent.click(within(viewGroup()).getByRole('button', { name: 'side by side' }));

    // Assert
    expect(replaceState.mock.calls.at(-1)?.[2]).toBe(`${AT}?crop=0,0,200,100`);
  });

  it('writes nothing on opening a link it can already read', () => {
    // Act
    renderView('crop=0,0,200,100&view=overlay&blend=difference');

    // Assert
    expect(replaceState).not.toHaveBeenCalled();
  });
});

/**
 * jsdom lays nothing out, so a drawn crop has no pane to be drawn in. Each pane
 * is given the size a real one would have and each image a natural size, both on
 * the prototypes the components read them from at mount, and both put back.
 */
describe('drawing a crop', () => {
  const stubbed = [
    [HTMLElement.prototype, 'clientWidth', 400],
    [HTMLElement.prototype, 'clientHeight', 300],
    [HTMLImageElement.prototype, 'naturalWidth', 1600],
    [HTMLImageElement.prototype, 'naturalHeight', 2400],
    [HTMLImageElement.prototype, 'complete', true],
  ] as const;
  const originals = stubbed.map(
    ([proto, name]) =>
      [proto, name, Object.getOwnPropertyDescriptor(proto, name)] as const,
  );

  beforeEach(() => {
    for (const [proto, name, value] of stubbed) {
      Object.defineProperty(proto, name, { configurable: true, get: () => value });
    }
  });

  afterEach(() => {
    for (const [proto, name, descriptor] of originals) {
      if (descriptor) Object.defineProperty(proto, name, descriptor);
      else Reflect.deleteProperty(proto, name);
    }
  });

  it('pins the region it finished and leaves crop mode', () => {
    // Arrange
    renderView('crop=');
    press('crop the board');
    const board = screen.getByRole('group', { name: 'design board' });

    // Act: Enter starts the middle half of the pane, Enter again finishes it.
    fireEvent.keyDown(board, { key: 'Enter' });
    fireEvent.keyDown(board, { key: 'Enter' });

    // Assert
    expect({
      address: replaceState.mock.calls.at(-1)?.[2],
      cropping: pressed('crop the board'),
    }).toEqual({ address: `${AT}?crop=400,300,800,600`, cropping: 'false' });
  });
});

// Regression, 19 Oct 2026: a link opening on the overlay found the screenshot
// already loaded before hydration, so no load event came and the layers kept no
// size — the crop zoomed to 759% over a screenshot left at 100%.
describe('the overlay opened cold', () => {
  afterEach(() => {
    Reflect.deleteProperty(HTMLImageElement.prototype, 'naturalWidth');
    Reflect.deleteProperty(HTMLImageElement.prototype, 'naturalHeight');
    Reflect.deleteProperty(HTMLImageElement.prototype, 'complete');
  });

  it('sizes the layers from a screenshot that loaded before it could listen', () => {
    // Arrange
    for (const [name, value] of [
      ['naturalWidth', 200],
      ['naturalHeight', 25],
      ['complete', true],
    ] as const) {
      Object.defineProperty(HTMLImageElement.prototype, name, {
        configurable: true,
        get: () => value,
      });
    }

    // Act
    const { container } = renderView('crop=0,0,200,100&view=overlay&zoom=150');

    // Assert
    expect(container.querySelector<HTMLElement>('.vd-overlay__layers')?.style.width).toBe(
      '300px',
    );
  });
});

describe('the overlay’s zoom in the address', () => {
  it('writes the zoom it inherited from the panes, so a link opens at it', () => {
    // Arrange
    renderView('crop=0,0,200,100');
    fireEvent.click(screen.getAllByRole('button', { name: 'zoom in' })[0]!);

    // Act
    fireEvent.click(within(viewGroup()).getByRole('button', { name: 'overlay' }));

    // Assert
    expect(replaceState.mock.calls.at(-1)?.[2]).toBe(
      `${AT}?crop=0,0,200,100&view=overlay&blend=difference&zoom=150`,
    );
  });

  it('forgets its own zoom back beside the board, and starts from the panes again', () => {
    // Arrange
    renderView('crop=0,0,200,100&view=overlay&zoom=338');

    // Act
    fireEvent.click(within(viewGroup()).getByRole('button', { name: 'side by side' }));
    fireEvent.click(within(viewGroup()).getByRole('button', { name: 'overlay' }));

    // Assert
    expect({
      readout: screen.getByText('100%') !== null,
      address: replaceState.mock.calls.at(-1)?.[2],
    }).toEqual({
      readout: true,
      address: `${AT}?crop=0,0,200,100&view=overlay&blend=difference`,
    });
  });

  it('offers no board picker over the overlay, so no pick can drop its alignment', () => {
    // Act
    renderView('crop=0,0,200,100&view=overlay&blend=difference');

    // Assert
    expect(screen.queryByRole('group', { name: 'board' })).toBeNull();
  });
});

// Regression, 19 Oct 2026: Next keeps a closed shot view mounted but hidden, so
// reopening it from the set on a bare address brought back the overlay, nudged
// and zoomed, under an address that named none of it.
describe('the shot view shown again', () => {
  it('takes the address it came back to, not the overlay it was left on', () => {
    // Arrange
    setSearchParams('crop=0,0,200,100&view=overlay&blend=difference&offset=2,0');
    const { container, rerender } = render(
      <Activity mode="visible">{shotView()}</Activity>,
    );
    rerender(<Activity mode="hidden">{shotView()}</Activity>);
    setSearchParams('crop=0,0,200,100');

    // Act
    rerender(<Activity mode="visible">{shotView()}</Activity>);

    // Assert
    expect({
      overlay: container.querySelector('.vd-overlay'),
      pressed: pressed('side by side'),
    }).toEqual({ overlay: null, pressed: 'true' });
  });
});
