'use client';

import { IconButton, Text } from '@gate/ui';
import type { ReactNode } from 'react';

import { counted } from '@/lib/words.ts';

import { ArchiveGlyph } from './ArchiveGlyph';

/** One thing left out of a list on purpose: what it is, and why. */
export interface Exception {
  key: string;
  what: ReactNode;
  reason: string;
}

/** The archive button, with how many exceptions `panelId` holds. */
export function ExceptionsToggle({
  count,
  open,
  panelId,
  onToggle,
}: {
  count: number;
  open: boolean;
  panelId: string;
  onToggle: () => void;
}) {
  return (
    <IconButton
      size="sm"
      label={counted(count, 'allowed exception')}
      className="census-accepted__toggle"
      aria-expanded={open}
      aria-controls={panelId}
      onClick={onToggle}
    >
      <ArchiveGlyph />
      {count}
    </IconButton>
  );
}

/** What the button shows. Hidden until pressed, but open where no script runs. */
export function ExceptionsPanel({
  id,
  open,
  caption,
  note,
  exceptions,
}: {
  id: string;
  open: boolean;
  caption: string;
  note: string;
  exceptions: readonly Exception[];
}) {
  return (
    <div id={id} className="census-accepted" hidden={!open}>
      <div className="census-targets__head">
        <h3 className="census-subtitle-caps">Allowed exceptions · {exceptions.length}</h3>
        <span className="census-caption">{caption}</span>
      </div>
      <Text as="p" variant="body-sm" className="census-accepted__note">
        {note}
      </Text>
      {/* Safari drops a list's role with its markers. */}
      <ul role="list" className="census-accepted__list">
        {exceptions.map(({ key, what, reason }) => (
          <li key={key} className="census-accepted__pair">
            <div>{what}</div>
            <p>{reason}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
