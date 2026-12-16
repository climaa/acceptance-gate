// Read against the real `designs/exports/`, as the designs route's test is: the
// tile maps a deployment ships are the ones a variant's board is looked up in.
import { describe, expect, it } from 'vitest';
import { readBoardHomes } from '../lib/board-homes';

describe('readBoardHomes', () => {
  it('finds a variant on the page of the tier board whose tile map lists it', async () => {
    // Act
    const homes = await readBoardHomes();

    // Assert
    expect(homes['atoms__desktop__light__atoms-badge--accent']).toBe('01-atoms-1');
    expect(homes['molecules__desktop__dark__molecules-videofacade--default']).toBe(
      '02-molecules-3',
    );
  });

  it('knows nothing of a key no tile map lists', async () => {
    // Act
    const homes = await readBoardHomes();

    // Assert
    expect(homes['atoms__desktop__light__atoms-nothing--here']).toBeUndefined();
  });
});
