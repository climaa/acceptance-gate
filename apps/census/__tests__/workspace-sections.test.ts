import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { withLayoutShift } from '@/app/_screens/layout-shift.ts';
import { WorkspaceScreen } from '@/components/WorkspaceScreen';
import { NO_FILTER } from '@/lib/filter.ts';
import { frameAt } from '@/lib/frame.ts';
import { homeView } from '@/lib/home.ts';
import { workspaceSlug } from '@/lib/workspace-address.ts';
import { WORKSPACE_SECTION, workspaceSections } from '@/lib/workspace-sections.ts';
import { workspaceView } from '@/lib/workspace.ts';
import { sample, SAMPLE_DAY } from './sample';

const committed = sample();
const { measurement } = committed;
const slugs = measurement.workspaces.map((ws) => workspaceSlug(measurement, ws));

describe('workspaceSections', () => {
  it.each(slugs)('lists, for %s, exactly the section headings its page draws', (slug) => {
    // Arrange
    const view = workspaceView(measurement, slug)!;
    const html = renderToStaticMarkup(createElement(WorkspaceScreen, { view }));

    // Act
    const keys = workspaceSections(view);

    // Assert
    const drawn = Object.values(WORKSPACE_SECTION)
      .map(({ id }) => id)
      .filter((id, i, ids) => ids.indexOf(id) === i && html.includes(`id="${id}"`));
    expect([...new Set(keys.map((key) => WORKSPACE_SECTION[key].id))].sort()).toEqual(
      drawn.sort(),
    );
  });

  it.each([
    ['ui', 'components', 'Components'],
    ['blog', 'screens', 'Screens'],
  ] as const)(
    'names %s’s inventory %s, as its page’s heading reads %s',
    (slug, key, heading) => {
      // Arrange
      const view = workspaceView(measurement, slug)!;
      const html = renderToStaticMarkup(createElement(WorkspaceScreen, { view }));

      // Act
      const keys = workspaceSections(view);

      // Assert
      expect(html).toMatch(new RegExp(`id="census-inventory-title"[^>]*>${heading}\\b`));
      expect(keys).toContain(key);
      expect(keys).not.toContain(key === 'screens' ? 'components' : 'screens');
    },
  );
});

describe('workspaceSections with a Layout shift card', () => {
  it('lists it after the states, under the heading its page draws', () => {
    // Arrange
    const shifted = withLayoutShift(committed);
    const view = workspaceView(shifted.measurement, 'blog')!;
    const html = renderToStaticMarkup(createElement(WorkspaceScreen, { view }));

    // Act
    const keys = workspaceSections(view);

    // Assert
    expect(keys).toEqual(['overview', 'health', 'gaps', 'states', 'shift', 'screens']);
    expect(html).toContain(`id="${WORKSPACE_SECTION.shift.id}"`);
  });
});

describe('frameAt on a workspace’s page', () => {
  const view = homeView(committed, SAMPLE_DAY);

  it('gives the current row its page’s sections as links, and no other row any', () => {
    // Arrange
    const blog = view.workspaces.find((ws) => ws.href === '/blog')!;

    // Act
    const frame = frameAt(view, NO_FILTER, '/blog');

    // Assert
    const current = frame.workspaces.find((ws) => ws.current)!;
    expect(current.sections).toEqual(
      blog.sections.map((key) => ({
        label: WORKSPACE_SECTION[key].label,
        href: `#${WORKSPACE_SECTION[key].id}`,
      })),
    );
    expect(current.sections[0]).toEqual({ label: 'overview', href: '#census-overview' });
    expect(frame.workspaces.filter((ws) => ws.sections.length > 0)).toHaveLength(1);
  });

  it('lists no sections on the home, where no workspace is current', () => {
    // Arrange & Act
    const frame = frameAt(view, NO_FILTER, '/');

    // Assert
    expect(frame.workspaces.every((ws) => ws.sections.length === 0)).toBe(true);
  });
});
