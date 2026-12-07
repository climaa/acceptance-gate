'use client';

import clsx from 'clsx';
import NextLink from 'next/link';
import { usePathname } from 'next/navigation';

import { Badge, SegmentedControl, Text } from '@gate/ui';
import { filterHref, type HomeFilter } from '@/lib/filter.ts';
import { frameAt } from '@/lib/frame.ts';
import type { FilterOption, ShellView } from '@/lib/home.ts';
import type { Category, Dimension } from '@/lib/measurement.ts';

export interface MeasurementBarProps {
  view: ShellView;
  filter: HomeFilter;
}

/**
 * The band under the top bar while a measurement is committed: on the home and
 * on each filter page the dimension and category filters, which stay in view
 * as the page scrolls (`census-bar--filters`), each a page of its own
 * (`filterHref`), then, on every page, what was measured — its state, its commit linked
 * to the repository, and its date. With nothing measured the band stays, empty,
 * as the tile draws it: there is nothing to filter and nothing to date.
 */
export function MeasurementBar({ view, filter }: MeasurementBarProps) {
  const { band, filters } = frameAt(view, filter, usePathname());
  if (view.state === 'empty') return <div className="census-bar" />;
  const { meta } = view;
  // Each choice is a page of its own, so each segment is a link to it: the
  // band can be followed before any script runs, and Next routes it after.
  const linked = (key: 'dimension' | 'category', options: readonly FilterOption[]) =>
    options.map((option) => ({
      ...option,
      href: filterHref(filter, {
        [key]: option.value === 'all' ? null : (option.value as Dimension & Category),
      }),
    }));

  return (
    <div className={clsx('census-bar', band === 'filters' && 'census-bar--filters')}>
      {band === 'filters' && filters !== null && (
        <>
          {/* One strip per width, the other `display: none`: the tile drops the
          counts on a phone so the five segments keep to one row. The wide strip's
          counts are gaps, and the word before it says so; the narrow one has no
          counts to name. */}
          <div className="census-bar__gaps">
            <Text variant="label" className="census-bar__unit" aria-hidden="true">
              Gaps
            </Text>
            <SegmentedControl
              label="Gaps by dimension"
              options={linked('dimension', filters.dimensions)}
              value={filter.dimension ?? 'all'}
              linkAs={NextLink}
            />
          </div>
          <SegmentedControl
            className="census-bar__narrow"
            label="Dimension"
            options={linked('dimension', filters.dimensionsShort)}
            value={filter.dimension ?? 'all'}
            linkAs={NextLink}
          />
          <SegmentedControl
            label="Category"
            options={linked('category', filters.categories)}
            value={filter.category ?? 'all'}
            linkAs={NextLink}
          />
        </>
      )}
      <p className="census-bar__meta">
        {meta.staleDays === null ? (
          <Badge>measured</Badge>
        ) : (
          <Badge tone="warning">stale · {meta.staleDays} days</Badge>
        )}
        <span>
          commit{' '}
          <a className="census-bar__commit" href={meta.commit.href}>
            {meta.commit.short}
          </a>
        </span>
        <span>{meta.date}</span>
      </p>
    </div>
  );
}
