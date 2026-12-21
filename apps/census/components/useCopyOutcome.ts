'use client';

import { useEffect, useState } from 'react';

import { copyText } from '@/lib/clipboard.ts';
import { capitalized } from '@/lib/words.ts';

/** How long the check and "… copied", or the failure, stay before the status empties. */
export const COPIED_MS = 2000;

export type CopyOutcome = 'idle' | 'copied' | 'failed';

/** What a census copy control copies, as its status names it. */
export type CopiedThing = 'prompt' | 'command' | 'selector';

/**
 * What the status says after each outcome, for what was copied; empty at rest,
 * so a screenshot never shows it.
 */
export const copyStatus = (outcome: CopyOutcome, what: CopiedThing = 'prompt'): string =>
  outcome === 'idle'
    ? ''
    : outcome === 'copied'
      ? `${capitalized(what)} copied`
      : `Copy failed — select the ${what} and copy it`;

/**
 * Copies `text` on `copy()` and holds the outcome for COPIED_MS, then goes back
 * to idle: the state every census copy control shares.
 */
export function useCopyOutcome(text: string): {
  outcome: CopyOutcome;
  copy: () => void;
} {
  const [outcome, setOutcome] = useState<CopyOutcome>('idle');

  useEffect(() => {
    if (outcome === 'idle') return;
    const timer = setTimeout(() => setOutcome('idle'), COPIED_MS);
    return () => clearTimeout(timer);
  }, [outcome]);

  const copy = () => {
    void copyText(text).then((ok) => setOutcome(ok ? 'copied' : 'failed'));
  };

  return { outcome, copy };
}
