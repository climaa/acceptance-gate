import { describe, expect, it } from 'vitest';

import { readRouteState, routeStateSubject } from '@/lib/route-gap.ts';

describe('readRouteState', () => {
  it.each([
    ['/', 'loading'],
    ['/set/[label]', 'not-found'],
    ['/a:b', 'error'],
  ])(
    'reads back the route %s and the state %s its subject was written from',
    (route, state) => {
      // Arrange
      const subject = routeStateSubject(route, state);

      // Act
      const read = readRouteState(subject);

      // Assert
      expect(read).toEqual({ route, state });
    },
  );
});
