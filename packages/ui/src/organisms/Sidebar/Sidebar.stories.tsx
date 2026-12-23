import type { Meta, StoryObj } from '@storybook/react';

import { Sidebar } from './Sidebar';

/**
 * `visual-diff:fullpage`: the sidebar runs the viewport's height, which is what
 * its tiles draw, and below 768px it is a fixed drawer that adds no height to
 * `#storybook-root`. `Expanded` is the full column on desktop and the open
 * drawer on mobile; `Collapsed` is the rail on desktop and a closed drawer —
 * an empty page — on mobile. Sidebar.test.tsx holds the tag equal to
 * `FULLPAGE_TAG`; it is a literal because Storybook indexes CSF statically.
 * `Collapsed` carries `visual-diff:absent-mobile` (`MOBILE_ABSENT_TAG`) for the
 * same reason: its mobile shot is the closed drawer, and drawing nothing there is
 * the answer its empty token ledger records.
 */
const meta = {
  title: 'Organisms/Sidebar',
  component: Sidebar,
  tags: ['visual-diff:fullpage'],
  parameters: {
    layout: 'fullscreen',
    docs: { story: { inline: false, iframeHeight: 640 } },
  },
  args: {
    id: 'census-sidebar',
    repository: 'acceptance-gate',
    title: 'pyramid',
    collapsed: false,
    onCollapsedChange: () => {},
    // Pinned, so a release never moves a baseline.
    version: '1.0.0',
    versionHref: 'https://blog.carloslima.dev/changelog?utm_source=census#v1.0.0',
    dimensions: [
      { id: 'overview', label: 'Overview', href: '/', count: 23, current: true },
      { id: 'code', label: 'Unit', href: '/?dimension=code', count: 9 },
      { id: 'visual', label: 'Component', href: '/?dimension=visual', count: 12 },
      { id: 'acceptance', label: 'Acceptance', href: '/?dimension=acceptance', count: 2 },
      { id: 'health', label: 'Health', href: '/?dimension=health', count: 0 },
    ],
    workspaces: [
      {
        name: '@gate/ui',
        href: '/packages-ui',
        category: 'packages',
        core: true,
        status: 'measured',
      },
      {
        name: '@gate/links',
        href: '/packages-links',
        category: 'packages',
        status: 'unmeasured',
      },
      {
        name: '@gate/logger',
        href: '/packages-logger',
        category: 'packages',
        core: true,
        status: 'unmeasured',
      },
      {
        name: '@gate/visual-diff',
        href: '/packages-visual-diff',
        category: 'packages',
        core: true,
        status: 'unmeasured',
      },
      {
        name: '@gate/tsconfig',
        href: '/packages-tsconfig',
        category: 'packages',
        core: true,
        status: 'not-applicable',
      },
      {
        name: '@gate/visual-diff-ui',
        href: '/apps-visual-diff-ui',
        category: 'apps',
        status: 'measured',
      },
      { name: '@gate/blog', href: '/apps-blog', category: 'apps', status: 'unmeasured' },
      { name: '@gate/e2e', href: '/apps-e2e', category: 'apps', status: 'unmeasured' },
      {
        name: '@gate/manual',
        href: '/apps-manual',
        category: 'apps',
        status: 'unmeasured',
      },
      {
        name: '@gate/storybook',
        href: '/apps-storybook',
        category: 'apps',
        status: 'unmeasured',
      },
      { name: 'scripts/', href: '/scripts', category: 'scripts', status: 'unmeasured' },
    ],
  },
} satisfies Meta<typeof Sidebar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Expanded: Story = {};

export const Collapsed: Story = {
  tags: ['visual-diff:absent-mobile'],
  args: { collapsed: true },
};

/**
 * A child repository's sidebar: the core packages it leaves to its parent to measure,
 * and the parent's apps that serve its consoles, each locked under `core`.
 */
export const Locked: Story = {
  args: {
    repository: 'torn',
    title: 'census',
    workspaces: [
      {
        name: '@torn/ui-extend',
        href: '/ui-extend',
        category: 'packages',
        status: 'unmeasured',
      },
      { name: '@torn/web', href: '/web', category: 'apps', status: 'measured' },
      {
        name: '@torn/buildings',
        href: '/buildings',
        category: 'apps',
        status: 'unmeasured',
      },
      { name: 'scripts/', href: '/scripts', category: 'scripts', status: 'unmeasured' },
    ],
    locked: [
      '@torn/logger',
      '@torn/manual-kit',
      '@torn/tsconfig',
      '@torn/ui',
      '@torn/visual-diff',
      '@gate/census',
      '@gate/visual-diff-ui',
    ],
  },
};

/**
 * On a workspace's page its row is current and lists the page's sections, open,
 * under a chevron that folds them. Only the current row has one.
 */
export const WorkspaceSections: Story = {
  args: {
    workspaces: meta.args.workspaces.map((workspace) =>
      workspace.name === '@gate/logger'
        ? {
            ...workspace,
            current: true,
            sections: [
              { label: 'overview', href: '#census-overview' },
              { label: 'files', href: '#census-files-title' },
              { label: 'gaps', href: '#census-gaps-title' },
              { label: 'screens', href: '#census-inventory-title' },
            ],
          }
        : workspace,
    ),
  },
};
