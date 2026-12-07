'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';

import { filterAt, NO_FILTER } from '@/lib/filter.ts';
import type { ShellView } from '@/lib/home.ts';
import type { VersionLink } from '@/lib/version.ts';
import { CensusFrame } from './CensusFrame';

/**
 * The frame at the reader's address. The root layout draws one frame around
 * every page and cannot know which page, so the path is read here; it is known
 * when a page is prerendered, so the static HTML already presses the dimension
 * and the category the address names, lights the sidebar row and names both in
 * the breadcrumb. An address that is no filter page has no filter.
 */
export function FilteredFrame({
  view,
  release,
  children,
}: {
  view: ShellView;
  release: VersionLink;
  children: ReactNode;
}) {
  return (
    <CensusFrame
      view={view}
      filter={filterAt(usePathname()) ?? NO_FILTER}
      release={release}
    >
      {children}
    </CensusFrame>
  );
}
