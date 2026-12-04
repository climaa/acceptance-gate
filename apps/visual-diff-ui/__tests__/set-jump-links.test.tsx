// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.tsx` include means tsc typechecks this file.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SetJumpLinks } from '../components/SetJumpLinks';

/**
 * Regression for #1017, the double close.
 *
 * 1. Open `/set/baselines`.
 * 2. Click the `Screens / Visual-diff-ui` jump link: the address becomes
 *    `/set/baselines#vd-tier-screens-visual-diff-ui`.
 * 3. Open a shot: it opens as the intercepted modal.
 * 4. Click `close`: the address went back to the fragment, and the dialog
 *    stayed open.
 * 5. Click `close` again: only then did it close, at the top of the set.
 *
 * The jump link was a plain anchor, so its click pushed a fragment entry the
 * App Router did not create, and `ShotView`'s `router.back()` popped onto that
 * entry instead of the set. A jump now records its fragment with
 * `replaceState`, so the entry behind a shot is the set. The `next/navigation`
 * stub is not reactive, so the modal staying mounted is checked in a browser;
 * what is pinned here is that a jump pushes nothing.
 */

const ANCHOR = 'vd-tier-screens-visual-diff-ui';

function Page() {
  return (
    <>
      <nav aria-label="sections">
        <a className="vd-set__jump" href={`#${ANCHOR}`}>
          Screens / Visual-diff-ui
        </a>
        <a className="vd-set__jump" href="#vd-tier-atoms">
          Atoms
        </a>
      </nav>
      <h2 id="vd-tier-atoms">Atoms</h2>
      <h2 id={ANCHOR}>Screens</h2>
      <SetJumpLinks />
    </>
  );
}

const scrollIntoView = vi.fn();

beforeEach(() => {
  Element.prototype.scrollIntoView = scrollIntoView;
  window.history.replaceState(null, '', '/set/baselines?theme=dark');
});

afterEach(() => {
  cleanup();
  scrollIntoView.mockClear();
  vi.restoreAllMocks();
});

describe('a section jump link', () => {
  it('scrolls to its section and records the fragment without pushing a history entry', () => {
    // Arrange
    render(<Page />);
    const push = vi.spyOn(window.history, 'pushState');
    const replace = vi.spyOn(window.history, 'replaceState');
    const length = window.history.length;

    // Act
    const proceeded = fireEvent.click(
      screen.getByRole('link', { name: 'Screens / Visual-diff-ui' }),
    );

    // Assert
    expect(proceeded).toBe(false);
    expect(push).not.toHaveBeenCalled();
    expect(window.history.length).toBe(length);
    expect(replace).toHaveBeenCalledWith(null, '', `/set/baselines?theme=dark#${ANCHOR}`);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts[0]).toBe(document.getElementById(ANCHOR));
  });

  it('marks the link it jumped through as the current location, and only that one', () => {
    // Arrange
    render(<Page />);

    // Act
    fireEvent.click(screen.getByRole('link', { name: 'Atoms' }));
    fireEvent.click(screen.getByRole('link', { name: 'Screens / Visual-diff-ui' }));

    // Assert
    expect(
      screen
        .getByRole('link', { name: 'Screens / Visual-diff-ui' })
        .getAttribute('aria-current'),
    ).toBe('location');
    expect(screen.getByRole('link', { name: 'Atoms' }).hasAttribute('aria-current')).toBe(
      false,
    );
  });

  it('scrolls instantly for a reader who asked for reduced motion', () => {
    // Arrange
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as never;
    render(<Page />);

    // Act
    fireEvent.click(screen.getByRole('link', { name: 'Atoms' }));

    // Assert
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'auto' });
    // @ts-expect-error jsdom has no matchMedia; restore its absence.
    delete window.matchMedia;
  });

  it.each([
    ['meta', { metaKey: true }],
    ['ctrl', { ctrlKey: true }],
    ['shift', { shiftKey: true }],
    ['middle', { button: 1 }],
  ])('leaves a %s-click to the browser', (_name, init) => {
    // Arrange
    render(<Page />);
    const replace = vi.spyOn(window.history, 'replaceState');

    // Act
    const proceeded = fireEvent.click(screen.getByRole('link', { name: 'Atoms' }), init);

    // Assert
    expect(proceeded).toBe(true);
    expect(replace).not.toHaveBeenCalled();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});
