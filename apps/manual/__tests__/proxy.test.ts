import { NextRequest } from 'next/server';
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { describe, expect, it } from 'vitest';
import { MANUAL_PAGES, PUBLISHED_ROUTES, TOUR_SLUG } from '@/lib/allowlist';
import { config, proxy } from '../proxy';

/**
 * Which addresses reach a route and which are refused before one renders.
 *
 * What this cannot say is that the response line itself was a `404` rather than
 * a `200` with a not-found body streamed inside it — which is the entire defect
 * this file exists for. Only something speaking HTTP end to end can. `apps/blog`
 * has two acceptance scenarios for exactly that; this app has none, because its
 * own pages are not in the suite. So the status was measured by hand against a
 * production build, and what lives here is the decision underneath it: which
 * addresses the check calls known, and which inputs would make it refuse a page
 * that works.
 */

/** The response line, or `null` when the proxy let the request through. */
function statusOf(pathname: string): number | null {
  const response = proxy(new NextRequest(new URL(pathname, 'http://localhost:3400')));

  // `NextResponse.next()` is a 200 carrying the continue header; only a rewrite
  // sets a status of its own, so the header is what separates "passed through"
  // from "refused".
  return response.headers.get('x-middleware-next') ? null : response.status;
}

describe('proxy', () => {
  /**
   * Written out by hand rather than read from `PUBLISHED_ROUTES`: a loop over the
   * set the proxy consults proves nothing about whether that set is complete. A
   * sixth page joins this list in the PR that builds it.
   */
  it.each(['/', '/console', '/report', '/sample', '/start'])(
    'lets %s through',
    (pathname) => {
      // Arrange: the address, as a reader types it.

      // Act
      const status = statusOf(pathname);

      // Assert
      expect(status).toBeNull();
    },
  );

  /**
   * A two-segment address under a page this app publishes. No route answers one
   * today, but the first two-segment dynamic route would stream and answer 200
   * on a miss — so the proxy refuses anything it does not list in full, rather
   * than anything whose first segment it does not know.
   */
  it.each(['/nonsense', '/console/x', '/start/x', '/a/b'])(
    'refuses %s with a 404',
    (pathname) => {
      // Arrange
      const request = new NextRequest(new URL(pathname, 'http://localhost:3400'));

      // Act
      const response = proxy(request);

      // Assert
      expect(response.status).toBe(404);
      expect(response.headers.get('x-middleware-rewrite')).toContain('/_not-found');
    },
  );

  it('runs in front of every depth, so a two-segment miss reaches the check', () => {
    // Arrange
    const paths = ['/', '/console', '/console/x', '/a/b/c'];

    // Act
    const matched = paths.filter((url) => unstable_doesMiddlewareMatch({ config, url }));

    // Assert
    expect(matched).toEqual(['/', '/console', '/console/x', '/a/b/c']);
  });

  it('leaves Next’s own assets out of the matcher', () => {
    // Arrange
    const url = '/_next/static/chunks/app.js';

    // Act
    const matched = unstable_doesMiddlewareMatch({ config, url });

    // Assert
    expect(matched).toBe(false);
  });

  it('lets a trailing slash through as the page it names', () => {
    // Arrange: Next redirects `/start/` to `/start`, but the proxy may see either.

    // Act
    const status = statusOf('/start/');

    // Assert
    expect(status).toBeNull();
  });

  it('lets every published page through', () => {
    const refused = MANUAL_PAGES.filter((page) => statusOf(`/${page.slug}`) !== null);

    expect(refused.map((page) => page.slug)).toEqual([]);
  });

  /**
   * The trap this check sprang the day a page arrived that no `.feature`
   * backs. `/start` renders perfectly and was still rewritten to `/_not-found`
   * under a 404, because the allowlist was `findManualPage` and the tour is
   * not a manual page. Named explicitly rather than folded into the loop
   * above: a loop over the same set the proxy consults proves nothing about
   * whether that set is complete.
   */
  it('lets the tour through', () => {
    expect(statusOf(`/${TOUR_SLUG}`)).toBeNull();
  });

  it('lets every address the app publishes through', () => {
    const refused = [...PUBLISHED_ROUTES].filter((route) => statusOf(route) !== null);

    expect(refused).toEqual([]);
  });

  it('refuses a slug that names no page', () => {
    expect(statusOf('/esto-no-existe-jamas-12345')).toBe(404);
  });

  it('sends a refusal to the app’s own not-found page', () => {
    const response = proxy(new NextRequest(new URL('/nope', 'http://localhost:3400')));

    expect(response.headers.get('x-middleware-rewrite')).toContain('/_not-found');
  });

  // The regression this check could most easily cause. A root-level matcher sees
  // static files as slugs, and refusing them would take out the favicon and
  // every image stage 2 commits under public/.
  it('lets a root-level static file through', () => {
    const files = [
      '/favicon.ico',
      '/robots.txt',
      '/opengraph-image.png',
      '/images/console-light.jpg',
    ];

    const refused = files.filter((file) => statusOf(file) !== null);

    expect(refused).toEqual([]);
  });

  it('lets the index through', () => {
    expect(statusOf('/')).toBeNull();
  });

  // This file rewrites to `/_not-found`, which a one-segment matcher also
  // matches. Next renders the page either way, so this pins an invariant rather
  // than a fix: a check must not refuse its own destination.
  it('lets its own rewrite target through instead of refusing it again', () => {
    expect(statusOf('/_not-found')).toBeNull();
  });
});
