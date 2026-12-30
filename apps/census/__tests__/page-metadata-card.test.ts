// @vitest-environment jsdom
import { act, createElement } from 'react';
import { describe, expect, it } from 'vitest';

import { withPageMetadata } from '@/app/_screens/page-metadata.ts';
import { PageMetadata } from '@/components/PageMetadata';
import { FEATURE_MAP, type FeatureMap } from '@/lib/features.ts';
import { deriveGaps } from '@/lib/gaps.ts';
import type { PageMetadata as Read, Workspace } from '@/lib/measurement.ts';
import { pageMetadataView } from '@/lib/page-metadata-view.ts';
import { validateMeasurement } from '@/lib/validate.ts';
import { workspaceSections } from '@/lib/workspace-sections.ts';
import { workspaceView } from '@/lib/workspace.ts';
import { clipboardHarness } from './clipboard-harness';
import { sample } from './sample';

const committed = withPageMetadata(sample());
const { measurement, map } = committed;
const page = workspaceView(measurement, 'blog', map)!;
const card = page.pageMetadata!;
const blog = measurement.workspaces.find(({ path }) => path === 'apps/blog')!;

/** The blog with this metadata in place of the story's. */
function blogWith(pageMetadata: Read | undefined): Workspace {
  const visual = blog.dimensions.visual;
  if (visual.state !== 'measured') throw new Error('expected a measured Visual');
  return {
    ...blog,
    dimensions: { ...blog.dimensions, visual: { ...visual, pageMetadata } },
  };
}

const LAYOUT = 'app/layout.tsx';
const WHOLE: Read = {
  metadataBase: true,
  layout: LAYOUT,
  routes: [{ route: '/', source: 'own' }],
};
const BASELESS: Read = { ...WHOLE, metadataBase: false };
const LEANING: Read = {
  ...WHOLE,
  routes: [...WHOLE.routes, { route: '/a', source: 'inherited', from: LAYOUT }],
};

describe('pageMetadataView', () => {
  it('counts every route by its source, and what is left to fix', () => {
    // Arrange & Act & Assert
    expect(card.counts).toEqual([
      { source: 'own', count: 4 },
      { source: 'inherited', count: 10 },
      { source: 'none', count: 2 },
    ]);
    expect(card.badges).toEqual([{ label: '13 gaps', tone: 'danger' }]);
    expect(card.missing?.heading).toBe('12 routes without their own metadata');
    expect(card.base?.text).toBe('metadataBase, in app/[locale]/layout.tsx');
  });

  it('groups the routes by where they lean, uncovered first, ten before the fold', () => {
    // Arrange & Act
    const groups = card.missing!.groups.map(({ label, rows, folded }) => [
      label,
      rows.length,
      folded?.rows.length ?? 0,
    ]);

    // Assert
    expect(groups).toEqual([
      ['none, in the page or a layout', 2, 0],
      ['inherited from app/[locale]/account/layout.tsx', 4, 0],
      ['inherited from app/[locale]/layout.tsx', 4, 2],
    ]);
  });

  it('says no gap is left in a neutral badge: the served fields are not read', () => {
    // Arrange & Act
    const view = pageMetadataView(blogWith(WHOLE), map)!;

    // Assert
    expect(view.badges).toEqual([{ label: '0 gaps' }, { label: 'metadataBase set' }]);
    expect([view.missing, view.base]).toEqual([null, null]);
    expect(view.caption).toBe(
      'Where the title, description and link preview of 1 route in blog come from, read from its files.',
    );
  });

  it('leaves out a route the map says why, and says how many go without', () => {
    // Arrange
    const exempting = { ...map, noMetadata: { 'apps/blog': { '/a': 'Behind a login' } } };

    // Act
    const view = pageMetadataView(blogWith(LEANING), exempting)!;

    // Assert
    expect(view.badges[0]).toEqual({ label: '0 gaps' });
    expect(view.missing).toBeNull();
    expect(view.counts[1]).toEqual({ source: 'inherited', count: 1 });
    expect(view.caption).toContain('1 route goes without on purpose.');
  });

  it('asks for no setting of an app the map says why, and does not say it is set', () => {
    // Arrange
    const exempting = { ...map, noMetadataBase: { 'apps/blog': 'No address' } };

    // Act
    const view = pageMetadataView(blogWith(BASELESS), exempting)!;

    // Assert
    expect(view.base).toBeNull();
    expect(view.badges).toEqual([{ label: '0 gaps' }]);
  });

  it('still asks for the setting when the map says why for another app', () => {
    // Arrange
    const exempting = { ...map, noMetadataBase: { 'apps/manual': 'No address' } };

    // Act
    const view = pageMetadataView(blogWith(BASELESS), exempting)!;

    // Assert
    expect(view.base?.heading).toBe('1 setting missing');
    expect(view.badges).toEqual([{ label: '1 gap', tone: 'danger' }]);
  });

  it('names a workspace outside the map by its own name', () => {
    // Arrange & Act
    const view = pageMetadataView(blogWith(LEANING), { ...FEATURE_MAP, apps: {} })!;

    // Assert
    expect(view.caption).toContain('2 routes in @gate/blog');
    expect(view.missing?.heading).toBe('1 route without its own metadata');
  });

  it('is nothing for a measurement written before metadata was read', () => {
    // Arrange & Act & Assert
    expect(pageMetadataView(blogWith(undefined))).toBeNull();
  });
});

