'use client';

import { Badge } from '@gate/ui';
import { useId, useState } from 'react';

import type { AcceptedView, TargetView } from '@/lib/targets.ts';

import { ExceptionsPanel, ExceptionsToggle } from './AllowedExceptions';
import { CopyPrompt } from './CopyPrompt';

/**
 * The list both pages draw: path, what fallow recommends, effort, priority, and
 * a button that copies the SuperClaude command for the target. The hidden
 * couplings someone accepted are not targets: an archive button in the head, with
 * their count, shows them under the list with their reasons. Closed at first, and
 * open with no button where no script runs.
 */
export function RefactorTargets({
  targets,
  count,
  accepted = [],
  acceptedOpen = false,
}: {
  targets: readonly TargetView[];
  count: number;
  accepted?: readonly AcceptedView[];
  /** The first state: closed, unless a story opens it. */
  acceptedOpen?: boolean;
}) {
  const [open, setOpen] = useState(acceptedOpen);
  const panelId = useId();
  return (
    <>
      <div className="census-targets__head">
        <h3 className="census-subtitle-caps">Refactor targets · {count}</h3>
        <span className="census-targets__tools">
          {targets.length > 0 && <span className="census-caption">priority</span>}
          {accepted.length > 0 && (
            <ExceptionsToggle
              count={accepted.length}
              open={open}
              panelId={panelId}
              onToggle={() => setOpen(!open)}
            />
          )}
        </span>
      </div>
      {targets.length > 0 && (
        <ul className="census-targets">
          {targets.map((t) => (
            <li key={t.path} className="census-target">
              <a href={t.href}>{t.path}</a>
              <span className="census-target__action">{t.action}</span>
              <Badge tone="dashed">{t.effort}</Badge>
              <span className="census-target__priority">{t.priority}</span>
              <CopyPrompt
                prompt={t.prompt}
                label={`Copy SuperClaude prompt for ${t.path}`}
                statusClassName="ds-visually-hidden"
              />
            </li>
          ))}
        </ul>
      )}
      {accepted.length > 0 && (
        <ExceptionsPanel
          id={panelId}
          open={open}
          caption="not counted above"
          note="Files that change together on purpose, and why."
          exceptions={accepted.map(({ files, reason }) => ({
            key: files.map((f) => f.path).join(' '),
            what: files.map((f) => (
              <a key={f.path} href={f.href}>
                {f.path}
              </a>
            )),
            reason,
          }))}
        />
      )}
    </>
  );
}
