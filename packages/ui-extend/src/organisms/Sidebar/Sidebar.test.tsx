import { FULLPAGE_TAG, MOBILE_ABSENT_TAG } from '@gate/visual-diff/policy';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Sidebar, type SidebarProps } from './Sidebar';
import sidebarStories, * as sidebarStoryModule from './Sidebar.stories';

// `globals` is off in vitest.config.ts, so Testing Library registers no automatic
// cleanup — without this every render stacks in the same document.
afterEach(cleanup);

const PROPS: SidebarProps = {
  repository: 'acceptance-gate',
  title: 'pyramid',
  dimensions: [
    { id: 'overview', label: 'Overview', href: '/', count: 23, current: true },
    { id: 'code', label: 'Unit', href: '/?dimension=code', count: 9 },
    { id: 'health', label: 'Health', href: '/?dimension=health', count: 0 },
  ],
  workspaces: [
    { name: '@gate/ui', href: '/ui', category: 'packages', status: 'measured' },
    { name: '@gate/blog', href: '/blog', category: 'apps', status: 'unmeasured' },
    { name: 'scripts/', href: '/scripts', category: 'scripts', status: 'not-applicable' },
  ],
  collapsed: false,
  onCollapsedChange: () => {},
};

const VERSION = {
  version: '1.0.0',
  versionHref: 'https://blog.carloslima.dev/changelog?utm_source=census#v1.0.0',
} satisfies Partial<SidebarProps>;

const sidebarWith = (props: Partial<SidebarProps> = {}) => (
  <>
    <button type="button">Open navigation</button>
    <Sidebar {...PROPS} {...props} />
  </>
);

const opener = () => screen.getByRole('button', { name: 'Open navigation' });
const closeButton = () => screen.getByRole('button', { name: 'Close navigation' });

