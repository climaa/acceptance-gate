/**
 * Which of an app's routes are open for want of a scenario. The gap (`gaps.ts`) and
 * the validator both read it here: the validator never reads `gaps.ts`, whose
 * mistakes it would then agree with.
 */
import { exemptFromScenario, type FeatureMap } from './features.ts';
import type { Workspace } from './measurement.ts';

/**
 * The routes no scenario opens, but those the map says why (`FeatureMap.noScenario`).
 * None for an app no scenario visits: that is one gap, not one per route.
 */
export function openUnvisited(
  ws: Workspace,
  map: Pick<FeatureMap, 'noScenario'>,
): string[] {
  const acceptance = ws.dimensions.acceptance;
  if (acceptance.state !== 'measured' || acceptance.scenarios === 0) return [];
  if (acceptance.routes?.state !== 'measured') return [];
  return acceptance.routes.unvisited.filter(
    (route) => !exemptFromScenario(map, ws.path, route),
  );
}
