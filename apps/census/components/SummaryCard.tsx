'use client';

import clsx from 'clsx';
import { Highlights } from '@gate/ui-extend';
import { useState } from 'react';
import type { Overview } from '@/lib/overview.ts';

export interface SummaryCardProps {
  data: Overview['summary'];
  /** The first state: collapsed, unless a story opens it. */
  defaultOpen?: boolean;
}

/**
 * The home's Summary: the Highlights molecule, holding its open state. At
 * desktop width it starts collapsed beside the title and its chevron opens it to
 * the full card below the title (05-screens-census-1, -5). Narrower, census's
 * sheet shows it open and hides the chevron, whatever the state.
 */
export function SummaryCard({ data, defaultOpen = false }: SummaryCardProps) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Highlights
      title="Summary"
      description={data.caption}
      highlights={data.highlights}
      collapsed={!open}
      onToggle={() => setOpen(!open)}
      className={clsx('census-summary', open && 'census-summary--open')}
    />
  );
}
