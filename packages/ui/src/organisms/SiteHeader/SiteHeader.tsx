import { clsx } from 'clsx';
import type { ElementType, ReactNode } from 'react';

import { Link, SkipLink, ThemeToggle } from '../../atoms';

export interface SiteNavItem {
  label: string;
  href: string;
}

export interface SiteHeaderProps {
  /**
   * The brand's content — a wordmark, a logo node. It is a slot for content, not
   * for a link of the caller's own: the header wraps it in a `Link` so `as` below
   * is the single place an app names its router link.
   */
  brand: ReactNode;
  /** Where the brand points. Defaults to the site root. */
  brandHref?: string;
  nav?: SiteNavItem[];
  /**
   * The element or component every link in the header renders as, forwarded to
   * `Link`. An app names its router link once here — `as={NextLink}` — rather
   * than per item, and this package still depends on no framework.
   *
   * Not generic the way `Link` is: this organism passes a fixed set of props to
   * the elements it builds, so there is nothing for the caller's element type to
   * widen.
   */
  as?: ElementType;
  /** Id (without the leading `#`) the skip link jumps to. Defaults to `main`. */
  skipTargetId?: string;
  /**
   * How wide the inner row runs. `measure` caps it at `--width-container`, which
   * is right for a page meant to be read; `full` lets it span the window, for an
   * app whose own content does the same — a header centred above edge-to-edge
   * content reads as a different page from the one under it.
   */
  container?: 'measure' | 'full';
  /**
   * What sits at the row's end, after the nav. Defaults to the theme toggle; an
   * app with controls of its own passes them instead.
   */
  end?: ReactNode;
  /** A second row under the brand's, inside the same banner and container. */
  children?: ReactNode;
  className?: string;
}

/**
 * The page's top bar: brand on the left, nav and the theme switch on the right.
 *
 * `SkipLink` comes first inside the landmark because the header is the first
 * thing on the page — that ordering is what makes it the first tab stop, which
 * is the whole reason the atom exists.
 */
export function SiteHeader({
  brand,
  brandHref = '/',
  nav = [],
  as,
  skipTargetId,
  container = 'measure',
  end = <ThemeToggle />,
  children,
  className,
}: SiteHeaderProps) {
  const containerClass = clsx(
    'ds-container',
    container === 'full' && 'ds-container--full',
  );

  return (
    <header className={clsx('ds-site-header', className)}>
      <SkipLink targetId={skipTargetId} />

      <div className={clsx(containerClass, 'ds-site-header__inner')}>
        <Link as={as} href={brandHref} className="ds-site-header__brand">
          {brand}
        </Link>

        <div className="ds-site-header__end">
          {/* An empty nav renders no landmark at all: a `<nav>` with nothing in
              it is still announced and still navigable to. */}
          {nav.length > 0 && (
            <nav className="ds-site-header__nav">
              {/* Muted, the quieter of the two tones: the nav sits beside the
                  brand and should not compete with it for the reader's eye. */}
              {nav.map((item) => (
                <Link key={item.href} as={as} href={item.href} tone="muted">
                  {item.label}
                </Link>
              ))}
            </nav>
          )}

          {end}
        </div>
      </div>

      {children && (
        <div className={clsx(containerClass, 'ds-site-header__below')}>{children}</div>
      )}
    </header>
  );
}
