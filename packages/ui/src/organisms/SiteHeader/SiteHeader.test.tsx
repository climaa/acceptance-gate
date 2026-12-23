import { cleanup, render, screen, within } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { SiteHeader } from './SiteHeader';

// `globals` is off in vitest.config.ts, so Testing Library registers no automatic
// cleanup — without this every render stacks in the same document and the queries
// below match the previous test's DOM.
afterEach(cleanup);

// Stands in for `next/link`, which packages/ui may not depend on (see SiteHeader.tsx).
// This is the shape the blog composes — a component of its own rendering an anchor.
function RouterLink(props: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a data-routed="true" {...props} />;
}

const NAV = [
  { label: 'Blog', href: '/blog' },
  { label: 'About', href: '/about' },
];

describe('SiteHeader', () => {
  it('renders the brand as a link home', () => {
    // Arrange
    render(<SiteHeader brand="Carlos Lima" nav={NAV} />);

    // Act
    const brand = screen.getByRole('link', { name: 'Carlos Lima' });

    // Assert
    expect(brand.getAttribute('href')).toBe('/');
  });

  it('points the brand at a caller-supplied brandHref', () => {
    // Arrange
    render(<SiteHeader brand="Carlos Lima" brandHref="/home" nav={NAV} />);

    // Act
    const brand = screen.getByRole('link', { name: 'Carlos Lima' });

    // Assert
    expect(brand.getAttribute('href')).toBe('/home');
  });

  it('renders one nav link per entry, in order', () => {
    // Arrange
    render(<SiteHeader brand="Carlos Lima" nav={NAV} />);

    // Act
    const links = within(screen.getByRole('navigation')).getAllByRole('link');

    // Assert
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Blog', '/blog'],
      ['About', '/about'],
    ]);
  });

  // The landmarks are the elements' own: a `role` spelled out here would only
  // repeat what `<header>` and `<nav>` already report.
  it('nests the nav landmark inside the banner, neither carrying a role attribute', () => {
    // Arrange
    render(<SiteHeader brand="Carlos Lima" nav={NAV} />);

    // Act
    const banner = screen.getByRole('banner');
    const nav = screen.getByRole('navigation');

    // Assert
    expect(banner.contains(nav)).toBe(true);
    expect(banner.hasAttribute('role')).toBe(false);
    expect(nav.hasAttribute('role')).toBe(false);
  });

  it('renders the theme toggle', () => {
    // Arrange
    render(<SiteHeader brand="Carlos Lima" nav={NAV} />);

    // Act
    const toggle = screen.getByRole('button', { name: 'Dark theme' });

    // Assert
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
  });

  // The entire point of the component: a keyboard user's first tab must reach the
  // skip link, so it has to precede the brand, the nav and the toggle in the DOM.
  it('renders the skip link as the first focusable element', () => {
    // Arrange
    const { container } = render(<SiteHeader brand="Carlos Lima" nav={NAV} />);

    // Act
    const focusable = container.querySelectorAll('a[href], button');

    // Assert
    expect(focusable[0]).toBe(screen.getByRole('link', { name: 'Skip to content' }));
  });

  it('points the skip link at a caller-supplied target id', () => {
    // Arrange
    render(<SiteHeader brand="Carlos Lima" nav={NAV} skipTargetId="content" />);

    // Act
    const skip = screen.getByRole('link', { name: 'Skip to content' });

    // Assert
    expect(skip.getAttribute('href')).toBe('#content');
  });

  // Edge case: an empty nav must not leave an empty landmark behind — a `<nav>`
  // with nothing in it is announced by assistive tech and navigable to.
  it('renders no nav landmark when nav is empty', () => {
    // Arrange
    render(<SiteHeader brand="Carlos Lima" nav={[]} />);

    // Act
    const nav = screen.queryByRole('navigation');

    // Assert
    expect(nav).toBeNull();
    expect(screen.getByRole('button', { name: 'Dark theme' })).not.toBeNull();
  });

  it('renders every brand and nav link as the component given by `as`', () => {
    // Arrange
    render(<SiteHeader as={RouterLink} brand="Carlos Lima" nav={NAV} />);

    // Act
    const routed = screen
      .getAllByRole('link')
      .filter((link) => link.dataset.routed === 'true');

    // Assert
    expect(routed.map((link) => link.getAttribute('href'))).toEqual([
      '/',
      '/blog',
      '/about',
    ]);
  });

  it('renders an element brand verbatim', () => {
    // Arrange
    render(<SiteHeader brand={<span data-testid="wordmark">CL</span>} nav={NAV} />);

    // Act
    const brand = screen.getByRole('link', { name: 'CL' });

    // Assert
    expect(brand.querySelector('[data-testid="wordmark"]')).not.toBeNull();
  });

  it('carries only the ds-site-header class by default', () => {
    // Arrange
    const { container } = render(<SiteHeader brand="Carlos Lima" nav={NAV} />);

    // Act
    const header = container.firstElementChild;

    // Assert
    // Exact, not `toContain`: an omitted `className` must be filtered out
    // rather than joined in as a trailing empty or `undefined` class.
    expect(header?.className).toBe('ds-site-header');
  });

  it('appends a caller-supplied className to the base class', () => {
    // Arrange
    const { container } = render(
      <SiteHeader brand="Carlos Lima" className="u-mb-4" nav={NAV} />,
    );

    // Act
    const header = container.firstElementChild;

    // Assert
    expect(header?.className).toBe('ds-site-header u-mb-4');
  });

  it('puts the caller\u2019s end content where the theme toggle would be', () => {
    // Arrange
    render(
      <SiteHeader brand="Field notes" end={<button type="button">Sign out</button>} />,
    );

    // Act
    screen.getByRole('button', { name: 'Sign out' });

    // Assert
    expect(screen.queryByRole('button', { name: 'Dark theme' })).toBeNull();
  });

  it('renders a second row below the brand, inside the banner', () => {
    // Arrange
    render(
      <SiteHeader brand="Field notes">
        <p>Second row</p>
      </SiteHeader>,
    );

    // Act
    const banner = screen.getByRole('banner');
    const row = within(banner).getByText('Second row');
    const brand = within(banner).getByRole('link', { name: 'Field notes' });

    // Assert
    // Below the brand in document order, and so in reading order.
    expect(
      brand.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});
