import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** What an app hands over. Each is imported again for every case: the layout reads the
 *  commit once, when its module loads. */
export type ReleaseTagsUnderTest = {
  /** The version in the app's own manifest. */
  version: string;
  /** What the root layout states in `metadata.other`. */
  tags: () => Promise<unknown>;
  /** The app's `next.config.mjs`. */
  config: () => Promise<{ env?: Record<string, string | undefined> }>;
  /** The variable that carries the commit. */
  variable?: string;
};

/**
 * The two `<meta>` tags that say what is being served: the release, from the app's own
 * manifest, and the commit, from the variable the build is given.
 */
export const checkReleaseTags = ({
  version,
  tags,
  config,
  variable = 'VERCEL_GIT_COMMIT_SHA',
}: ReleaseTagsUnderTest) => {
  describe('the release tags in the layout metadata', () => {
    beforeEach(() => {
      vi.resetModules();
    });

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it('name the manifest version and the commit the build was cut from', async () => {
      // Arrange
      vi.stubEnv(variable, 'c03ef857');

      // Act
      const stated = await tags();

      // Assert
      expect(stated).toEqual({ 'app-version': version, 'app-commit': 'c03ef857' });
    });

    // Unset is any build off Vercel; empty is a project whose system variables are
    // switched off. Neither may print a tag with nothing in it.
    it.each([
      ['unset', undefined],
      ['empty', ''],
    ])('name no commit when the variable is %s', async (_, sha) => {
      // Arrange
      vi.stubEnv(variable, sha);

      // Act
      const stated = await tags();

      // Assert
      expect(stated).toEqual({ 'app-version': version });
    });

    // Next inlines a defined value only. Left undefined, the layout's read would stay
    // live, and a page rendered after the build would state whatever commit the
    // server's environment holds: so an unset variable is inlined too, as `''`.
    it.each([
      ['its commit', 'c03ef857', 'c03ef857'],
      ['an empty string when it has none', undefined, ''],
    ])('have the build inline %s', async (_, sha, inlined) => {
      // Arrange
      vi.stubEnv(variable, sha);

      // Act
      const { env } = await config();

      // Assert
      expect(env?.[variable]).toBe(inlined);
    });
  });
};
