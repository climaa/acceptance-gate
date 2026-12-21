'use client';

import { IconButton } from '@gate/ui';
import type { ReactNode } from 'react';

import { CheckGlyph, ClipboardGlyph } from './CopyGlyphs';
import { type CopiedThing, copyStatus, useCopyOutcome } from './useCopyOutcome';

export interface CopyPromptProps {
  /** What the row names; it goes into the button's accessible name. */
  app: string;
  /** The SuperClaude command the button copies: `/sc:implement` for a gap or a route, another for a refactor target. */
  prompt: string;
  /** The button's accessible name, when "prompt for <app>" does not say it. */
  label?: string;
  /** What the status calls the text: a prompt, unless told. */
  copies?: CopiedThing;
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
  copies = 'prompt',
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
        {copyStatus(outcome, copies)}
      </span>
    </>
  );
}