describe('the metadata gaps', () => {
  const idsOf = (read: Read | undefined, exemptions: Partial<FeatureMap> = {}) =>
    deriveGaps(
      [blogWith(read)],
      { 'apps/blog': { incomplete: [], unstoried: [], routes: [], pageMetadata: read } },
      { ...map, ...exemptions },
    )
      .filter(({ kind }) => kind.startsWith('metadata-'))
      .map(({ id, title }) => [id, title]);

  it('are one per route without its own, saying where it leans, and one for the setting', () => {
    // Arrange
    const read: Read = {
      ...LEANING,
      metadataBase: false,
      routes: [...LEANING.routes, { route: '/b', source: 'none' }],
    };

    // Act
    const gaps = idsOf(read);

    // Assert
    expect(gaps).toEqual([
      [
        'metadata-missing:apps/blog:/a',
        '@gate/blog: /a has no metadata of its own, only what app/layout.tsx states',
      ],
      [
        'metadata-missing:apps/blog:/b',
        '@gate/blog: /b has no metadata, in its page or a layout',
      ],
      ['metadata-base-missing:apps/blog', '@gate/blog: no layout sets metadataBase'],
    ]);
  });

  it('are none for a whole app, one never read, or a route the map says why', () => {
    // Arrange
    const reason = { noMetadata: { 'apps/blog': { '/a': 'Behind a login' } } };

    // Act
    const gaps = [idsOf(WHOLE), idsOf(undefined), idsOf(LEANING, reason)];

    // Assert
    expect(gaps).toEqual([[], [], []]);
  });

  it('leave out the setting of an app the map says why, and keep its routes', () => {
    // Arrange
    const reason = { noMetadataBase: { 'apps/blog': 'No published address' } };

    // Act
    const gaps = idsOf({ ...LEANING, metadataBase: false }, reason);

    // Assert
    expect(gaps.map(([id]) => id)).toEqual(['metadata-missing:apps/blog:/a']);
  });

  it('keep the setting of an app when the map says why for another', () => {
    // Arrange
    const reason = { noMetadataBase: { 'apps/manual': 'No published address' } };

    // Act
    const gaps = idsOf(BASELESS, reason);

    // Assert
    expect(gaps.map(([id]) => id)).toEqual(['metadata-base-missing:apps/blog']);
  });

  it('lead back to the card, on a page the validators take', () => {
    // Arrange
    const rows = page.gaps.groups
      .flatMap((group) => group.rows)
      .filter(({ kind }) => kind.startsWith('metadata-'));

    // Act
    const problems = validateMeasurement(measurement, map);

    // Assert
    expect(problems).toEqual([]);
    expect(rows).toHaveLength(13);
    expect(new Set(rows.map(({ seeIn }) => seeIn?.label))).toEqual(
      new Set(['See it in Metadata']),
    );
    expect(rows[0]?.seeIn?.href).toBe('#census-metadata-title');
    expect(workspaceSections(page)).toContain('metadata');
  });
});

describe('the metadata gaps of an audit that measures no Visual', () => {
  it('offer no way back to a card the page does not draw', () => {
    // Arrange
    const visual = {
      dimension: 'visual',
      state: 'unmeasured',
      reason: 'level 1',
    } as const;
    const audited = {
      ...measurement,
      workspaces: measurement.workspaces.map((ws) =>
        ws === blog ? { ...ws, dimensions: { ...ws.dimensions, visual } } : ws,
      ),
    };

    // Act
    const view = workspaceView(audited, 'blog', map)!;

    // Assert
    const rows = view.gaps.groups
      .flatMap((group) => group.rows)
      .filter(({ kind }) => kind.startsWith('metadata-'));
    expect(view.pageMetadata).toBeNull();
    expect(rows).toHaveLength(13);
    expect(rows.every(({ seeIn }) => seeIn === undefined)).toBe(true);
  });
});

describe('PageMetadata', () => {
  const { writeText, render, find } = clipboardHarness();
  const all = (selector: string) => [
    ...document.body.querySelectorAll<HTMLElement>(selector),
  ];

  it('is headed by its title, where the sidebar and a gap’s link land', () => {
    // Arrange & Act
    render(createElement(PageMetadata, { view: card }));

    // Assert
    const heading = find('h2')!;
    expect(heading.textContent).toBe('Metadata · Next.js');
    expect([heading.id, heading.tabIndex]).toEqual(['census-metadata-title', -1]);
  });

  it('folds the routes past the tenth behind a native control that says how many', () => {
    // Arrange & Act
    render(createElement(PageMetadata, { view: card }));

    // Assert
    const fold = find('details')!;
    expect(fold.hasAttribute('open')).toBe(false);
    expect(fold.querySelector('summary')?.textContent).toBe(
      'Show 2 more routesHide 2 routes',
    );
    expect([...fold.querySelectorAll('li')].map((li) => li.textContent)).toEqual([
      '/[locale]/series/[series]',
      '/[locale]/tags/[tag]',
    ]);
  });

  it('copies one prompt for a whole group, its folded routes included', async () => {
    // Arrange
    render(createElement(PageMetadata, { view: card }));
    const buttons = all('button');

    // Act
    await act(async () => buttons[2]!.click());

    // Assert
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Copy /sc:implement prompt for 2 routes: none, in the page or a layout',
      'Copy /sc:implement prompt for 4 routes: inherited from app/[locale]/account/layout.tsx',
      'Copy /sc:implement prompt for 6 routes: inherited from app/[locale]/layout.tsx',
      'Copy /sc:implement prompt for metadataBase',
    ]);
    expect(writeText).toHaveBeenCalledOnce();
    expect(writeText.mock.calls[0]![0]).toContain('/[locale]/tags/[tag]');
  });

  it('draws no list to fix when there is nothing to', () => {
    // Arrange & Act
    render(
      createElement(PageMetadata, { view: pageMetadataView(blogWith(WHOLE), map)! }),
    );

    // Assert
    expect(all('h3, button, details')).toEqual([]);
  });
});
