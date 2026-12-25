'use client';

import { Badge, IconButton, Text } from '@gate/ui';
import { useId, useState } from 'react';

import type { AcceptedView, TargetView } from '@/lib/targets.ts';
import { counted } from '@/lib/words.ts';

import { ArchiveGlyph } from './ArchiveGlyph';
import { CopyPrompt } from './CopyPrompt';

/** The pairs left out of the list above, each with why its files change together. */
function AcceptedCouplings({
  id,
  open,
  accepted,
}: {
  id: string;
  open: boolean;
  accepted: readonly AcceptedView[];
}) {
  return (
    <div id={id} className="census-accepted" hidden={!open}>
      <div className="census-targets__head">
        <h3 className="census-subtitle-caps">Accepted couplings · {accepted.length}</h3>
        <span className="census-caption">not counted above</span>
      </div>
      <Text as="p" variant="body-sm" className="census-accepted__note">
        Files that change together on purpose, and why.
      </Text>
      {/* Safari drops a list's role with its markers. */}
      <ul role="list" className="census-accepted__list">
        {accepted.map(({ files, reason }) => (
          <li key={files.map((f) => f.path).join(' ')} className="census-accepted__pair">
            <div>
              {files.map((f) => (
                <a key={f.path} href={f.href}>
                  {f.path}
                </a>
              ))}
            </div>
            <p>{reason}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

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
            <IconButton
              size="sm"
              label={counted(accepted.length, 'accepted coupling')}
              className="census-accepted__toggle"
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() => setOpen(!open)}
            >
              <ArchiveGlyph />
              {accepted.length}
            </IconButton>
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
        <AcceptedCouplings id={panelId} open={open} accepted={accepted} />
      )}
    </>
  );
}
