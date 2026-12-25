import { describe, expect, it } from 'vitest';
import ManualPage, { generateMetadata, generateStaticParams } from '@/app/[slug]/page';

/**
 * The `[slug]` route's own decisions, apart from what it renders: which slugs it
 * prerenders, and what it answers for one it does not know. `pages.test.ts` and
 * `share.test.ts` reach this route only with published slugs, so the miss went
 * unproven there.
 *
 * The miss stays reachable on purpose: `dynamicParams = false` is refused under
 * `cacheComponents`, so `notFound()` is the only thing between an unknown slug
 * and a page.
 */

// Duplicated from lib/allowlist.ts on purpose: an expectation that imports the
// value under test cannot catch that value being wrong.
const PUBLISHED = ['console', 'report', 'sample'];

// What `notFound()` throws, as Next's not-found boundary recognises it.
const NOT_FOUND = { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' };

describe('the [slug] route', () => {
  it('prerenders exactly the published pages', () => {
    // Arrange: the allowlist, through the route.

    // Act
    const params = generateStaticParams();

    // Assert
    expect(params.map((p) => p.slug).sort()).toEqual([...PUBLISHED].sort());
  });

  it('gives an unknown slug no metadata of its own', async () => {
    // Arrange
    const params = Promise.resolve({ slug: 'no-such-page' });

    // Act
    const metadata = await generateMetadata({ params });

    // Assert
    expect(metadata).toEqual({});
  });

  it('answers an unknown slug with not-found', async () => {
    // Arrange
    const params = Promise.resolve({ slug: 'no-such-page' });

    // Act
    const rendering = ManualPage({ params });

    // Assert
    await expect(rendering).rejects.toMatchObject(NOT_FOUND);
  });
});
