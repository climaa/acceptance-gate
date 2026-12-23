import { clsx } from 'clsx';

import { countOf, slicePath, turnsOf, type Turn } from '../Pie/slices';

/** Where a route's boundary comes from: its own file, a parent's, or nowhere. */
export type BoundarySource = 'own' | 'inherited' | 'none';

export interface RouteState {
  /** The boundary counted: `loading`, `error`, `not-found`. */
  name: string;
  own: number;
  inherited: number;
  none: number;
}

export interface StatePiesProps {
  states: RouteState[];
  className?: string;
}

export interface StateSlice extends Turn {
  source: BoundarySource;
}

const SOURCES: readonly BoundarySource[] = ['own', 'inherited', 'none'];

/** What each slice colour stands for, in the legend beside the pies. */
const MEANING: Record<BoundarySource, string> = {
  own: 'its own file',
  inherited: "a parent's file",
  none: 'nothing covers it',
};

/** One slice per source that has routes, clockwise from the top in the order own, inherited, none. */
export const pieSlices = (state: Omit<RouteState, 'name'>): StateSlice[] =>
  turnsOf(SOURCES, (source) => state[source]).map(({ item: source, start, end }) => ({
    source,
    start,
    end,
  }));

function StatePie({ state }: { state: RouteState }) {
  return (
    <li className="ds-state-pies__state">
      <svg className="ds-state-pies__pie" viewBox="0 0 100 100" aria-hidden="true">
        {pieSlices(state).map((slice) => (
          <path
            key={slice.source}
            className={`ds-state-pies__slice ds-state-pies__slice--${slice.source}`}
            d={slicePath(slice)}
          />
        ))}
      </svg>
      <p className="ds-state-pies__name">{state.name}</p>
      <ul className="ds-state-pies__counts">
        {SOURCES.map((source) => (
          <li
            key={source}
            className={clsx(
              'ds-state-pies__count',
              source === 'none' &&
                countOf(state.none) > 0 &&
                'ds-state-pies__count--missing',
            )}
          >
            {`${countOf(state[source])} ${source}`}
          </li>
        ))}
      </ul>
    </li>
  );
}

/**
 * The pies' colours, named: a swatch, the source and what it means. The swatch
 * is decoration; the words carry the meaning, so colour is never the only key.
 */
function StateLegend() {
  return (
    <ul className="ds-state-pies__legend" aria-label="Key">
      {SOURCES.map((source) => (
        <li key={source} className="ds-state-pies__key">
          <span
            className={`ds-state-pies__swatch ds-state-pies__swatch--${source}`}
            aria-hidden="true"
          />
          <span className="ds-state-pies__word">{source}</span>
          <span className="ds-state-pies__meaning">{MEANING[source]}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * The routes' loading, error and not-found boundaries, one pie each: how many
 * routes have their own, inherit a parent's, or have none. One legend to the
 * right names the three colours every pie shares.
 */
export function StatePies({ states, className }: StatePiesProps) {
  return (
    <div className={clsx('ds-state-pies', className)}>
      <ul className="ds-state-pies__states">
        {states.map((state) => (
          <StatePie key={state.name} state={state} />
        ))}
      </ul>
      <StateLegend />
    </div>
  );
}
