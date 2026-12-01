'use client';

import { Badge, IconButton } from '@gate/ui';
import { useId, useState } from 'react';
import type { Overview } from '@/lib/overview.ts';
import { SectionCard } from './SectionCard';

function ChevronGlyph({ up }: { up: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={up ? 'm18 15-6-6-6 6' : 'm6 9 6 6 6-6'} />
    </svg>
  );
}

export interface SummaryCardProps {
  data: Overview['summary'];
  /** The first state: collapsed, unless a story opens it. */
  defaultOpen?: boolean;
}

/**
 * The home's Summary. At desktop width it starts collapsed beside the title,
 * one line per highlight, and its chevron opens it to the full card below the
 * title (05-screens-census-1, -5). Narrower, the card is always open and the
 * chevron is not shown: the collapsed look lives only in the desktop media query.
 */
export function SummaryCard({ data, defaultOpen = false }: SummaryCardProps) {
  const [open, setOpen] = useState(defaultOpen);
  const listId = useId();
  return (
    <SectionCard
      title="Summary"
      description={data.caption}
      className={open ? 'census-summary census-summary--open' : 'census-summary'}
      aside={
        <IconButton
          variant="ghost"
          size="sm"
          label={open ? 'Collapse the summary' : 'Show the full summary'}
          className="census-summary__toggle"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen(!open)}
        >
          <ChevronGlyph up={open} />
        </IconButton>
      }
    >
      <ul id={listId} className="census-highlights">
        {data.highlights.map((h) => (
          <li key={h.text} className="census-highlight">
            {h.tone === 'alert' ? (
              <Badge tone="danger">alert</Badge>
            ) : (
              <span aria-hidden="true" className={`census-key census-key--${h.tone}`} />
            )}
            <span className="census-highlight__text">{h.text}</span>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
