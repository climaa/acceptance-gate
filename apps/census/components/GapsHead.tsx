'use client';

import { useId, useState, type ReactNode } from 'react';

import type { ExceptionView } from '@/lib/workspace.ts';

import { ExceptionsPanel, ExceptionsToggle } from './AllowedExceptions';

/**
 * The heading of a workspace's gaps, with the archive button of the components its
 * repository leaves without a story on purpose. The panel opens under the heading,
 * beside its button, and not after the gaps, whose list can be long. With none, the
 * heading alone.
 */
export function GapsHead({
  exceptions,
  initiallyOpen = false,
  children,
}: {
  exceptions: readonly ExceptionView[];
  /** The first state: closed, unless a story opens it. */
  initiallyOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  const panelId = useId();
  if (exceptions.length === 0) return children;
  return (
    <>
      <div className="census-gaps__head">
        {children}
        <ExceptionsToggle
          count={exceptions.length}
          open={open}
          panelId={panelId}
          onToggle={() => setOpen(!open)}
        />
      </div>
      <ExceptionsPanel
        id={panelId}
        open={open}
        caption="not counted as gaps"
        note="Components with no story on purpose, and why."
        exceptions={exceptions.map(({ component, reason }) => ({
          key: component,
          what: <span className="census-accepted__name">{component}</span>,
          reason,
        }))}
      />
    </>
  );
}
