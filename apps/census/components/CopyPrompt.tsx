'use client';

import { IconButton } from '@gate/ui';
import { type ReactNode, useEffect, useState } from 'react';

/** How long the check and "Prompt copied" stay before the clipboard returns. */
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

function CheckGlyph() {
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

export interface CopyPromptProps {
  /** The app the row names; it goes into the button's accessible name. */
  app: string;
  /** The `/sc:implement` prompt the button copies. */
  prompt: string;
  /** The route list the row shows between the button and its status. */
  children?: ReactNode;
}

/**
 * One row of "routes without loading": a ghost IconButton that copies the
 * row's prompt, the routes, and a `role="status"` that says "Prompt copied"
 * for two seconds. Status, never alert: a census page keeps one alert rule.
 * The status is always in the DOM, empty until a copy, so the announcement
 * fires on the change rather than on a region appearing.
 */
export function CopyPrompt({ app, prompt, children }: CopyPromptProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = () => {
    navigator.clipboard
      ?.writeText(prompt)
      .then(() => setCopied(true))
      .catch(() => setCopied(false));
  };

  return (
    <>
      <IconButton
        variant="ghost"
        size="sm"
        label={`Copy /sc:implement prompt for ${app}`}
        className={copied ? 'census-copy-prompt--copied' : undefined}
        onClick={copy}
      >
        {copied ? <CheckGlyph /> : <ClipboardGlyph />}
      </IconButton>
      <span className="census-routes__routes">{children}</span>
      <span role="status" className="census-routes__status">
        {copied ? 'Prompt copied' : ''}
      </span>
    </>
  );
}
