'use client';

import { useEffect } from 'react';
import { REDUCED_MOTION } from '@/hooks/useMediaQuery';

/** The bar's section links, as `SetFilterBar` draws them. */
const JUMP = 'a.vd-set__jump';

/** A click the browser should keep: a new tab, a new window, a download. */
const isPlainClick = (event: MouseEvent) =>
  event.button === 0 &&
  !event.metaKey &&
  !event.ctrlKey &&
  !event.shiftKey &&
  !event.altKey &&
  !event.defaultPrevented;

/** The jump link a click landed on, and the heading it names, or nothing. */
function jumpOf(event: MouseEvent): { link: HTMLAnchorElement; section: Element } | null {
  if (!isPlainClick(event) || !(event.target instanceof Element)) return null;

  const link = event.target.closest<HTMLAnchorElement>(JUMP);
  const href = link?.getAttribute('href');
  if (!link || !href?.startsWith('#')) return null;

  const section = document.getElementById(decodeURIComponent(href.slice(1)));

  return section ? { link, section } : null;
}

/**
 * The set viewer's section jumps, kept out of the browser history.
 *
 * Renders nothing, like `SetFilterUrl` beside it: the links stay plain anchors
 * in a server component, so no JavaScript, a middle-click and copy-link still
 * work. A plain click is taken here instead, because the anchor's own jump
 * pushes a fragment entry the App Router did not create, and a shot opened
 * after it closes with `router.back()` onto that entry — the address changes
 * and the modal stays open (#1017). So the section is scrolled into view and
 * the fragment recorded with `replaceState`, which Next.js patches to keep the
 * entry's router state: the entry behind a shot is the set again.
 *
 * `replaceState` does not move `:target`, which is what `jumpMarkCss` marks the
 * jumped-to link by; the link is marked `aria-current="location"` instead, and
 * that rule outranks a `:target` the page loaded with.
 */
export function SetJumpLinks() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const jump = jumpOf(event);
      if (!jump) return;

      event.preventDefault();
      const still = window.matchMedia?.(REDUCED_MOTION).matches ?? false;
      jump.section.scrollIntoView({
        block: 'start',
        behavior: still ? 'auto' : 'smooth',
      });

      const { pathname, search } = window.location;
      window.history.replaceState(null, '', `${pathname}${search}#${jump.section.id}`);

      for (const link of document.querySelectorAll(JUMP))
        link.removeAttribute('aria-current');
      jump.link.setAttribute('aria-current', 'location');
    };

    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  return null;
}
