/**
 * Which collector reads a workspace's screen states, by the framework it serves,
 * and what that collector writes into the Visual dimension.
 *
 * - Next.js reads both routers: `app/` (loading, error, not-found) and `pages/`
 *   (error and not-found only). A workspace may hold both, and each is its own card.
 * - Expo Router reads `app/` for its screens; it has no loading file.
 * - A single-page app (Vite, CRA) declares its screens in code, so nothing is
 *   read: the workspace is only marked, for its card to say so.
 * - Anything else has no screens to read.
 */
import {
  errorSummary,
  expoRouteStates,
  pagesRouteStates,
  type RouteState,
  routeStates,
  routeSummary,
} from './routes.ts';

/** The files each router reads, relative to its own directory. */
export interface RouterFiles {
  app: readonly string[];
  pages: readonly string[];
  /** Expo only: the `app/` files whose source exports `ErrorBoundary`. */
  errorBoundaries: ReadonlySet<string>;
}

export interface ScreenStates {
  /** Every route the collectors read, for its gaps. */
  routes: RouteState[];
  /** What the Visual dimension carries: each router's counts, or the SPA mark. */
  value: {
    routes?: ReturnType<typeof routeSummary>;
    pagesRoutes?: ReturnType<typeof errorSummary>;
    expoRoutes?: ReturnType<typeof errorSummary>;
    spa?: 'vite' | 'cra';
  };
}

const isSpa = (framework: string): framework is 'vite' | 'cra' =>
  framework === 'vite' || framework === 'cra';

function nextStates(files: RouterFiles): ScreenStates {
  const app = routeStates(files.app);
  const pages = pagesRouteStates(files.pages);
  return {
    routes: [...app, ...pages],
    value: {
      ...(app.length === 0 ? {} : { routes: routeSummary(app) }),
      ...(pages.length === 0 ? {} : { pagesRoutes: errorSummary(pages) }),
    },
  };
}

function expoStates(files: RouterFiles): ScreenStates {
  const routes = expoRouteStates(files.app, files.errorBoundaries);
  return {
    routes,
    value: routes.length === 0 ? {} : { expoRoutes: errorSummary(routes) },
  };
}

/** The workspace's screen states, read by the collector its framework calls for. */
export function screenStates(framework: string, files: RouterFiles): ScreenStates {
  if (framework === 'next') return nextStates(files);
  if (framework === 'expo') return expoStates(files);
  if (isSpa(framework)) return { routes: [], value: { spa: framework } };
  return { routes: [], value: {} };
}