describe('Sidebar', () => {
  it('is a named navigation landmark', () => {
    // Arrange
    render(sidebarWith());

    // Act
    const nav = screen.getByRole('navigation', { name: 'Sidebar' });

    // Assert
    expect(nav).toBeTruthy();
  });

  it('links every dimension to its own href and marks the current one', () => {
    // Arrange
    render(sidebarWith());

    // Act
    const current = screen.getByRole('link', { name: /^Overview/ });

    // Assert
    expect(screen.getByRole('link', { name: /^Unit/ }).getAttribute('href')).toBe(
      '/?dimension=code',
    );
    expect(current.getAttribute('aria-current')).toBe('page');
  });

  it('shows a locked name as a disabled link that leads nowhere', () => {
    // Arrange
    render(sidebarWith({ locked: ['@gate/logger'] }));

    // Act
    const row = screen.getByRole('link', { name: '@gate/logger' });
    row.focus();

    // Assert
    expect(row.getAttribute('aria-disabled')).toBe('true');
    expect(row.hasAttribute('href')).toBe(false);
    expect(document.activeElement).not.toBe(row);
  });

  it('names the locked list after who measures it, apart from the rows that open', () => {
    // Arrange
    const own = {
      name: '@gate/ui',
      href: '/ui',
      category: 'packages',
      core: true,
      status: 'measured',
    } as const;
    render(sidebarWith({ workspaces: [own], locked: ['@gate/logger'] }));

    // Act
    const list = screen.getByRole('list', { name: 'Measured in parent repository' });

    // Assert
    expect(list.textContent).toBe('@gate/logger');
  });

  it('gives no reason when nothing is locked', () => {
    // Arrange & Act
    render(sidebarWith());

    // Assert
    expect(screen.queryByText('in parent')).toBeNull();
  });

  it('lists the locked names with no other workspace, and none on the rail', () => {
    // Arrange
    const props = { workspaces: [], locked: ['@gate/logger'] };
    const { rerender } = render(sidebarWith(props));
    const open = screen.queryByText('@gate/logger');

    // Act
    rerender(sidebarWith({ ...props, collapsed: true }));

    // Assert
    expect(open).not.toBeNull();
    expect(screen.queryByText('@gate/logger')).toBeNull();
  });

  it('groups the workspaces under their category headings, in category order', () => {
    // Arrange
    render(sidebarWith());

    // Act
    const headings = screen.getAllByRole('heading', { level: 3 });

    // Assert
    expect(headings.map((heading) => heading.textContent)).toEqual([
      'packages',
      'apps',
      'scripts',
    ]);
  });

  it.each([
    ['@gate/ui', 'code measured'],
    ['@gate/blog', 'code not measured'],
    ['scripts/', 'no code'],
  ])('says in text what the dot of %s means: %s', (name, text) => {
    // Arrange
    render(sidebarWith());

    // Act
    const link = screen.getByRole('link', { name: `${name}, ${text}` });

    // Assert
    expect(link.textContent).toBe(`${name}, ${text}`);
  });

  it('takes the id a toggle elsewhere names in aria-controls', () => {
    // Arrange
    render(sidebarWith({ id: 'census-sidebar' }));

    // Act
    const nav = screen.getByRole('navigation', { name: 'Sidebar' });

    // Assert
    expect(nav.id).toBe('census-sidebar');
  });

  it('keeps every dimension’s name in the collapsed rail, where only its icon shows', () => {
    // Arrange
    render(sidebarWith({ collapsed: true }));

    // Act
    const link = screen.getByRole('link', { name: /^Unit/ });

    // Assert
    expect(link).toBeTruthy();
  });

  it('drops the workspaces from the collapsed rail', () => {
    // Arrange & Act
    render(sidebarWith({ collapsed: true }));

    // Assert
    expect(screen.queryByRole('link', { name: /@gate\/ui/ })).toBeNull();
  });

  it('marks a dimension with gaps in the rail and leaves one with none bare', () => {
    // Arrange
    const { container } = render(sidebarWith({ collapsed: true }));

    // Act
    const badges = container.querySelectorAll('.ds-sidebar__badge');

    // Assert
    expect(badges).toHaveLength(2);
  });

  it('closes the drawer from its close button', () => {
    // Arrange
    const onCollapsedChange = vi.fn();
    render(sidebarWith({ onCollapsedChange }));

    // Act
    fireEvent.click(closeButton());

    // Assert
    expect(onCollapsedChange).toHaveBeenCalledWith(true);
  });

  it('closes the drawer from the scrim', () => {
    // Arrange
    const onCollapsedChange = vi.fn();
    const { container } = render(sidebarWith({ onCollapsedChange }));

    // Act
    fireEvent.click(container.querySelector('.ds-sidebar__scrim') as Element);

    // Assert
    expect(onCollapsedChange).toHaveBeenCalledWith(true);
  });

  it('renders no scrim while collapsed', () => {
    // Arrange & Act
    const { container } = render(sidebarWith({ collapsed: true }));

    // Assert
    expect(container.querySelector('.ds-sidebar__scrim')).toBeNull();
  });

  describe('opened from outside, as the drawer', () => {
    const openFromTrigger = (props: Partial<SidebarProps> = {}) => {
      const view = render(sidebarWith({ collapsed: true, ...props }));
      opener().focus();
      view.rerender(sidebarWith({ collapsed: false, ...props }));
      return view;
    };

    it('moves focus into the drawer, onto its close button', () => {
      // Arrange & Act
      openFromTrigger();

      // Assert
      expect(document.activeElement).toBe(closeButton());
    });

    it('returns focus to the trigger when it closes', () => {
      // Arrange
      const view = openFromTrigger();

      // Act
      view.rerender(sidebarWith({ collapsed: true }));

      // Assert
      expect(document.activeElement).toBe(opener());
    });

    it('closes on Escape', () => {
      // Arrange
      const onCollapsedChange = vi.fn();
      openFromTrigger({ onCollapsedChange });

      // Act
      fireEvent.keyDown(closeButton(), { key: 'Escape' });

      // Assert
      expect(onCollapsedChange).toHaveBeenCalledWith(true);
    });
  });

  describe('expanded from outside while its close button cannot take focus, as the desktop rail is', () => {
    // At desktop width Sidebar.css hides the close button, and a browser will not
    // focus a `display: none` element. jsdom computes no styles, so the stub
    // stands in for that.
    const expandFromTrigger = (props: Partial<SidebarProps> = {}) => {
      const view = render(sidebarWith({ collapsed: true, ...props }));
      vi.spyOn(closeButton(), 'focus').mockImplementation(() => {});
      opener().focus();
      view.rerender(sidebarWith({ collapsed: false, ...props }));
      return view;
    };

    it('leaves focus on the trigger rather than moving it into the sidebar', () => {
      // Arrange
      expandFromTrigger();

      // Act
      const focused = document.activeElement;

      // Assert
      expect(focused).toBe(opener());
    });

    it('ignores Escape, which would otherwise collapse an inline sidebar', () => {
      // Arrange
      const onCollapsedChange = vi.fn();
      expandFromTrigger({ onCollapsedChange });

      // Act
      fireEvent.keyDown(screen.getByRole('link', { name: /^Unit/ }), { key: 'Escape' });

      // Assert
      expect(onCollapsedChange).not.toHaveBeenCalled();
    });

    it('leaves focus on the trigger when it collapses again', () => {
      // Arrange
      const view = expandFromTrigger();

      // Act
      view.rerender(sidebarWith({ collapsed: true }));

      // Assert
      expect(document.activeElement).toBe(opener());
    });
  });

  it.each([false, true])(
    'renders with zero axe violations (collapsed: %s)',
    async (collapsed) => {
      // Arrange
      const { container } = render(sidebarWith({ collapsed, ...VERSION }));

      // Act
      const results = await axe.run(container, {
        runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
      });

      // Assert
      expect(results.violations).toEqual([]);
    },
  );

  it('is shot whole-page, the viewport its tiles are drawn at', () => {
    // Arrange & Act & Assert
    expect(sidebarStories.tags).toEqual([FULLPAGE_TAG]);
  });

  it('declares the closed drawer, and only it, as drawing nothing on mobile', () => {
    // Arrange
    const stories: Record<string, { tags?: readonly string[] }> = sidebarStoryModule;

    // Act
    const tagged = Object.entries(stories)
      .filter(([, story]) => story?.tags?.includes(MOBILE_ABSENT_TAG))
      .map(([name]) => name);

    // Assert
    expect(tagged).toEqual(['Collapsed']);
  });

  it('labels its brand link with the repository and title', () => {
    // Arrange
    render(sidebarWith());

    // Act
    const nav = screen.getByRole('navigation', { name: 'Sidebar' });

    // Assert
    expect(
      within(nav).getByRole('link', { name: /acceptance-gate.*pyramid/ }),
    ).toBeTruthy();
  });

  it('links the version at its foot to its release notes, the visible text first', () => {
    // Arrange
    render(sidebarWith(VERSION));

    // Act
    const link = screen.getByRole('link', { name: 'v1.0.0, release notes' });

    // Assert
    expect(link.getAttribute('href')).toBe(VERSION.versionHref);
    expect(link.getAttribute('target')).toBeNull();
  });

  it('names what the version leads to when the host says', () => {
    // Arrange
    render(sidebarWith({ ...VERSION, versionNotes: 'this repository’s releases' }));

    // Act
    const link = screen.getByRole('link', { name: 'v1.0.0, this repository’s releases' });

    // Assert
    expect(link.getAttribute('href')).toBe(VERSION.versionHref);
  });

  it('keeps the link’s description out of the version a reader copies', () => {
    // Arrange
    render(sidebarWith(VERSION));

    // Act
    const link = screen.getByRole('link', { name: 'v1.0.0, release notes' });

    // Assert
    expect(link.textContent).toBe('v1.0.0');
  });

  it('shows the version as plain text when it leads nowhere', () => {
    // Arrange
    render(sidebarWith({ version: '1.0.0' }));

    // Act
    const text = screen.getByText('v1.0.0');

    // Assert
    expect(text.closest('a')).toBeNull();
  });

  it('drops the version from the collapsed rail, where it would be a hidden tab stop', () => {
    // Arrange
    render(sidebarWith({ ...VERSION, collapsed: true }));

    // Act
    const version = screen.queryByText('v1.0.0');

    // Assert
    expect(version).toBeNull();
  });

  it('draws no foot without a version', () => {
    // Arrange
    const { container } = render(sidebarWith());

    // Act
    const foot = container.querySelector('.ds-sidebar__foot');

    // Assert
    expect(foot).toBeNull();
  });
  describe('the current workspace’s sections', () => {
    const SECTIONS = [
      { label: 'overview', href: '#census-overview' },
      { label: 'gaps', href: '#census-gaps-title' },
    ];
    const blogWith = (current: boolean): SidebarProps['workspaces'] =>
      PROPS.workspaces.map((ws) =>
        ws.name === '@gate/blog' ? { ...ws, current, sections: SECTIONS } : ws,
      );
    const toggle = () => screen.getByRole('button', { name: 'Sections of @gate/blog' });

    it('lists them open under the current row, beside a chevron that says so', () => {
      // Arrange
      render(sidebarWith({ workspaces: blogWith(true) }));

      // Act
      const list = document.getElementById(toggle().getAttribute('aria-controls') ?? '');
      const links = within(list as HTMLElement).getAllByRole('link');

      // Assert
      expect(toggle().getAttribute('aria-expanded')).toBe('true');
      expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
        ['#overview', '#census-overview'],
        ['#gaps', '#census-gaps-title'],
      ]);
    });

    it('folds them from the chevron', () => {
      // Arrange
      render(sidebarWith({ workspaces: blogWith(true) }));

      // Act
      fireEvent.click(toggle());

      // Assert
      const list = document.getElementById(toggle().getAttribute('aria-controls') ?? '');
      expect(toggle().getAttribute('aria-expanded')).toBe('false');
      expect(list?.hidden).toBe(true);
    });

    it('draws no chevron on a row that is not current', () => {
      // Arrange
      render(sidebarWith({ workspaces: blogWith(false) }));

      // Act
      const chevron = screen.queryByRole('button', { name: 'Sections of @gate/blog' });

      // Assert
      expect(chevron).toBeNull();
      expect(screen.queryByRole('link', { name: 'gaps' })).toBeNull();
    });

    it('leaves the desktop column open when a section is followed', () => {
      // Arrange
      const onCollapsedChange = vi.fn();
      render(sidebarWith({ workspaces: blogWith(true), onCollapsedChange }));

      // Act
      fireEvent.click(screen.getByRole('link', { name: 'gaps' }));

      // Assert
      expect(onCollapsedChange).not.toHaveBeenCalled();
    });

    it('closes the drawer on a section, and leaves focus with the jump, not the trigger', () => {
      // Arrange
      const onCollapsedChange = vi.fn();
      const props = { workspaces: blogWith(true), onCollapsedChange };
      const view = render(sidebarWith({ collapsed: true, ...props }));
      opener().focus();
      view.rerender(sidebarWith({ collapsed: false, ...props }));

      // Act
      fireEvent.click(screen.getByRole('link', { name: 'gaps' }));
      view.rerender(sidebarWith({ collapsed: true, ...props }));

      // Assert
      expect(onCollapsedChange).toHaveBeenCalledWith(true);
      expect(document.activeElement).not.toBe(opener());
    });
  });
});
