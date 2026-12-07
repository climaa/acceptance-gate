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

  it('leads to its own article on the changelog, tagged once as having left census', () => {
    // Arrange
    const version = '1.13.1';

    // Act
    const href = changelogHref(version);

    // Assert
    expect(href).toBe('https://carloslima.dev/changelog?utm_source=census#v1.13.1');
    expect(href.match(/utm_source=/g)).toHaveLength(1);
  });
});
