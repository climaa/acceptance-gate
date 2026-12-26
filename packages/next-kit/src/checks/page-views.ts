import { afterEach, describe, expect, it, vi } from 'vitest';

/** What an app's suite draws in the beacon's place, so the markup says it was mounted. */
export const BEACON_MARK = 'page-view-beacon';

/**
 * Who the page-view beacon reports for: the live site, and nothing else. A preview
 * deployment builds with NODE_ENV=production like the real one, so the vendor's own
 * environment detection would count a reviewer clicking through a login-protected
 * preview as a reader.
 *
 * The gate is the subject here, not the vendor's script. The app mocks
 * `@gate/next-kit/analytics` with a `SiteAnalytics` that draws `BEACON_MARK`, and
 * `shell` renders its root layout with no page in it: this decision is the same on
 * every route.
 */
export const checkPageViews = (shell: () => string | Promise<string>) => {
  describe('the page-view beacon', () => {
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it('is wired into the shell on a production deployment', async () => {
      // Arrange
      vi.stubEnv('VERCEL_ENV', 'production');

      // Act
      const html = await shell();

      // Assert
      expect(html).toContain(BEACON_MARK);
    });

    // Previews sit behind Vercel auth, so every view they could report is a machine or a
    // reviewer. The unset case is stubbed rather than left ambient: a local build and the
    // e2e lane's run with no deployment environment at all, and an assertion that passes
    // because a variable happened to be unset is not one.
    it.each([
      ['a preview deployment', 'preview'],
      ['a build with no deployment environment', undefined],
    ])('stays out of %s', async (_, environment) => {
      // Arrange
      vi.stubEnv('VERCEL_ENV', environment);

      // Act
      const html = await shell();

      // Assert
      expect(html).toContain('<body');
      expect(html).not.toContain(BEACON_MARK);
    });
  });
};
