import { describe, expect, it } from 'vitest';

import manifest from '../package.json';
import { CENSUS_VERSION, releaseOf } from '../lib/version.ts';

describe('census’s release', () => {
  it('is the app’s own manifest version unless a story pins one', () => {
    // Arrange · Act
    const release = releaseOf('https://github.com/climaa/acceptance-gate');

    // Assert
    expect(CENSUS_VERSION).toBe(manifest.version);
    expect(release.version).toBe(manifest.version);
  });

  it('leads, on this repository’s console, to its article on the blog’s changelog, tagged once', () => {
    // Arrange
    const repoHref = 'https://github.com/climaa/acceptance-gate';

    // Act
    const release = releaseOf(repoHref, '1.13.1');

    // Assert
    expect(release).toEqual({
      version: '1.13.1',
      href: 'https://blog.carloslima.dev/changelog?utm_source=census#v1.13.1',
      notes: 'release notes',
    });
    expect(release.href.match(/utm_source=/g)).toHaveLength(1);
  });

  it('leads, on another repository’s console, to that repository’s releases, untagged and named as such', () => {
    // Arrange
    const repoHref = 'https://github.com/climaa/portafolio';

    // Act
    const release = releaseOf(repoHref, '1.13.1');

    // Assert
    expect(release.href).toBe('https://github.com/climaa/portafolio/releases');
    expect(release.notes).toBe('this repository’s releases');
  });
});
