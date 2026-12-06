/**
 * A workspace's own Screen states cards. Route states belong to an app, not to
 * the repository: each app's page reads them from the measurement narrowed to
 * that app, so its pies count its routes alone.
 */
import { FEATURE_MAP, type FeatureMap } from './features.ts';
import { type FrameworkStatesView, frameworkStatesOf } from './framework-states.ts';
import type { Measurement } from './measurement.ts';
import { statesOf, type StatesView } from './overview.ts';

export interface WorkspaceStates {
  /** The App Router's card, or `null` when the workspace has no App Router route. */
  next: StatesView | null;
  /** The Pages Router, Expo Router or SPA card, where the workspace is one. */
  frameworks: FrameworkStatesView[];
}

/** The measurement narrowed to the workspace called `name` and its own gaps. */
export function scopedTo(m: Measurement, name: string): Measurement {
  return {
    ...m,
    workspaces: m.workspaces.filter((ws) => ws.name === name),
    gaps: m.gaps.filter((gap) => gap.workspace === name),
  };
}

/** The Screen states cards of the workspace called `name`: none for a package or a script. */
export function workspaceStatesOf(
  m: Measurement,
  name: string,
  map: FeatureMap = FEATURE_MAP,
): WorkspaceStates {
  const one = scopedTo(m, name);
  const next = statesOf(one, map);
  const routes = next.pies.some((p) => p.own + p.inherited + p.none > 0);
  return { next: routes ? next : null, frameworks: frameworkStatesOf(one, map) };
}
