import { describe, expect, it } from 'vitest';

import { groupWorkspaces } from './groups';
import type { SidebarWorkspace } from './Sidebar';

const ws = (name: string, category: SidebarWorkspace['category']): SidebarWorkspace => ({
  name,
  href: `/${name}`,
  category,
  status: 'measured',
});

describe('groupWorkspaces', () => {
  it('orders the groups packages, apps, scripts whatever order the workspaces come in', () => {
    // Arrange
    const workspaces = [
      ws('scripts/', 'scripts'),
      ws('@gate/blog', 'apps'),
      ws('@gate/ui', 'packages'),
    ];

    // Act
    const groups = groupWorkspaces(workspaces);

    // Assert
    expect(groups.map((group) => group.label)).toEqual(['packages', 'apps', 'scripts']);
  });

  it('keeps the caller’s order inside a group', () => {
    // Arrange
    const workspaces = [
      ws('@gate/ui', 'packages'),
      ws('@gate/blog', 'apps'),
      ws('@gate/links', 'packages'),
    ];

    // Act
    const [packages] = groupWorkspaces(workspaces);

    // Assert
    expect(packages?.workspaces.map((workspace) => workspace.name)).toEqual([
      '@gate/ui',
      '@gate/links',
    ]);
  });

  it('lists the core packages first, and nowhere else', () => {
    // Arrange
    const workspaces = [
      ws('@gate/links', 'packages'),
      { ...ws('@gate/logger', 'packages'), core: true },
      { ...ws('@gate/ui', 'packages'), core: true },
    ];

    // Act
    const groups = groupWorkspaces(workspaces);

    // Assert
    expect(
      groups.map(({ label, workspaces: rows }) => [label, rows.map((row) => row.name)]),
    ).toEqual([
      ['core', ['@gate/logger', '@gate/ui']],
      ['packages', ['@gate/links']],
    ]);
  });

  it('lists the locked names under core alone, which they can hold on their own', () => {
    // Arrange
    const workspaces = [ws('@gate/blog', 'apps')];

    // Act
    const groups = groupWorkspaces(workspaces, ['@gate/logger']);

    // Assert
    expect(groups.map(({ label, locked }) => [label, locked])).toEqual([
      ['core', ['@gate/logger']],
      ['apps', []],
    ]);
  });

  it('leaves out a category with no workspace', () => {
    // Arrange
    const workspaces = [ws('@gate/ui', 'packages')];

    // Act
    const groups = groupWorkspaces(workspaces);

    // Assert
    expect(groups.map((group) => group.label)).toEqual(['packages']);
  });

  it('returns no group for no workspaces', () => {
    // Arrange & Act
    const groups = groupWorkspaces([]);

    // Assert
    expect(groups).toEqual([]);
  });
});
