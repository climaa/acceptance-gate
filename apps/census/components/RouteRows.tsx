import type { Overview } from '@/lib/overview.ts';
import { CopyPrompt } from './CopyPrompt';

/** One row per app with routes without loading, each with its copy-prompt button. */
export function RouteRows({ rows }: { rows: Overview['states']['withoutLoading'] }) {
  return (
    <ul className="census-routes__list">
      {rows.map((app) => (
        <li key={app.app} className="census-routes__row">
          <CopyPrompt app={app.app} prompt={app.prompt}>
            {app.app}: {app.routes.join(', ')}
          </CopyPrompt>
        </li>
      ))}
    </ul>
  );
}
