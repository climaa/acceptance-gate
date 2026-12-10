'use client';

import { IconButton } from '@gate/ui';
import { type ReactNode, useEffect, useState } from 'react';

import { copyText } from '@/lib/clipboard.ts';

/** How long the check and "Prompt copied", or the failure, stay before the status empties. */
export const COPIED_MS = 2000;

/* Drawn on x-census-pages at 16px with a 1.5px line, which is 2.25 in this
   24-unit box. `currentColor`, so the glyph follows the button's state. */
function ClipboardGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2" />
      <path d="M9 2h6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z" />
    </svg>
  );
}

export function CheckGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

export type CopyOutcome = 'idle' | 'copied' | 'failed';

/**
 * What the status says after each outcome, for what was copied; empty at rest,
 * so a screenshot never shows it.
 */
export const copyStatus = (outcome: CopyOutcome, what = 'prompt'): string =>
  outcome === 'idle'
    ? ''
    : outcome === 'copied'
      ? `${what[0]!.toUpperCase()}${what.slice(1)} copied`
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

export interface CopyPromptProps {
  /** What the row names; it goes into the button's accessible name. */
  app: string;
  /** The `/sc:implement` prompt the button copies. */
  prompt: string;
  /** The button's accessible name, when "prompt for <app>" does not say it. */
  label?: string;
  /** The route list the row shows between the button and its status. */
  children?: ReactNode;
  /**
   * The status's class. A route row shows its status; a gap row hides it
   * visually (ds-visually-hidden), because the row has no column for it and the
   * check glyph already says it to a sighted reader.
   */
  statusClassName?: string;
}

/**
 * One row of "routes without loading", or the end of a gap row: a ghost
 * IconButton that copies the row's prompt, the routes, and a `role="status"` that says "Prompt copied",
 * or that the copy failed, for two seconds. Status, never alert: a census page
 * keeps one alert rule.
 * The status is always in the DOM, empty until a copy, so the announcement
 * fires on the change rather than on a region appearing.
 */
export function CopyPrompt({
  app,
  prompt,
  label,
  children,
  statusClassName = 'census-routes__status',
}: CopyPromptProps) {
  const { outcome, copy } = useCopyOutcome(prompt);
  const copied = outcome === 'copied';

  return (
    <>
      <IconButton
        variant="ghost"
        size="sm"
        label={label ?? `Copy /sc:implement prompt for ${app}`}
        className={copied ? 'census-copy-prompt--copied' : undefined}
        onClick={copy}
      >
        {copied ? <CheckGlyph /> : <ClipboardGlyph />}
      </IconButton>
      {children !== undefined && (
        <span className="census-routes__routes">{children}</span>
      )}
      <span role="status" className={statusClassName}>
        {copyStatus(outcome)}
      </span>
    </>
  );
}
