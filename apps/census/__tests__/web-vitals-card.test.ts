// @vitest-environment jsdom
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';

import { withLayoutShift } from '@/app/_screens/layout-shift.ts';
import { withWebVitals } from '@/app/_screens/web-vitals.ts';
import { LayoutShift } from '@/components/LayoutShift';
import type { Measurement } from '@/lib/measurement.ts';
import { validateMeasurement } from '@/lib/validate.ts';
import { workspaceSections } from '@/lib/workspace-sections.ts';
import { workspaceView } from '@/lib/workspace.ts';
import { clipboardHarness } from './clipboard-harness';
import { sample } from './sample';

const committed = withWebVitals(sample());
const page = workspaceView(committed.measurement, 'blog', committed.map)!;
const card = page.layoutShift!;
const readings = card.readings!;
if (readings.state !== 'measured') throw new Error('expected a measured card');
const rowOf = (route: string) =>
  [...readings.rows, ...(readings.folded?.rows ?? [])].find(
    (row) => row.route === route,
  )!;

describe('the Web vitals card’s view', () => {
  it('is a measurement the validators take', () => {
    // Arrange & Act & Assert
    expect(
      validateMeasurement(committed.measurement as Measurement, committed.map),
    ).toEqual([]);
  });

  it('is named for both figures, states both sets of lines and counts both kinds of gap', () => {
    // Arrange & Act & Assert
    expect(card.title).toBe('Web vitals · Next.js');
    expect(card.caption).toContain(
      'how long its largest element takes to paint on a clean load',
    );
    expect([readings.bands, readings.paintBands]).toEqual([
      'layout shift (CLS): good ≤0.1 · needs work ≤0.25 · poor above',
      'largest paint (LCP): good ≤2.5 s · needs work ≤4 s · poor above',
    ]);
    expect(readings.counts[0]).toEqual({ label: '8 gaps', tone: 'danger' });
  });

  it('gives a slow route its figures, its element and the way to its gap', () => {
    // Act
    const { paint } = rowOf('/gallery');

    // Assert
    expect(paint).toEqual({
      figures: {
        value: 4810,
        band: 'poor',
        text: '4.8 s',
        viewport: 'mobile',
        other: 'desktop 2.1 s',
        otherOver: false,
      },
      badge: { label: 'poor', tone: 'danger' },
      largest: {
        short: '… >li.gallery__item>img',
        full: '#main>section.gallery>ul.gallery__grid>li.gallery__item>img',
      },
      gapHref: expect.stringContaining('slow-paint'),
    });
  });

  it.each([
    ['/[slug]', 'needs work', true, undefined, false],
    ['/tag/[tag]', 'poor', true, undefined, true],
    ['/changelog', 'good', false, undefined, false],
    ['/search', 'not measured', undefined, 'LCP not measured: never painted', false],
    ['/', 'good', false, 'LCP fixed, not released; production 5.0 s', false],
  ])('reads %s as %s', (route, label, otherOver, note, gap) => {
    // Act
    const { paint } = rowOf(route);

    // Assert
    expect([paint?.badge.label, paint?.figures?.otherOver, paint?.note]).toEqual([
      label,
      otherOver,
      note,
    ]);
    expect(paint?.gapHref !== undefined).toBe(gap);
  });

  it('leads with the routes of either gap, and gives the unmeasured ones no paint', () => {
    // Arrange & Act
    const first = readings.rows.slice(0, 5).map(({ route }) => route);

    // Assert
    expect(first).toEqual(['/gallery', '/changelog', '/[slug]', '/tag/[tag]', '/search']);
    expect(readings.notMeasured?.rows.every((row) => row.paint === undefined)).toBe(true);
  });

  it('is named Web vitals in the sidebar and by the gaps that lead to it', () => {
    // Arrange
    const rows = page.gaps.groups.flatMap((group) => group.rows);

    // Act
    const labels = new Set(rows.flatMap(({ seeIn }) => (seeIn ? [seeIn.label] : [])));

    // Assert
    expect(workspaceSections(page)).toContain('vitals');
    expect(workspaceSections(page)).not.toContain('shift');
    expect(labels).toEqual(new Set(['See it in Web vitals']));
  });

  it('stays a Layout shift card for a measurement with no paint read', () => {
    // Arrange
    const before = withLayoutShift(sample());

    // Act
    const view = workspaceView(before.measurement, 'blog', before.map)!.layoutShift!;

    // Assert
    expect(view.title).toBe('Layout shift · Next.js');
    expect(view.readings).not.toHaveProperty('paintBands');
    expect(view.readings).toMatchObject({
      rows: expect.not.arrayContaining([
        expect.objectContaining({ paint: expect.anything() }),
      ]),
    });
  });
});

describe('the Web vitals card', () => {
  const { writeText, render, find } = clipboardHarness();
  const all = (selector: string) => [
    ...document.body.querySelectorAll<HTMLElement>(selector),
  ];

  it('draws two named bars a route, their lines on the bar, and no axis over them', () => {
    // Arrange & Act
    render(createElement(LayoutShift, { view: card }));

    // Assert
    const first = find('.census-shift__row')!;
    expect(
      [...first.querySelectorAll('.census-shift__metric-name')].map((n) => n.textContent),
    ).toEqual(['CLS · layout shift, responses late', 'LCP · largest paint, clean load']);
    expect(first.querySelectorAll('.ds-shift-bar--ticked')).toHaveLength(2);
    expect(
      [...first.querySelectorAll('.ds-shift-bar__tick')].map((t) => t.textContent),
    ).toEqual(['0.1', '0.25', '2.5 s', '4 s']);
    expect(find('.census-shift__axis')).toBeNull();
    expect(find('section, .census-shift')?.className).toContain('census-shift--vitals');
  });

  it('links a route to each of its gaps by name', () => {
    // Arrange & Act
    render(createElement(LayoutShift, { view: card }));

    // Assert
    const links = [...find('.census-shift__row')!.querySelectorAll('a')].map(
      (a) => a.textContent,
    );
    expect(links).toEqual([
      'See its layout shift gap: /gallery',
      'See its LCP gap: /gallery',
    ]);
  });

  it('draws no bar and no figure for a paint that was not read, only that it was not', () => {
    // Arrange & Act
    render(createElement(LayoutShift, { view: card }));

    // Assert
    const search = all('.census-shift__row').find((row) =>
      row.textContent?.includes('/search'),
    )!;
    const [, lcp] = [...search.querySelectorAll('.census-shift__metric')];
    expect(lcp?.querySelector('.ds-shift-bar__bar')).toBeNull();
    expect(lcp?.querySelector('.census-shift__figures')?.textContent).toBe(
      'not measured',
    );
  });

  it('copies the whole selector of the largest element', async () => {
    // Arrange
    render(createElement(LayoutShift, { view: card }));
    const { act } = await import('react');

    // Act
    await act(async () =>
      find(
        'button[aria-label="Copy the selector of the largest element on /gallery"]',
      )!.click(),
    );

    // Assert
    expect(writeText).toHaveBeenCalledExactlyOnceWith(
      '#main>section.gallery>ul.gallery__grid>li.gallery__item>img',
    );
  });
});
