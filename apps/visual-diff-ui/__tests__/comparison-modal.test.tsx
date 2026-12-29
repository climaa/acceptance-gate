// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.tsx` include means tsc typechecks this file.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LedgerChange, LedgerReport } from '@gate/visual-diff/ledger';
import { ComparisonModal } from '../components/ComparisonModal';
import { ReportTemplate } from '../components/ReportTemplate';
import {
  COMPARISON_MODES,
  type ComparisonMode,
  comparisonHref,
  comparisonPath,
} from '../lib/comparison';
import { shotUrl } from '../lib/shots';
import type { CaptureSet, Summary, Variant } from '../lib/summary';
import { storyTitle } from '../lib/title';
import { pushCalls, setPathname, setSearchParams } from './stubs/next-navigation';

/**
 * The surface a reviewer actually decides on: one variant, six ways of looking
 * at it, and the two dismissals every dialog in this system has.
 *
 * Structural only. Whether blink alternates convincingly and whether the
 * divider lands on the pixel the pointer did are questions for the baselines
 * and for the browser — what is asserted here is the wiring an end-to-end
 * scenario has to find: the dialog's name, the toolbar's exact button names,
 * the pressed state, and the scrubber that is the divider's accessible twin.
 */

const REPORT = 'main-2026-08-17__main-2026-08-13';
const SIDES = { a: 'main-2026-08-17', b: 'main-2026-08-13' };

function variant(overrides: Partial<Variant> & Pick<Variant, 'key' | 'id'>): Variant {
  return {
    tier: 'atoms',
    viewport: 'desktop',
    theme: 'light',
    bucket: 'changed',
    overlapDiffPixels: 4213,
    marginPixels: 0,
    diffPixels: 4213,
    allowedDiffPixels: 292,
    width: 1248,
    height: 469,
    sizeDelta: null,
    violations: [],
    error: null,
    ...overrides,
  };
}

const PROSE = variant({
  key: 'atoms__desktop__light__atoms-prose--default',
  id: 'atoms-prose--default',
});

const PROSE_DARK = variant({
  key: 'atoms__desktop__dark__atoms-prose--default',
  id: 'atoms-prose--default',
  theme: 'dark',
});

/**
 * The one viewport question this component asks, answered before it mounts.
 * jsdom has no `matchMedia` at all, so every test states the width it is about
 * rather than inheriting a default from the environment.
 */
