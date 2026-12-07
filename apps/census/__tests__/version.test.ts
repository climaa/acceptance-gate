import { describe, expect, it } from 'vitest';

import manifest from '../package.json';
import { CENSUS_VERSION, changelogHref } from '../lib/version.ts';

describe('census’s release', () => {
  it('is the app’s own manifest version', () => {
    // Arrange · Act
    const version = CENSUS_VERSION;

    // Assert
    expect(version).toBe(manifest.version);
  });

  it('leads, on this repository’s console, to its article on the blog’s changelog, tagged once', () => {
    // Arrange
    const repoHref = 'https://github.com/climaa/acceptance-gate';

    // Act
    const href = changelogHref('1.13.1', repoHref);

    // Assert
    expect(href).toBe('https://blog.carloslima.dev/changelog?utm_source=census#v1.13.1');
    expect(href.match(/utm_source=/g)).toHaveLength(1);
  });

  it('leads, on another repository’s console, to that repository’s releases, untagged', () => {
    // Arrange
    const repoHref = 'https://github.com/climaa/portafolio';

    // Act
    const href = changelogHref('1.13.1', repoHref);

    // Assert
    expect(href).toBe('https://github.com/climaa/portafolio/releases');
  });
});
