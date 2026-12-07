import type { ReactNode } from 'react';

import { NO_FILTER, type HomeFilter } from '@/lib/filter.ts';
import type { ShellView } from '@/lib/home.ts';
import type { VersionLink } from '@/lib/version.ts';
import { CensusShell } from './CensusShell';
import { MeasurementBar } from './MeasurementBar';

export interface CensusFrameProps {
  view: ShellView;
  filter?: HomeFilter;
  /** Census's release and where its notes are for the served repository, for the sidebar's foot. */
  release: VersionLink;
  children: ReactNode;
}

/** What the root layout draws around every page: the shell and the band under its top bar. */
export function CensusFrame({
  view,
  filter = NO_FILTER,
  release,
  children,
}: CensusFrameProps) {
  return (
    <CensusShell view={view} filter={filter} release={release}>
      <MeasurementBar view={view} filter={filter} />
      {children}
    </CensusShell>
  );
}
