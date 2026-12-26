import { describe, expect, it } from 'vitest';

import { releaseTags } from './release-tags';

describe('releaseTags', () => {
  it('states the release and the commit', () => {
    // Arrange & Act & Assert
    expect(releaseTags('1.2.3', 'c03ef857')).toEqual({
      'app-version': '1.2.3',
      'app-commit': 'c03ef857',
    });
  });

  it.each([undefined, ''])('leaves the commit out when it is %o', (commit) => {
    // Arrange & Act & Assert
    expect(releaseTags('1.2.3', commit)).toEqual({ 'app-version': '1.2.3' });
  });
});
