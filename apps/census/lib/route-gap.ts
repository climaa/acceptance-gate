/**
 * The subject of a `route-state-missing` gap: the route, then the state it lacks,
 * `/set/[label]:loading`. Written and read here alone, so its shape is one place's.
 */
export const routeStateSubject = (route: string, state: string) => `${route}:${state}`;

/** The route and the state a subject names; the last colon parts them, as a route may hold one. */
export function readRouteState(subject: string): { route: string; state: string } {
  const cut = subject.lastIndexOf(':');
  return { route: subject.slice(0, cut), state: subject.slice(cut + 1) };
}
