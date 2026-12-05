import * as fs from 'node:fs';
import * as path from 'node:path';
import { isBoard } from '@/lib/served-config';
import { servedRepo } from '@/lib/served-repo';

const notFound = () => new Response('Not found', { status: 404 });

/**
 * Kept a year on the CDN, whose copy is per deployment: a board changes only by
 * a commit, so a deployment can never serve a stale one. A browser keeps it too
 * but asks again on every open, with the ETag it holds: an unchanged board costs
 * a 304, and a board just re-exported into a local console is the new one at
 * once. With an hour's `max-age` instead, the console laid a new tile's crop over
 * the board it had cached, which did not reach that far down.
 */
export const BOARD_CACHE_CONTROL =
  'public, max-age=0, must-revalidate, s-maxage=31536000';

/** A weak validator off the file's size and modification time, so a 304 is
 *  answered without reading the bytes. */
const etagOf = (stat: fs.Stats) =>
  `W/"${stat.size.toString(36)}-${Math.trunc(stat.mtimeMs).toString(36)}"`;

/**
 * A file beside a board: its PNG, its export sidecar (the board's size in design
 * pixels and the scale its PNG was exported at, which the shot view needs to lay
 * a crop over a screenshot at the screenshot's own scale) or its tile map.
 */
async function boardFile(
  request: Request,
  file: string,
  contentType: string,
): Promise<Response> {
  try {
    const stat = await fs.promises.stat(file);
    const etag = etagOf(stat);
    const headers = { 'Cache-Control': BOARD_CACHE_CONTROL, ETag: etag };
    if (request.headers.get('if-none-match') === etag) {
      return new Response(null, { status: 304, headers });
    }
    const bytes = await fs.promises.readFile(file);

    return new Response(bytes, {
      headers: {
        ...headers,
        'Content-Type': contentType,
        'Content-Length': String(bytes.byteLength),
      },
    });
  } catch {
    return notFound();
  }
}

const FORMATS: Readonly<Record<string, readonly [string, string]>> = {
  json: ['.json', 'application/json'],
  tiles: ['.tiles.json', 'application/json'],
};
const PNG: readonly [string, string] = ['.png', 'image/png'];

/**
 * One design board, by name — `?board=` and nothing else.
 *
 * The name is checked against the allowlist before it becomes a path, so there
 * is no climb to refuse: an unknown name, a missing query and a board this
 * checkout does not have all answer the same 404.
 *
 * A query rather than a `[board]` segment, deliberately: `outputFileTracingIncludes`
 * keys are globs, a bracketed key matches nothing, and a key with no brackets is
 * the only kind known to ship its files.
 */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const board = params.get('board');
  if (!isBoard(board)) return notFound();
  // Off the served repository; a named directory that is no checkout has no
  // boards, and says so with the same 404 as a board this checkout lacks.
  const dir = servedRepo().designsDir;
  if (!dir) return notFound();
  const [suffix, contentType] = FORMATS[params.get('format') ?? ''] ?? PNG;

  return boardFile(request, path.join(dir, `${board}${suffix}`), contentType);
}
