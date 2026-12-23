'use client';

import { IconButton } from '@gate/ui';
import { StatePies } from '@gate/ui-extend';
import { useState } from 'react';

import type { StatesView } from '@/lib/overview.ts';
import type { RouteStatesResponse } from '@/lib/route-refresh.ts';
import { RouteRows } from './RouteRows';
import { SectionCard } from './SectionCard';

/** The App Router's card title: the card every Next.js repository has. */
export const NEXT_STATES_TITLE = 'Screen states · Next.js';

type States = StatesView;

/* A circular arrow in CopyPrompt's box: 24 units, `currentColor`, stroke 2.25. */
function RefreshGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <path d="M21 3v6h-6" />
    </svg>
  );
}

const UNREACHABLE =
  'Could not reach the route-state refresh, so the card keeps the numbers it had.';

const two = (n: number) => String(n).padStart(2, '0');

/** "Read at HH:MM from abc1234", the time in the reader's own clock. */
function readLine(readAt: string, commit: string): string {
  const at = new Date(readAt);
  return `Read at ${two(at.getHours())}:${two(at.getMinutes())} from ${commit.slice(0, 7)}`;
}

/** The refresh's address: one workspace's routes when `workspace` is named. */
const refreshUrl = (workspace?: string) =>
  workspace === undefined
    ? '/api/route-states'
    : `/api/route-states?workspace=${encodeURIComponent(workspace)}`;

async function requestStates(workspace?: string): Promise<RouteStatesResponse> {
  try {
    const response = await fetch(refreshUrl(workspace), { method: 'POST' });
    if (!response.ok) return { error: UNREACHABLE };
    return (await response.json()) as RouteStatesResponse;
  } catch {
    return { error: UNREACHABLE };
  }
}

/**
 * The Screen states card of a local console (`CENSUS_REFRESH_REPO` set): the
 * measured card, plus a button beside the heading that re-reads the route
 * states from `origin/main` and redraws the pies, the heading and the rows from
 * the answer, `workspace`'s routes alone when one is named. Live, never saved: a reload shows the measured numbers again.
 * One `role="status"`, never an alert, empty until the first press; on a
 * failure it says why and the card keeps what it had.
 */
export function RefreshableStates({
  data,
  workspace,
  titleId,
}: {
  data: States;
  workspace?: string;
  /** The title's id, where a link jumps to the card. */
  titleId?: string;
}) {
  const [states, setStates] = useState(data);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  const refresh = async () => {
    setBusy(true);
    setStatus('Reading origin/main…');
    const answer = await requestStates(workspace);
    if ('error' in answer) {
      setStatus(answer.error);
    } else {
      setStates(answer.states);
      setStatus(readLine(answer.readAt, answer.commit));
    }
    setBusy(false);
  };

  return (
    <SectionCard
      title={NEXT_STATES_TITLE}
      mark="next"
      description={states.caption}
      {...(titleId === undefined ? {} : { titleId })}
    >
      <StatePies states={states.pies} />
      <div className="census-routes">
        <div className="census-routes__head">
          <h3 className="census-subtitle-caps">{states.heading}</h3>
          <IconButton
            variant="ghost"
            size="sm"
            label="Re-read route states from origin/main"
            disabled={busy}
            onClick={() => void refresh()}
          >
            <RefreshGlyph />
          </IconButton>
          <span role="status" className="census-routes__refresh-status">
            {status}
          </span>
        </div>
        {states.withoutLoading.length > 0 && <RouteRows rows={states.withoutLoading} />}
      </div>
    </SectionCard>
  );
}
