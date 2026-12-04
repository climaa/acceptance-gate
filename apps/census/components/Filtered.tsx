'use client';

import { Suspense, type ReactNode } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

import { parseFilter } from '@/lib/filter.ts';
import type { HomeView } from '@/lib/home.ts';
import type { Dimension } from '@/lib/measurement.ts';
import { CensusFrame } from './CensusFrame';
import { DimensionScreen } from './DimensionScreen';
import { HomeScreen } from './HomeScreen';

/*
 * The reader's address, read in the browser. Each page is prerendered once: `/`
 * with every dimension, `/dimension/<dimension>` already kept to its own. What
 * the browser adds is `?category=`, which narrows the gap list, and, in the
 * frame, which dimension the path names. Each of these sits under a Suspense
 * boundary whose fallback is the same render without them.
 */

interface FrameProps {
  view: HomeView;
  children: ReactNode;
}

/** A query with nothing in it: what a prerender knows of `?category=`. */
const NO_QUERY = { get: () => null };

function QueryFrame({ view, children }: FrameProps) {
  const filter = parseFilter(useSearchParams(), usePathname());
  return (
    <CensusFrame view={view} filter={filter}>
      {children}
    </CensusFrame>
  );
}

/**
 * The frame at the reader's address. The path is known when the page is
 * prerendered and the query is not, so the static HTML already presses the
 * dimension the path names, lights its sidebar row and names it in the
 * breadcrumb; the category joins on hydration.
 */
export function FilteredFrame({ view, children }: FrameProps) {
  const atPath = parseFilter(NO_QUERY, usePathname());
  return (
    <Suspense
      fallback={
        <CensusFrame view={view} filter={atPath}>
          {children}
        </CensusFrame>
      }
    >
      <QueryFrame view={view}>{children}</QueryFrame>
    </Suspense>
  );
}

export function FilteredHome({
  view,
  refreshable = false,
}: {
  view: HomeView;
  refreshable?: boolean;
}) {
  return (
    <HomeScreen
      view={view}
      filter={parseFilter(useSearchParams())}
      refreshable={refreshable}
    />
  );
}

export function FilteredDimension({
  view,
  dimension,
  refreshable = false,
}: {
  view: HomeView;
  dimension: Dimension;
  refreshable?: boolean;
}) {
  return (
    <DimensionScreen
      view={view}
      dimension={dimension}
      category={parseFilter(useSearchParams()).category}
      refreshable={refreshable}
    />
  );
}
