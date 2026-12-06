import { readCommitted } from '@/lib/committed.ts';
import { readOriginMain } from '@/lib/origin-main.ts';
import { statesOf } from '@/lib/overview.ts';
import { scopedTo } from '@/lib/workspace-states.ts';
import { refreshRoutes, type RouteStatesResponse } from '@/lib/route-refresh.ts';

/**
 * The Screen states card's refresh, in a local console only: launched with
 * `CENSUS_REFRESH_REPO` naming a checkout, it reads that checkout's
 * `origin/main` and recomputes the card from the measurement this page reads
 * (`CENSUS_DATA_DIR` honoured). Unset — the deployed site — it is not there.
 *
 * Live, never saved: nothing is written, so a reload shows the measured numbers
 * again. A failure is a sentence for the card (`{ error }`), not an HTTP error.
 * No request body is read; `?workspace=<name>` keeps the answer to that
 * workspace's routes, the card on its page.
 */
const NOTHING_MEASURED =
  'Nothing is measured here, so there are no route states to read again.';

export async function POST(request: Request): Promise<Response> {
  const repo = process.env.CENSUS_REFRESH_REPO;
  if (repo === undefined || repo === '') return new Response(null, { status: 404 });
  const committed = readCommitted(process.cwd());
  if (committed.state === 'empty') {
    return Response.json({ error: NOTHING_MEASURED } satisfies RouteStatesResponse);
  }
  const { map } = committed;
  const workspace = new URL(request.url).searchParams.get('workspace');
  const measurement =
    workspace === null
      ? committed.measurement
      : scopedTo(committed.measurement, workspace);
  const apps = measurement.workspaces.flatMap((ws) =>
    ws.dimensions.visual.state === 'measured' && ws.dimensions.visual.routes !== undefined
      ? [ws.path]
      : [],
  );
  const read = await readOriginMain(repo, apps);
  if (!read.ok) return Response.json({ error: read.error } satisfies RouteStatesResponse);
  const body: RouteStatesResponse = {
    commit: read.commit,
    readAt: new Date().toISOString(),
    states: statesOf(refreshRoutes(measurement, read.files, map), map),
  };
  return Response.json(body);
}
