'use client';

import { clsx } from 'clsx';
import {
  type PointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';

import { Text } from '../../atoms/Text/Text';

const noop = () => {};

export interface DialogProps {
  /** Closed renders nothing — there is no hidden copy of the dialog in the page. */
  open: boolean;
  /**
   * Called by both dismissals — `Escape` and the close button — and by the
   * sheet's swipe. The dialog never closes itself: `open` stays the caller's.
   */
  onClose: () => void;
  /**
   * The dialog's accessible name, and its only one. Consumers are found by it —
   * `getByRole('dialog', { name: 'Confirm deletion' })` — so it says what the
   * dialog is for rather than what it looks like.
   */
  label: string;
  /**
   * The heading, drawn in the close button's row as an `h2`. Optional: a caller
   * that heads its content itself leaves it out and the row holds the button
   * alone.
   */
  title?: ReactNode;
  /**
   * `false` while the dialog must not be left, as with a save in flight: the
   * close button is disabled and `Escape` and the swipe do nothing. The caller
   * keeps its own controls in step. Defaults to `true`.
   */
  dismissible?: boolean;
  children: ReactNode;
  className?: string;
}

/**
 * Tab stops, in document order. Deliberately not filtered for visibility:
 * everything inside the surface is rendered by the caller and on screen, and a
 * filter that guessed would drop a control the trap has to keep.
 */
const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

const focusablesIn = (surface: HTMLElement) => [
  ...surface.querySelectorAll<HTMLElement>(FOCUSABLE),
];

/**
 * Where focus goes on open: the control the caller marked `data-autofocus`, the
 * field a dialog exists to fill, when it can take focus, else the first tab stop.
 * An attribute rather than React's `autoFocus`, which focuses on mount, before the
 * surface below runs and moves focus to its first stop.
 */
const initialFocusIn = (surface: HTMLElement) =>
  surface.querySelector<HTMLElement>(`[data-autofocus]:is(${FOCUSABLE})`) ??
  focusablesIn(surface)[0] ??
  surface;

/**
 * The wrap half of the trap. `Tab` leaves the trap from the last stop and
 * `Shift+Tab` from the first; each wraps to the other end, and every `Tab` in
 * between is left to the browser so the order inside stays the document's.
 */
const wrapTab = (surface: HTMLElement, event: KeyboardEvent) => {
  const stops = focusablesIn(surface);
  const first = stops[0];
  const last = stops.at(-1);
  const leavingFrom = event.shiftKey ? first : last;
  const wrapTo = event.shiftKey ? last : first;

  if (!wrapTo || surface.ownerDocument.activeElement !== leavingFrom) return;

  event.preventDefault();
  wrapTo.focus();
};

/** Nothing to subscribe to: whether a `document` exists never changes. */
const subscribeToNothing = () => () => {};

/**
 * Whether this render may portal: `false` on the server and through hydration,
 * `true` on every client render after it. Not `typeof document`, which is true on
 * hydration's own render and so disagrees with the server's empty markup — React
 * claims a portal's children from its container, finds no server node in
 * `<body>`, and reports a mismatch at the surface (#973). The server snapshot is
 * what hydration reads, and React re-renders with the client's once it is done,
 * as a client render the portal is free to join. Outside hydration the client
 * snapshot is read straight away, so a dialog opened by a click is in the
 * document in that same commit.
 */
const useCanPortal = () =>
  useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );

/** Downward travel on the grabber, in CSS pixels, that reads as "dismiss". */
const SWIPE_DISMISS_PX = 56;

/**
 * The sheet's swipe, as the three handlers the grabber spreads. Start and end
 * only — no move handler, so the sheet does not follow the finger. A drag that
 * travels down and comes back up ends where it started and dismisses nothing,
 * which is the whole of the cancel gesture.
 *
 * Where the gesture began is a ref rather than state: nothing rendered reads it,
 * so a re-render per pointer event would redraw the surface to record something
 * only the next pointer event will look at.
 */
const useSwipeDismiss = (onDismiss: () => void) => {
  const grabbedAt = useRef<number | null>(null);

  return {
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
      grabbedAt.current = event.clientY;
    },
    onPointerUp: (event: PointerEvent<HTMLDivElement>) => {
      const from = grabbedAt.current;

      grabbedAt.current = null;
      if (from !== null && event.clientY - from >= SWIPE_DISMISS_PX) onDismiss();
    },
    onPointerCancel: () => {
      grabbedAt.current = null;
    },
  };
};

/**
 * The system's modal surface: `role="dialog"` over a dimmed backdrop, focus
 * trapped inside it while it is open and returned to whatever opened it when it
 * closes.
 *
 * Below 768px the same component presents as a bottom sheet — grabber bar,
 * anchored to the bottom edge, controls within the thumb's reach. **That is
 * presentation and nothing else**: no prop selects it and no state records it,
 * the media query in Dialog.css does. The role, the accessible name, the trap
 * and the close button are the same markup in both — the swipe is a
 * convenience, the button is the accessible path.
 *
 * The backdrop is not a dismissal. Two ways out, both deliberate and both
 * announced; a click that lands anywhere outside is neither, and a confirm
 * dialog naming what it is about to delete is exactly the place a mis-click
 * must not resolve.
 *
 * It renders through a portal into `document.body` rather than where the caller
 * mounted it — see {@link DialogSurface}, which is where that is done and why.
 */
