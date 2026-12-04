'use client';

import { useCallback, useEffect, useState } from 'react';

import { Badge, Button, SegmentedControl } from '@gate/ui';
import {
  ALL_WORKSPACES,
  filterChips,
  filterGaps,
  foldGaps,
  gapWorkspaceChoice,
  gapWorkspaceOptions,
  pickGaps,
  type GapRow,
  type HomeFilter,
} from '@/lib/filter.ts';
import { DIMENSIONS } from '@/lib/measurement.ts';
import { DIMENSION_LABEL } from '@/lib/trend.ts';
import { CopyButton } from './CopyButton';
import { CopyPrompt } from './CopyPrompt';

export interface GapListProps {
  gaps: readonly GapRow[];
  filter: HomeFilter;
}

const byDimension = (a: GapRow, b: GapRow) =>
  DIMENSIONS.indexOf(a.dimension) - DIMENSIONS.indexOf(b.dimension);

/**
 * Unfolds the list when the address names a gap the fold or the workspace filter
 * hides — the search palette links to a row by its anchor — and scrolls to it once
 * it is drawn.
 */
function useAnchoredGap(gaps: readonly GapRow[], reveal: () => void) {
  useEffect(() => {
    const follow = () => {
      const anchor = window.location.hash.slice(1);
      if (!gaps.some((gap) => gap.anchor === anchor)) return;
      reveal();
      requestAnimationFrame(() => document.getElementById(anchor)?.scrollIntoView());
    };
    follow();
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, [gaps, reveal]);
}

/**
 * Starts the workspace filter on the workspace the address names (`?workspace=`), the
 * Stories card's link to a workspace's gaps. Read in the browser: `/` is prerendered
 * once, unfiltered, so the server never sees the query.
 */
function useAddressedWorkspace(choose: (workspace: string) => void) {
  useEffect(() => {
    const follow = () => {
      const named = new URLSearchParams(window.location.search).get('workspace');
      if (named !== null) choose(named);
    };
    follow();
  }, [choose]);
}

/**
 * Every open gap, grouped by dimension. The address's filter narrows it and shows as
 * removable chips; the segmented control narrows it to a workspace in the browser.
 * Folded after its first rows until the button below the list shows the rest.
 * The title copies itself as an issue title; the icon closing the row copies the
 * `/sc:implement` prompt that fixes the gap.
 */
export function GapList({ gaps, filter }: GapListProps) {
  const [workspace, setWorkspace] = useState(ALL_WORKSPACES);
  const [expanded, setExpanded] = useState(false);
  const filtered = filterGaps(gaps, filter);
  const options = gapWorkspaceOptions(filtered);
  const choice = gapWorkspaceChoice(workspace, filtered, options);
  const picked = pickGaps(filtered, choice, options).sort(byDimension);
  const { rows: shown, more } = foldGaps(picked, expanded);
  const chips = filterChips(filter);
  const groups = DIMENSIONS.map((d) => ({
    d,
    count: picked.filter((g) => g.dimension === d).length,
    rows: shown.filter((g) => g.dimension === d),
  })).filter((group) => group.rows.length > 0);
  const choose = useCallback((value: string) => {
    setWorkspace(value);
    setExpanded(false);
  }, []);
  const revealAll = useCallback(() => {
    setWorkspace(ALL_WORKSPACES);
    setExpanded(true);
  }, []);
  useAddressedWorkspace(choose);
  useAnchoredGap(gaps, revealAll);

  return (
    <section className="census-gaps" aria-labelledby="census-gaps-title">
      <div className="census-gaps__head">
        <h2 id="census-gaps-title" className="census-gaps__title">
          Gaps <Badge tone="danger">{filtered.length}</Badge>
        </h2>
        {options !== null && (
          <SegmentedControl
            label="Show gaps of"
            options={options}
            value={choice}
            onChange={choose}
          />
        )}
      </div>
      {chips.length > 0 && (
        <ul className="census-gaps__chips" aria-label="Filters">
          {chips.map((chip) => (
            <li key={chip.label}>
              <a
                className="census-chip"
                href={chip.href}
                aria-label={`Remove ${chip.label}`}
              >
                {chip.label} <span aria-hidden="true">×</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {groups.map(({ d, count, rows }) => (
        <div key={d} className="census-gaps__group">
          <h3 className="census-gaps__dimension">
            {DIMENSION_LABEL[d]} <span>{count}</span>
          </h3>
          <ul className="census-gaps__rows">
            {rows.map((gap) => (
              <li key={gap.id} id={gap.anchor} className="census-gap">
                <CopyButton
                  className="census-gap__title"
                  text={gap.title}
                  label={`Copy "${gap.title}" as an issue title`}
                >
                  {gap.title}
                </CopyButton>
                <a className="census-gap__workspace" href={gap.workspaceHref}>
                  {gap.workspace}
                </a>
                <Badge className="census-gap__kind">{gap.kind}</Badge>
                <CopyPrompt
                  app={gap.title}
                  prompt={gap.prompt}
                  label={`Copy /sc:implement prompt for "${gap.title}"`}
                  statusClassName="ds-visually-hidden"
                />
              </li>
            ))}
          </ul>
        </div>
      ))}
      {more > 0 && (
        <Button
          variant="secondary"
          size="sm"
          className="census-more-button"
          onClick={() => setExpanded(true)}
        >
          {`Show ${more} more ${more === 1 ? 'gap' : 'gaps'}`}
        </Button>
      )}
    </section>
  );
}
