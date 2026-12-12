import { NextResponse, type NextRequest } from 'next/server';

import { PUBLISHED_ROUTES } from '@/lib/allowlist';

/**
 * The one thing a route under `cacheComponents` cannot do for itself: answer a
 * miss with a 404.
 *
 * `/[slug]` streams, so the App Shell above it is on the wire before
 * `notFound()` runs — the response line is already a `200` and the miss is
 * communicated inside the stream. Measured before this file existed:
 * `/nonsense` answered `200` with a not-found body, while `/a/b` answered `404`
 * because no route matched it at all.
 *
 * `export const dynamicParams = false` is what this would be on any other Next
 * app, and the build refuses it outright here — the option is not compatible
 * with `cacheComponents`. `apps/blog/proxy.ts` carries the long form of this
 * argument, the citations, and the note that indexing was never the problem
 * (Next already writes `noindex` into a streamed miss). This is the same defect
 * on a smaller app, so this file states the shape and points there for the rest.
 *
 * The check is a list of full routes, run at every depth. A first-segment check
 * would wave `/console/x` through on the strength of `/console`, harmless only
 * while no two-segment route exists: the first dynamic one would stream and
 * answer `200` on a miss, exactly as `/[slug]` did.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const last = pathname.split('/').filter(Boolean).at(-1) ?? '';

  // Every depth arrives here, so a static file does too — `/favicon.ico`,
  // `/og/site.png`, `/robots.txt`, every image under `public/`. A dot in the
  // last segment separates the two: no page this app publishes has one, and
  // every file does.
  if (last.includes('.')) return NextResponse.next();

  // `/_not-found` is the target this file rewrites to, and the matcher matches
  // it — so without this the rewritten request is refused a second time on its
  // way to the same page. Next resolves it either way, measured: the reader gets
  // `app/not-found.tsx` under a 404 with or without this line. It stays because
  // a check that refuses its own destination is a trap. Next's own `/_next/`
  // assets and `/og/` cards never reach here; the matcher leaves them out.
  if (pathname.startsWith('/_')) return NextResponse.next();

  // `/start/` and `/start` are the same page; Next redirects one to the other,
  // and which of the two this sees is not worth depending on.
  const route = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  if (PUBLISHED_ROUTES.has(route)) return NextResponse.next();

  // Rewritten rather than answered from here, so the reader still gets
  // `app/not-found.tsx` — this app's own type, the header and footer, and a way
  // back to the index — under the status.
  return NextResponse.rewrite(new URL('/_not-found', request.url), { status: 404 });
}

// Every path but Next's own assets and the social cards: a miss at any depth is
// the proxy's to refuse, because the list above is of full routes and only it
// knows which exist. `/og/` stays outside, as `__tests__/share.test.ts` pins: a
// card is an image a crawler asks for, never a page to vouch for.
export const config = {
  matcher: ['/((?!_next/|og/).*)'],
};
