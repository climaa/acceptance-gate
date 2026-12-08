import { redirect } from 'next/navigation';
import { connection } from 'next/server';

import { consoleAddress, visualDiffConsole } from '@/lib/console-url.ts';

/**
 * A shot or set link's way to the visual-diff console. The pages that hold the links
 * are built ahead of time, and the console they open is the one paired with this
 * census when the link is followed: `CENSUS_VISUAL_DIFF_URL`, read here per request.
 * A fragment (`#vd-tier-atoms`) never reaches the server; the browser carries it across.
 */
export async function GET(
  request: Request,
  { params }: RouteContext<'/api/visual-diff/[...path]'>,
): Promise<never> {
  await connection();
  const { path } = await params;
  redirect(consoleAddress(visualDiffConsole(), path, new URL(request.url).search));
}