export function Dialog({ open, ...surfaceProps }: DialogProps) {
  // Everything the dialog does while it exists — the trap, the key listener, the
  // scroll lock — belongs to a component that only exists while it does. Guarding
  // each of those effects on `open` instead would leave the mounted/not-mounted
  // question answered in four places.
  if (!open) return null;

  return <DialogSurface {...surfaceProps} />;
}

function DialogSurface({
  onClose,
  label,
  title,
  dismissible = true,
  children,
  className,
}: Omit<DialogProps, 'open'>) {
  // A state node rather than a ref: the effects below need to run *once the
  // surface exists*, and a ref's mutation is not a dependency React can see.
  const [surface, setSurface] = useState<HTMLDivElement | null>(null);
  // The dismissals below read this rather than `onClose`, so a dialog that
  // cannot be left for now drops all three in one place.
  const dismiss = dismissible ? onClose : noop;
  const swipeToDismiss = useSwipeDismiss(dismiss);
  const canPortal = useCanPortal();

  // Focus in on open, back out on close. The opener is read at the moment the
  // surface appears and restored from the cleanup, so an unmount while open
  // returns focus too — a route change is as much a close as Escape is.
  useEffect(() => {
    if (!surface) return;

    const opener = surface.ownerDocument.activeElement;
    initialFocusIn(surface).focus();

    return () => {
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, [surface]);

  // On the document rather than on the surface: focus can legitimately sit on
  // <body> — after a click on the backdrop, say — and a handler bound to the
  // surface would never see the Escape that follows.
  useEffect(() => {
    if (!surface) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') return dismiss();
      if (event.key === 'Tab') wrapTab(surface, event);
    };

    const doc = surface.ownerDocument;
    doc.addEventListener('keydown', onKeyDown);
    return () => doc.removeEventListener('keydown', onKeyDown);
  }, [surface, dismiss]);

  // The page behind must not scroll under the sheet. Restored to whatever was
  // there before rather than to `''`, so a consumer that locks the body itself
  // gets its own value back.
  useEffect(() => {
    const { body } = document;
    const previous = body.style.overflow;

    body.style.overflow = 'hidden';
    return () => {
      body.style.overflow = previous;
    };
  }, []);

  const surfaceTree = (
    <div className={clsx('ds-dialog', className)}>
      <div className="ds-dialog__backdrop" />

      <div
        ref={setSurface}
        role="dialog"
        // True because of the portal below, and only because of it: nothing
        // outside this surface is `inert` or `aria-hidden`, so a dialog rendered
        // in place would be inside the very tree it declares is not content.
        aria-modal="true"
        aria-label={label}
        // Focusable only as a fallback: a dialog whose content has no tab stop
        // still has to be able to receive focus, or the trap has nowhere to put
        // it and the reader is left outside the thing they opened.
        tabIndex={-1}
        className="ds-dialog__surface"
      >
        {/* Out of the accessibility tree on purpose: a pointer affordance for one
            presentation. The close button below is the path every reader has, in
            both presentations. */}
        <div aria-hidden="true" className="ds-dialog__grabber" {...swipeToDismiss}>
          <span className="ds-dialog__grabber-bar" />
        </div>

        <div className="ds-dialog__header">
          {title && (
            <Text variant="heading-2" as="h2" className="ds-dialog__title">
              {title}
            </Text>
          )}
          <button
            type="button"
            aria-label="close"
            className="ds-dialog__close"
            disabled={!dismissible}
            onClick={onClose}
          >
            {/* The glyph is decorative — `aria-label` above is the whole name. */}
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <div className="ds-dialog__content">{children}</div>
      </div>
    </div>
  );

  // Into <body>, not where the consumer mounted it. Two things this buys, and
  // the first is the one that was already broken:
  //
  //  - The dialog's announcements are its own. A `role="alert"` inside a
  //    confirmation used to join the alerts of the page behind it, so a page
  //    already announcing something and a dialog refusing for that same reason
  //    were two alerts in one landmark — reachable by the ordinary path, since
  //    one condition draws both.
  //  - `aria-modal="true"` stops being a claim about a tree this dialog is
  //    inside. Nothing here marks the page `inert`, and a portal is how a modal
  //    gets out of the content it is modal over.
  //
  // Nothing else moves with it. `.ds-dialog` is `position: fixed; inset: 0` with
  // its own stacking context, so where in the document it hangs never decided
  // where it is drawn — the corpus's fullpage shots frame the same viewport.
  //
  // The guard is for the server, which has no `document` and no portal:
  // `react-dom/server` cannot render one at all. Reachable — a consumer can
  // restore an open dialog from the URL — so the dialog is client markup and the
  // surface arrives just after hydration, never during it: see useCanPortal.
  if (!canPortal) return null;

  return createPortal(surfaceTree, document.body);
}
