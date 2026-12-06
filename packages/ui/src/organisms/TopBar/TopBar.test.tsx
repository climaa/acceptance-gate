import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TopBar, type TopBarProps } from './TopBar';

// `globals` is off in vitest.config.ts, so Testing Library registers no automatic
// cleanup — without this every render stacks in the same document.
afterEach(cleanup);

const PROPS: TopBarProps = {
  breadcrumb: [
    { label: 'acceptance-gate', href: '/' },
    { label: 'pyramid', href: '/pyramid' },
    { label: 'Overview' },
  ],
  githubHref: 'https://github.com/climaa/acceptance-gate',
  onSearch: () => {},
  onMenuClick: () => {},
  menuExpanded: false,
  menuControls: 'census-sidebar',
};

const sidebarButton = () => screen.getByRole('button', { name: 'Sidebar' });

describe('TopBar', () => {
  it('reuses the Breadcrumb for the path, current page last', () => {
    // Arrange
    render(<TopBar {...PROPS} />);

    // Act
    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' });

    // Assert
    expect(trail.querySelector('[aria-current="page"]')?.textContent).toBe('Overview');
  });

  it('opens search from its trigger and advertises the ⌘K shortcut', () => {
    // Arrange
    const onSearch = vi.fn();
    render(<TopBar {...PROPS} onSearch={onSearch} />);
    const search = screen.getByRole('button', { name: 'Search' });

    // Act
    fireEvent.click(search);

    // Assert
    expect(onSearch).toHaveBeenCalledOnce();
    expect(search.getAttribute('aria-keyshortcuts')).toBe('Meta+K');
  });

  it('links to the repository on GitHub', () => {
    // Arrange
    render(<TopBar {...PROPS} />);

    // Act
    const github = screen.getByRole('link', { name: 'GitHub' });

    // Assert
    expect(github.getAttribute('href')).toBe('https://github.com/climaa/acceptance-gate');
  });

  it('carries the theme toggle', () => {
    // Arrange
    render(<TopBar {...PROPS} />);

    // Act
    const theme = screen.getByRole('button', { name: 'Dark theme' });

    // Assert
    expect(theme.getAttribute('aria-pressed')).toBe('false');
  });

  it('announces whether the sidebar its button controls is expanded', () => {
    // Arrange & Act
    render(<TopBar {...PROPS} menuExpanded />);

    // Assert
    expect(sidebarButton().getAttribute('aria-expanded')).toBe('true');
    expect(sidebarButton().getAttribute('aria-controls')).toBe('census-sidebar');
  });

  it('announces the sidebar as collapsed', () => {
    // Arrange & Act
    render(<TopBar {...PROPS} />);

    // Assert
    expect(sidebarButton().getAttribute('aria-expanded')).toBe('false');
  });

  it('hands the sidebar button press to the caller', () => {
    // Arrange
    const onMenuClick = vi.fn();
    render(<TopBar {...PROPS} onMenuClick={onMenuClick} />);

    // Act
    fireEvent.click(sidebarButton());

    // Assert
    expect(onMenuClick).toHaveBeenCalledOnce();
  });

  it('renders no sidebar button when there is no sidebar to toggle', () => {
    // Arrange & Act
    render(<TopBar {...PROPS} onMenuClick={undefined} />);

    // Assert
    expect(screen.queryByRole('button', { name: 'Sidebar' })).toBeNull();
  });

  it('renders no GitHub link without an href', () => {
    // Arrange & Act
    render(<TopBar {...PROPS} githubHref={undefined} />);

    // Assert
    expect(screen.queryByRole('link', { name: 'GitHub' })).toBeNull();
  });

  it('renders with zero axe violations', async () => {
    // Arrange
    const { container } = render(<TopBar {...PROPS} />);

    // Act
    const results = await axe.run(container, {
      runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
    });

    // Assert
    expect(results.violations).toEqual([]);
  });
});
