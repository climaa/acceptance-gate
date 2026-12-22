'use client';

import { useEffect, useRef, useState } from 'react';

import { Button } from '@gate/ui';
import { type FindingItem, foldItems } from '@/lib/findings.ts';
import { CopyPrompt } from './CopyPrompt';

/**
 * The findings of one priority, a row each: its name, where it is, and the button
 * that copies its prompt. A long list is folded; opening it moves the focus to the
 * first row it reveals, since the button that had it is gone.
 */
export function FindingItems({ items }: { items: readonly FindingItem[] }) {
  const [expanded, setExpanded] = useState(false);
  const revealed = useRef<HTMLLIElement>(null);
  const { shown, more } = foldItems(items, expanded);
  const first = foldItems(items, false).shown.length;

  useEffect(() => {
    if (expanded) revealed.current?.focus();
  }, [expanded]);

  return (
    <>
      <ul className="census-findings__items">
        {shown.map((item, i) => (
          <li
            key={`${item.name} ${item.detail}`}
            className="census-finding"
            {...(expanded && i === first ? { ref: revealed, tabIndex: -1 } : {})}
          >
            <span className="census-finding__text">
              <strong>{item.name}</strong>
              <span>{item.detail}</span>
            </span>
            <CopyPrompt
              prompt={item.prompt}
              label={`Copy ${item.prompt.split(' ')[0]} prompt for ${item.name}, ${item.detail}`}
              statusClassName="ds-visually-hidden"
            />
          </li>
        ))}
      </ul>
      {more > 0 && (
        <Button
          variant="secondary"
          size="sm"
          className="census-more-button"
          onClick={() => setExpanded(true)}
        >
          {`Show ${more} more`}
        </Button>
      )}
    </>
  );
}