function setViewport(wide: boolean): void {
  window.matchMedia = ((query: string) => ({
    matches: query.includes('min-width') ? wide : false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}

function renderModal(
  mode: ComparisonMode = 'diff',
  subject: Variant = PROSE,
  /** What the spacing did on this variant. Null is the common case and the
   *  default: a report written before the console measured anything, and every
   *  comparison in the committed fixtures. */
  ledger: LedgerReport | null = null,
) {
  const handlers = {
    onMode: vi.fn<(mode: ComparisonMode) => void>(),
    onClose: vi.fn<() => void>(),
    onVariant: vi.fn<(variant: Variant) => void>(),
  };

  render(
    <ComparisonModal
      reportId={REPORT}
      variant={subject}
      variants={[PROSE, PROSE_DARK]}
      sides={SIDES}
      mode={mode}
      ledger={ledger}
      {...handlers}
    />,
  );

  return handlers;
}

const modal = () => screen.getByRole('dialog', { name: 'Comparison' });
const toolbar = () => within(modal()).getByRole('toolbar');
const scrubber = () => within(modal()).getByRole('slider', { name: 'slider position' });
const divider = () => modal().querySelector('[data-testid="slider-divider"]');
/** A `%` length as a number; anything else reads as NaN and is close to nothing. */
const percent = (length: string | undefined) =>
  length?.endsWith('%') ? Number(length.slice(0, -1)) : Number.NaN;

const pressedNames = () =>
  within(toolbar())
    .getAllByRole('button')
    .filter((button) => button.getAttribute('aria-pressed') === 'true')
    .map((button) => button.textContent);

beforeEach(() => setViewport(true));
afterEach(cleanup);

describe('the comparison modal', () => {
  it('is a dialog named Comparison', () => {
    // Arrange & Act
    renderModal();

    // Assert
    expect(modal()).toBeTruthy();
  });

  it('names the story and the variant it is showing', () => {
    // Arrange & Act
    renderModal();

    // Assert
    expect(within(modal()).getByText(/Prose — Default/)).toBeTruthy();
    expect(within(modal()).getByText(/desktop\/light/)).toBeTruthy();
  });

  it('reports how much of the shared area moved', () => {
    // Arrange & Act
    renderModal();

    // Assert
    expect(within(modal()).getByText(/4,213 px/)).toBeTruthy();
  });

  it('serves its shots from the report route, never inline', () => {
    // Arrange & Act
    renderModal('slider');

    // Assert
    for (const shot of within(modal()).getAllByRole('img')) {
      expect(shot.getAttribute('src')).toContain(`/api/shots/${REPORT}/`);
    }
  });
});

describe('the mode toolbar', () => {
  it('offers every mode, named exactly', () => {
    // Arrange & Act
    renderModal();

    // Assert
    for (const mode of COMPARISON_MODES) {
      expect(within(toolbar()).getByRole('button', { name: mode })).toBeTruthy();
    }
  });

  it('presses the active mode and nothing else', () => {
    // Arrange & Act
    renderModal('slider');

    // Assert
    expect(pressedNames()).toEqual(['slider']);
  });

  it('asks for the mode that was picked', () => {
    // Arrange
    const { onMode } = renderModal('diff');

    // Act
    fireEvent.click(within(toolbar()).getByRole('button', { name: 'blink' }));

    // Assert
    expect(onMode).toHaveBeenCalledWith('blink');
  });

  it('shows only the candidate in candidate mode', () => {
    // Arrange
    renderModal('candidate');

    // Act
    const shots = within(modal()).getAllByRole('img');

    // Assert
    expect(shots.map((shot) => shot.getAttribute('alt'))).toEqual(['candidate']);
  });

  // Regression: an unsized shot was 0×0 until it loaded, so the dialog, which
  // takes its width from what it holds, widened and re-centred when it landed.
  it('holds each side at its own size before its bytes arrive', () => {
    // Arrange
    renderModal(
      'slider',
      variant({ ...PROSE, sizeDelta: '1248×469 → 1200×440', width: 1248, height: 469 }),
    );

    // Act
    const sizes = within(modal())
      .getAllByRole('img')
      .map((shot) => [
        shot.getAttribute('alt'),
        shot.getAttribute('width'),
        shot.getAttribute('height'),
      ]);

    // Assert
    expect(sizes).toEqual([
      ['baseline', '1248', '469'],
      ['candidate', '1200', '440'],
    ]);
  });

  // Wiring only: that blink is showing one of the pair, not how fast it swaps.
  it('shows one of the pair in blink mode', () => {
    // Arrange
    renderModal('blink');

    // Act
    const shots = within(modal()).getAllByRole('img');

    // Assert
    expect(shots).toHaveLength(1);
    expect(['baseline', 'candidate']).toContain(shots[0]?.getAttribute('alt'));
  });

  it('says so rather than framing an empty box when the shot does not exist', () => {
    // Arrange & Act
    renderModal(
      'baseline',
      variant({
        key: 'atoms__desktop__light__atoms-bucketchip--tones',
        id: 'atoms-bucketchip--tones',
        bucket: 'added',
        overlapDiffPixels: 0,
        diffPixels: 0,
        allowedDiffPixels: 0,
      }),
    );

    // Assert
    expect(within(modal()).getByText('not on this side')).toBeTruthy();
    expect(within(modal()).queryAllByRole('img')).toHaveLength(0);
  });

  // The row that opens this modal stopped quoting a pixel count for a variant
  // with one side; the modal has to stop too, or the sentence the row refused
  // to tell is one click away. `compare.mjs` spreads zeros over a row it never
  // measured, and `0 px differ in the shared area` reads them as a clean shared
  // area rather than as the absence of one.
  it('quotes no pixel count for a variant that had nothing to compare', () => {
    // Arrange & Act
    renderModal(
      'baseline',
      variant({
        key: 'atoms__desktop__light__atoms-bucketchip--tones',
        id: 'atoms-bucketchip--tones',
        bucket: 'added',
        overlapDiffPixels: 0,
        diffPixels: 0,
        allowedDiffPixels: 0,
      }),
    );

    // Assert
    expect(within(modal()).queryByText(/differ in the shared area/)).toBeNull();
  });
});

describe('the slider', () => {
  it('splits the shots down the middle to begin with', () => {
    // Arrange & Act
    renderModal('slider');

    // Assert
    expect(scrubber().getAttribute('aria-valuenow')).toBe('50');
    expect(divider()?.getAttribute('style')).toContain('50%');
  });

  it('moves the divider with the scrubber', () => {
    // Arrange
    renderModal('slider');

    // Act
    fireEvent.keyDown(scrubber(), { key: 'ArrowRight' });

    // Assert
    expect(scrubber().getAttribute('aria-valuenow')).not.toBe('50');
    expect(divider()?.getAttribute('style')).not.toContain('50%');
  });

  // The two answers a reviewer reaches for once they have found the difference:
  // all of one shot, or all of the other — and neither runs past its end.
  it('shows all of the baseline at one end', () => {
    // Arrange
    renderModal('slider');

    // Act
    fireEvent.keyDown(scrubber(), { key: 'End' });

    // Assert
    expect(scrubber().getAttribute('aria-valuenow')).toBe('100');
  });

  it('shows all of the candidate at the other, and stops there', () => {
    // Arrange
    renderModal('slider');

    // Act
    fireEvent.keyDown(scrubber(), { key: 'Home' });
    fireEvent.keyDown(scrubber(), { key: 'ArrowLeft' });

    // Assert
    expect(scrubber().getAttribute('aria-valuenow')).toBe('0');
  });

  it('draws no divider in a mode that shows one shot', () => {
    // Arrange & Act
    renderModal('candidate');

    // Assert
    expect(divider()).toBeNull();
    expect(within(modal()).queryByRole('slider')).toBeNull();
  });
});

describe('the slider keys', () => {
  it.each([
    ['ArrowRight', '55'],
    ['ArrowUp', '55'],
    ['ArrowLeft', '45'],
    ['ArrowDown', '45'],
    ['Home', '0'],
    ['End', '100'],
  ])('moves the divider from the middle on %s to %s', (key, expected) => {
    // Arrange
    renderModal('slider');

    // Act
    fireEvent.keyDown(scrubber(), { key });

    // Assert
    expect(scrubber().getAttribute('aria-valuenow')).toBe(expected);
  });
});

/**
 * jsdom lays nothing out and captures no pointer, so each case gives the stage
 * a box and the divider a capture of its own. Both are set on the elements this
 * render made, which `cleanup` throws away: no prototype is touched.
 */
describe('dragging the divider', () => {
  /** The stage runs from x = 100 to x = 300 unless a case says otherwise. */
  function stubStage({ width = 200, captured = true } = {}) {
    const handle = divider();
    const stage = handle?.parentElement;
    if (!(handle instanceof HTMLElement) || !stage) throw new Error('no split stage');

    stage.getBoundingClientRect = () =>
      ({ left: 100, width, top: 0, height: 100 }) as DOMRect;
    handle.setPointerCapture = vi.fn();
    handle.hasPointerCapture = () => captured;

    return handle;
  }

  it('follows the pointer from where it was pressed to where it moved', () => {
    // Arrange
    renderModal('slider');
    const handle = stubStage();

    // Act
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 150 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 250 });

    // Assert
    expect(scrubber().getAttribute('aria-valuenow')).toBe('75');
  });

  it('lands where the pointer was pressed', () => {
    // Arrange
    renderModal('slider');
    const handle = stubStage();

    // Act
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 150 });

    // Assert
    expect(scrubber().getAttribute('aria-valuenow')).toBe('25');
  });

  it('stays put for a pointer that moves without having pressed it', () => {
    // Arrange
    renderModal('slider');
    const handle = stubStage({ captured: false });

    // Act
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 250 });

    // Assert
    expect(scrubber().getAttribute('aria-valuenow')).toBe('50');
  });

  it('stays put on a stage with no width', () => {
    // Arrange
    renderModal('slider');
    const handle = stubStage({ width: 0 });

    // Act
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 150 });

    // Assert
    expect(scrubber().getAttribute('aria-valuenow')).toBe('50');
  });

  it.each([
    [400, '100'],
    [0, '0'],
  ])('stops at the edge for a pointer at x = %i', (clientX, expected) => {
    // Arrange
    renderModal('slider');
    const handle = stubStage();

    // Act
    fireEvent.pointerDown(handle, { pointerId: 1, clientX });

    // Assert
    expect(scrubber().getAttribute('aria-valuenow')).toBe(expected);
  });
});

describe('the blink', () => {
  const shown = () => within(modal()).getByRole('img').getAttribute('alt');

  /** The wide viewport, and a reader who has asked for stillness. */
  function preferStillness(): void {
    window.matchMedia = ((query: string) => ({
      matches: query.includes('min-width') || query.includes('reduced-motion'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
  }

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('swaps the baseline for the candidate on its timer', () => {
    // Arrange
    renderModal('blink');

    // Act
    act(() => vi.advanceTimersByTime(400));

    // Assert
    expect(shown()).toBe('candidate');
  });

  it('swaps back to the baseline on the next beat', () => {
    // Arrange
    renderModal('blink');

    // Act
    act(() => vi.advanceTimersByTime(800));

    // Assert
    expect(shown()).toBe('baseline');
  });

  it('leaves no timer running once the stage goes away', () => {
    // Arrange
    renderModal('blink');

    // Act
    cleanup();
    // React leaves a one-shot timer of its own behind an unmount; a beat runs
    // it out, and an interval still standing would still be counted.
    vi.advanceTimersByTime(400);

    // Assert
    expect(vi.getTimerCount()).toBe(0);
  });

  it('never starts for a reader who asked for reduced motion', () => {
    // Arrange
    preferStillness();
    renderModal('blink');

    // Act
    act(() => vi.advanceTimersByTime(400));

    // Assert
    expect({ shown: shown(), timers: vi.getTimerCount() }).toEqual({
      shown: 'baseline',
      timers: 0,
    });
  });

  it('never starts with one of the pair missing', () => {
    // Arrange
    renderModal(
      'blink',
      variant({
        key: 'atoms__desktop__light__atoms-bucketchip--tones',
        id: 'atoms-bucketchip--tones',
        bucket: 'added',
        overlapDiffPixels: 0,
        diffPixels: 0,
        allowedDiffPixels: 0,
      }),
    );

    // Act
    act(() => vi.advanceTimersByTime(400));

    // Assert
    expect({ shown: shown(), timers: vi.getTimerCount() }).toEqual({
      shown: 'candidate',
      timers: 0,
    });
  });
});

describe('the modal keyboard', () => {
  it('closes on escape', () => {
    // Arrange
    const { onClose } = renderModal();

    // Act
    fireEvent.keyDown(document, { key: 'Escape' });

    // Assert
    expect(onClose).toHaveBeenCalled();
  });

  it('walks to the next variant', () => {
    // Arrange
    const { onVariant } = renderModal('diff', PROSE);

    // Act
    fireEvent.keyDown(document, { key: 'ArrowRight' });

    // Assert
    expect(onVariant).toHaveBeenCalledWith(PROSE_DARK);
  });

  it('walks back to the previous variant', () => {
    // Arrange
    const { onVariant } = renderModal('diff', PROSE_DARK);

    // Act
    fireEvent.keyDown(document, { key: 'ArrowLeft' });

    // Assert
    expect(onVariant).toHaveBeenCalledWith(PROSE);
  });

  it('stays on the last variant rather than wrapping', () => {
    // Arrange
    const { onVariant } = renderModal('diff', PROSE_DARK);

    // Act
    fireEvent.keyDown(document, { key: 'ArrowRight' });

    // Assert
    expect(onVariant).not.toHaveBeenCalled();
  });

  // The scrubber owns the arrow keys while it has focus, or a reviewer nudging
  // the divider would be thrown onto another variant instead.
  it('leaves the arrow keys to the scrubber', () => {
    // Arrange
    const { onVariant } = renderModal('slider');

    // Act
    fireEvent.keyDown(scrubber(), { key: 'ArrowRight' });

    // Assert
    expect(onVariant).not.toHaveBeenCalled();
  });
});

describe('below the mobile breakpoint', () => {
  beforeEach(() => setViewport(false));

  it('keeps the dialog and its name — the sheet is presentation', () => {
    // Arrange & Act
    renderModal();

    // Assert
    expect(modal()).toBeTruthy();
  });

  it('drops actual size, which the platform already does by pinching', () => {
    // Arrange & Act
    renderModal();

    // Assert
    expect(within(toolbar()).queryByRole('button', { name: 'actual size' })).toBeNull();
  });

  it('keeps the other five modes as pressable buttons', () => {
    // Arrange
    renderModal('blink');

    // Act
    const names = within(toolbar())
      .getAllByRole('button')
      .map((button) => button.textContent);

    // Assert
    expect(names).toEqual(['baseline', 'candidate', 'diff', 'blink', 'slider']);
    expect(pressedNames()).toEqual(['blink']);
  });

  it('keeps the close button, which is the accessible way out', () => {
    // Arrange & Act
    renderModal();

    // Assert
    expect(within(modal()).getByRole('button', { name: 'close' })).toBeTruthy();
  });

  // A link written on a desktop opens on a phone, where that mode has no
  // control: the stage and the toolbar have to agree about what is on screen.
  it('falls back to the default mode for one this width does not offer', () => {
    // Arrange & Act
    renderModal('actual size');

    // Assert
    expect(pressedNames()).toEqual(['diff']);
  });
});

describe('the copy-link status', () => {
  const modalOn = (subject: Variant, mode: ComparisonMode) => (
    <ComparisonModal
      reportId={REPORT}
      variant={subject}
      variants={[PROSE, PROSE_DARK]}
      sides={SIDES}
      mode={mode}
      ledger={null}
      onMode={() => {}}
      onClose={() => {}}
      onVariant={() => {}}
    />
  );

  async function copied(subject: Variant, mode: ComparisonMode) {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async () => {} },
      configurable: true,
    });
    const view = render(modalOn(subject, mode));
    await act(async () => {
      fireEvent.click(within(modal()).getByRole('button', { name: 'copy link' }));
    });

    return view;
  }

  const status = () => within(modal()).getByRole('status').textContent;

  it('clears once the arrows walk to another variant', async () => {
    // Arrange
    const { rerender } = await copied(PROSE, 'diff');

    // Act
    rerender(modalOn(PROSE_DARK, 'diff'));

    // Assert
    expect(status()).toBe('');
  });

  it('clears once the mode changes', async () => {
    // Arrange
    const { rerender } = await copied(PROSE, 'diff');

    // Act
    rerender(modalOn(PROSE, 'blink'));

    // Assert
    expect(status()).toBe('');
  });

  // A remount would put focus on the body, outside the dialog's trap.
  it('keeps the focus of a reviewer who copied, then walked', async () => {
    // Arrange
    const { rerender } = await copied(PROSE, 'diff');
    const button = within(modal()).getByRole('button', { name: 'copy link' });
    button.focus();

    // Act
    rerender(modalOn(PROSE_DARK, 'diff'));

    // Assert
    expect(document.activeElement).toBe(button);
  });

  it('stays while the link it is about is still the one on screen', async () => {
    // Arrange
    const { rerender } = await copied(PROSE, 'diff');

    // Act
    rerender(modalOn(PROSE, 'diff'));

    // Assert
    expect(status()).toBe('link copied');
  });
});

describe('what a comparison is read against', () => {
  // A design board answers whether a screenshot is what was drawn; that is the
  // set's shot view's question, never a comparison's.
  it('offers no design board and no way to ask for one', () => {
    // Arrange & Act
    renderModal();

    // Assert
    expect(within(modal()).queryByRole('group', { name: 'compare to' })).toBeNull();
    expect(within(modal()).queryByRole('img', { name: /design board/ })).toBeNull();
  });

  it('keeps every mode, read against the before', () => {
    // Arrange & Act
    renderModal();

    // Assert
    expect(within(toolbar()).getAllByRole('button')).toHaveLength(
      COMPARISON_MODES.length,
    );
  });

  describe('an added variant', () => {
    const ADDED = variant({
      key: 'atoms__desktop__light__atoms-bucketchip--tones',
      id: 'atoms-bucketchip--tones',
      bucket: 'added',
      overlapDiffPixels: 0,
      diffPixels: 0,
      allowedDiffPixels: 0,
    });

    // It has no before, so the one thing left to read it against is its design,
    // in the after set — where the board opens on the story's tile.
    it('links to its screenshot beside its design, in the after set', () => {
      // Arrange
      renderModal('candidate', ADDED);

      // Act
      const link = within(modal()).getByRole('link', {
        name: 'open it beside its design',
      });

      // Assert
      expect(link.getAttribute('href')).toBe(`/set/${SIDES.b}/shot/${ADDED.key}`);
    });

    it('says why there is nothing to compare', () => {
      // Arrange & Act
      renderModal('candidate', ADDED);

      // Assert
      expect(within(modal()).getByText(/no before to compare against/)).toBeTruthy();
    });
  });

  it('links a variant with a before to no design', () => {
    // Arrange & Act
    renderModal();

    // Assert
    expect(within(modal()).queryByRole('link', { name: /beside its design/ })).toBeNull();
  });
});

/**
 * The readings panel and the boxes it points at, as one surface: the table is
 * SpacingReadings' own suite, and what is asserted here is where the panel
 * sits and the wiring between a row and the after screenshot.
 */
describe('the spacing readings', () => {
  /** The dialog's real regression, as x-visual-diff-pages draws it: the button's padding
   *  falling off the scale to the browser's own 6px. */
  const reading = (
    property: string,
    rect: readonly number[] | null,
    label = 'button "Keep it open"',
  ): LedgerChange => ({
    label,
    property,
    change: 'changed',
    before: {
      px: 16,
      token: '--space-4',
      origin: 'regular',
      classification: 'token',
    },
    after: {
      px: 6,
      token: '--space-1',
      origin: 'user-agent',
      classification: 'off-scale',
    },
    rect,
  });

  /** Two paddings on one element and one gap on another: three rows, two
   *  boxes. */
  const LEDGER: LedgerReport = {
    key: PROSE.key,
    mode: 'changed',
    origin: 'target',
    changes: [
      reading('padding-right', [1042, 380, 84, 30]),
      reading('padding-left', [1042, 380, 84, 30]),
      reading('row-gap', [40, 120, 300, 24], 'dialog "Unsaved changes"'),
    ],
  };

  const panel = () => modal().querySelector('.vd-readings') as HTMLElement;
  const unfold = () =>
    fireEvent.click(within(modal()).getByRole('button', { name: 'show' }));
  const readings = () => within(modal()).getByRole('table', { name: 'Spacing readings' });
  const rowFor = (property: string) =>
    within(readings()).getByText(property).closest('tr') as HTMLElement;
  const elementIn = (property: string) => within(rowFor(property)).getByRole('button');
  const marks = () => modal().querySelectorAll<HTMLElement>('.vd-compare__mark');
  const emphasized = () => modal().querySelectorAll('.vd-compare__mark--emphasis');
  const shotsShown = () =>
    within(modal())
      .getAllByRole('img')
      .map((shot) => shot.getAttribute('alt'));

  it('sit beneath the shots, folded to one line', () => {
    // Arrange & Act
    renderModal('diff', PROSE, LEDGER);

    // Assert
    expect(modal().querySelector('.vd-compare__stage')?.contains(panel())).toBe(false);
    expect(within(modal()).queryByRole('table', { name: 'Spacing readings' })).toBeNull();
    expect(within(modal()).getByText(/^3 readings/)).toBeTruthy();
  });

  it('list what changed between before and after once unfolded', () => {
    // Arrange
    renderModal('diff', PROSE, LEDGER);

    // Act
    unfold();

    // Assert
    expect(within(readings()).getAllByRole('row')).toHaveLength(4);
    expect(within(modal()).getByText('changed between before and after')).toBeTruthy();
  });

  // Folded even with nothing behind it: most comparisons have no ledger, and a
  // sentence saying so on every one would compete with the shots.
  it('fold a comparison with no ledger too, and say so once unfolded', () => {
    // Arrange
    renderModal();
    const sentence = () =>
      within(modal()).getByText('No token ledger for this comparison.');
    const shut = sentence().closest('[hidden]') !== null;

    // Act
    unfold();

    // Assert
    expect(shut).toBe(true);
    expect(sentence().closest('[hidden]')).toBeNull();
  });

  // A walk writes the address and asks the server for nothing, so the report
  // on hand stays the one the address was loaded with. Readings from another
  // variant would be a panel describing one screenshot beside another — and
  // boxes drawn on the wrong image.
  it('say nothing about a variant they were not read for', () => {
    // Arrange
    renderModal('diff', PROSE_DARK, LEDGER);

    // Act
    unfold();

    // Assert
    expect(within(modal()).queryByRole('table', { name: 'Spacing readings' })).toBeNull();
    expect(
      within(modal()).getByText('No token ledger for this comparison.'),
    ).toBeTruthy();
  });

  it('leave the modes toolbar where it was', () => {
    // Arrange
    renderModal('diff', PROSE, LEDGER);

    // Act
    unfold();

    // Assert
    expect(pressedNames()).toEqual(['diff']);
  });

  describe('the boxes on the after screenshot', () => {
    it('draws none until a reading is pointed at', () => {
      // Arrange
      renderModal('candidate', PROSE, LEDGER);

      // Act
      unfold();

      // Assert
      expect(marks()).toHaveLength(0);
    });

    it('outlines one box per element, the pressed one emphasized', () => {
      // Arrange
      renderModal('candidate', PROSE, LEDGER);
      unfold();

      // Act
      fireEvent.click(elementIn('padding-right'));

      // Assert
      // Three rows, two elements: two paddings on one box are two readings
      // and one outline.
      expect(marks()).toHaveLength(2);
      expect(emphasized()).toHaveLength(1);
    });

    // The boxes were measured in the after capture's own pixels, so each is
    // placed as a share of them: it lands on its element at any width.
    it('places a box as a share of the shot’s own pixels', () => {
      // Arrange
      renderModal('candidate', PROSE, LEDGER);
      unfold();

      // Act
      fireEvent.click(elementIn('row-gap'));

      // Assert
      // jsdom 31 writes a percentage back at six significant digits, so each
      // side is read as a number and held to a thousandth of a percent: well
      // under a pixel of the shot, and far from any other share of it.
      const box = modal().querySelector<HTMLElement>('.vd-compare__mark--emphasis');
      expect(percent(box?.style.left)).toBeCloseTo((40 / 1248) * 100, 3);
      expect(percent(box?.style.top)).toBeCloseTo((120 / 469) * 100, 3);
      expect(percent(box?.style.width)).toBeCloseTo((300 / 1248) * 100, 3);
      expect(percent(box?.style.height)).toBeCloseTo((24 / 469) * 100, 3);
    });

    it('frames the shot at its own size in actual size', () => {
      // Arrange
      renderModal('actual size', PROSE, LEDGER);
      unfold();

      // Act
      fireEvent.click(elementIn('row-gap'));

      // Assert
      expect(modal().querySelector('.vd-compare__marked--actual')).not.toBeNull();
    });

    // The diff is not the after screenshot: a box drawn on it would be
    // outlining pixels nobody measured. Focus is the keyboard's hover.
    it('shows the after screenshot while a row has focus, then hands the stage back', () => {
      // Arrange
      renderModal('diff', PROSE, LEDGER);
      unfold();

      // Act
      fireEvent.focus(elementIn('padding-right'));
      const previewed = shotsShown();
      const boxed = emphasized().length;
      fireEvent.blur(elementIn('padding-right'));

      // Assert
      expect(previewed).toEqual(['candidate']);
      expect(boxed).toBe(1);
      expect(shotsShown()).toEqual(['diff']);
      expect(marks()).toHaveLength(0);
    });

    it('previews under the pointer too, and lets it go', () => {
      // Arrange
      renderModal('slider', PROSE, LEDGER);
      unfold();

      // Act
      fireEvent.mouseEnter(elementIn('row-gap'));
      const previewed = shotsShown();
      fireEvent.mouseLeave(elementIn('row-gap'));

      // Assert
      expect(previewed).toEqual(['candidate']);
      expect(shotsShown()).toEqual(['baseline', 'candidate']);
    });

    // A press outlasts the pointer, and a stage held on the after screenshot
    // would contradict the toolbar's pressed mode.
    it('leaves the mode on show for a press, drawing its box where the after shot is', () => {
      // Arrange
      renderModal('diff', PROSE, LEDGER);
      unfold();

      // Act
      fireEvent.click(elementIn('padding-right'));

      // Assert
      expect(shotsShown()).toEqual(['diff']);
      expect(marks()).toHaveLength(0);
    });

    // A reading on an element that is gone has no rect to point at.
    it('previews nothing for a reading with no box', () => {
      // Arrange
      const gone: LedgerReport = {
        ...LEDGER,
        changes: [{ ...reading('padding-right', null), change: 'gone', after: null }],
      };
      renderModal('diff', PROSE, gone);
      unfold();

      // Act
      fireEvent.focus(elementIn('padding-right'));

      // Assert
      expect(shotsShown()).toEqual(['diff']);
      expect(marks()).toHaveLength(0);
    });

    // A removed variant's after side is a sentence, not an image to draw on.
    it('previews nothing on a variant with no after screenshot', () => {
      // Arrange
      const removed = variant({
        key: PROSE.key,
        id: PROSE.id,
        bucket: 'removed',
        width: null,
        height: null,
      });
      renderModal('baseline', removed, LEDGER);
      unfold();

      // Act
      fireEvent.focus(elementIn('row-gap'));

      // Assert
      expect(shotsShown()).toEqual(['baseline']);
      expect(within(modal()).getByRole('img').getAttribute('src')).toBe(
        shotUrl(REPORT, PROSE.key, 'baseline'),
      );
    });
  });
});

/**
 * The report's half of the seam: which variant the modal is on, and in which
 * mode, is in the URL — so a reviewer can send a colleague the exact thing they
 * are looking at. What has been reviewed stays in `localStorage`, where it
 * belongs to one person; the URL carries position and nothing else.
 */
describe('the report opening the modal', () => {
  const CARD_VARIANT = variant({
    key: 'templates__desktop__light__templates-posttemplate--long-prose',
    id: 'templates-posttemplate--long-prose',
    tier: 'templates',
  });

  const SETS: CaptureSet[] = [
    {
      label: SIDES.a,
      sha: 'f2570e1',
      branch: 'main',
      capturedAt: '2026-08-17',
      stories: 106,
    },
    {
      label: SIDES.b,
      sha: 'e0427b4',
      branch: 'main',
      capturedAt: '2026-08-13',
      stories: 104,
    },
  ];

  const A11Y_VARIANT = variant({
    key: 'atoms__desktop__light__atoms-badge--tones',
    id: 'atoms-badge--tones',
    bucket: 'a11y',
    overlapDiffPixels: 0,
    diffPixels: 0,
    violations: [{ id: 'color-contrast', nodes: 2 }],
  });

  const REPORT_SUMMARY: Summary = {
    schemaVersion: 1,
    exitCode: 1,
    thresholds: { maxDiffPixels: 40, maxDiffRatio: 0.0005 },
    env: { platform: 'linux', arch: 'arm64' },
    counts: { unchanged: 100, changed: 2, added: 0, removed: 0, errored: 0, a11y: 1 },
    warnings: [],
    variants: [CARD_VARIANT, PROSE, A11Y_VARIANT],
  };

  function renderReport(query = ''): void {
    setSearchParams(query);
    pushCalls.length = 0;

    render(
      <main>
        <ReportTemplate id={REPORT} report={REPORT_SUMMARY} sets={SETS} />
      </main>,
    );
  }

  const cardOf = (subject: Variant) =>
    screen.getByRole('article', { name: storyTitle(subject.id) });

  afterEach(() => {
    localStorage.clear();
    setPathname('/');
  });

  // The report draws no dialog of its own any more: a comparison is a route,
  // and its modal is the layout's slot — see comparison-route.test.tsx.
  it('draws no dialog, whatever the query string says', () => {
    // Arrange & Act
    renderReport(`story=${PROSE.key}&mode=slider`);

    // Assert
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('pushes the comparison a compare tool opened, with its mode', () => {
    // Arrange
    renderReport();

    // Act
    fireEvent.click(
      within(cardOf(PROSE)).getByRole('button', { name: 'slider overlay' }),
    );

    // Assert
    expect(pushCalls).toEqual([comparisonHref(REPORT, PROSE.key, 'slider')]);
  });

  it('pushes blink for the focused card on b', () => {
    // Arrange
    renderReport();
    cardOf(PROSE).focus();

    // Act
    fireEvent.keyDown(document, { key: 'b' });

    // Assert
    expect(pushCalls).toEqual([comparisonHref(REPORT, PROSE.key, 'blink')]);
  });

  // An accessibility failure is not in the pixels. A modal framing two
  // byte-identical shots would invite exactly the review that cannot clear it.
  it('opens nothing on an accessibility card', () => {
    // Arrange
    renderReport();
    cardOf(A11Y_VARIANT).focus();

    // Act
    fireEvent.keyDown(document, { key: 'b' });

    // Assert
    expect(pushCalls).toEqual([]);
  });

  // The walk keys belong to the report behind the modal. Left bound, `b` would
  // push a second comparison over the one the reviewer is reading.
  it('leaves the report keys alone while a comparison is open over it', () => {
    // Arrange
    setPathname(comparisonPath(REPORT, PROSE.key));
    renderReport();
    cardOf(PROSE).focus();

    // Act
    fireEvent.keyDown(document, { key: 'b' });

    // Assert
    expect(pushCalls).toEqual([]);
  });
});
