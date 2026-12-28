// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.tsx` include means tsc typechecks this file.
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmptyState, type EmptyStateProps } from '@gate/ui';
import { SetContents } from '../components/SetContents';
import { SetTemplate, type SetTemplateProps } from '../components/SetTemplate';
import type { CanonicalSet } from '../lib/baselines';
import type { CaptureSet } from '../lib/summary';
import type { SetShots } from '../lib/set-view';
import { NOT_FOUND } from './stubs/next-navigation';

/**
 * What the set page draws: the set, the corpus's empty state, or a miss.
 *
 * The four readers are mocked, so each case says what they answer and reads the
 * element the component returns, as report-contents does: what reaches the
 * template, and when nothing does.
 */

const readers = vi.hoisted(() => ({
  resolveDataDir: vi.fn(),
  readSets: vi.fn(),
  readSetShots: vi.fn(),
  readCanonicalSet: vi.fn(),
}));

vi.mock('../lib/data', () => ({
  resolveDataDir: readers.resolveDataDir,
  readSets: readers.readSets,
}));
vi.mock('../lib/set-shots', () => ({ readSetShots: readers.readSetShots }));
vi.mock('../lib/baselines', async (original) => ({
  ...(await original<typeof import('../lib/baselines')>()),
  readCanonicalSet: readers.readCanonicalSet,
}));

const LABEL = 'main-2026-08-17';

const shotsOf = (label: string, isCanonical = false): SetShots => ({
  label,
  isCanonical,
  sections: [],
  shots: 3,
  bytes: 1024,
  ignored: [],
  env: null,
});

const entryOf = (label: string): CaptureSet => ({
  label,
  sha: 'abc1234',
  branch: 'main',
  capturedAt: '2026-08-17T10:00:00Z',
  stories: 3,
});

const CORPUS: CanonicalSet = {
  label: 'baselines',
  sha: 'def5678',
  acceptedAt: '2026-08-01',
  stories: 3,
  bytes: 2048,
};

const contentsFor = (
  label: string,
  query: Record<string, string | string[] | undefined> = {},
) =>
  SetContents({
    params: Promise.resolve({ label }),
    searchParams: Promise.resolve(query),
  });

beforeEach(() => {
  readers.resolveDataDir.mockResolvedValue({ dir: '/data', isSample: false });
  readers.readSets.mockResolvedValue({ sets: [entryOf('other-set'), entryOf(LABEL)] });
  readers.readSetShots.mockResolvedValue(null);
  readers.readCanonicalSet.mockResolvedValue(CORPUS);
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('SetContents', () => {
  it('hands a set with shots to the template with its registry entry and the filter the query names', async () => {
    // Arrange
    const shots = shotsOf(LABEL);
    readers.readSetShots.mockResolvedValue(shots);

    // Act
    const element = (await contentsFor(LABEL, {
      theme: 'dark',
      viewport: 'mobile',
    })) as ReactElement<SetTemplateProps>;

    // Assert
    expect(element.type).toBe(SetTemplate);
    expect(element.props).toEqual({
      shots,
      set: entryOf(LABEL),
      corpus: null,
      filter: { theme: 'dark', viewport: 'mobile' },
    });
  });

  it('hands over a set with no registry entry as set: null', async () => {
    // Arrange
    readers.readSetShots.mockResolvedValue(shotsOf('copied-by-hand'));

    // Act
    const element = (await contentsFor(
      'copied-by-hand',
    )) as ReactElement<SetTemplateProps>;

    // Assert
    expect(element.props.set).toBeNull();
  });

  it('hands the corpus over with the corpus shots', async () => {
    // Arrange
    readers.readSetShots.mockResolvedValue(shotsOf('baselines', true));

    // Act
    const element = (await contentsFor('baselines')) as ReactElement<SetTemplateProps>;

    // Assert
    expect(element.props.corpus).toEqual(CORPUS);
  });

  it('hands any other set over with corpus: null, though the corpus was read', async () => {
    // Arrange
    readers.readSetShots.mockResolvedValue(shotsOf(LABEL));

    // Act
    const element = (await contentsFor(LABEL)) as ReactElement<SetTemplateProps>;

    // Assert
    expect(element.props.corpus).toBeNull();
  });

  it('draws the empty state for baselines with no shots, without calling notFound', async () => {
    // Arrange: readSetShots answers null, as it does with no checkout behind the instance.

    // Act
    const element = (await contentsFor('baselines')) as ReactElement<EmptyStateProps>;

    // Assert
    expect(element.type).toBe(EmptyState);
    expect(element.props.message).toMatch(/no checkout behind it/);
  });

  it('calls notFound for any other label with no shots', async () => {
    // Arrange
    const label = 'nothing-here';

    // Act
    const read = contentsFor(label);

    // Assert
    await expect(read).rejects.toThrow(NOT_FOUND);
  });

  it('asks the readers for the label the params name, in the resolved data directory', async () => {
    // Arrange
    readers.readSetShots.mockResolvedValue(shotsOf(LABEL));

    // Act
    await contentsFor(LABEL);

    // Assert
    const [dir, , label] = readers.readSetShots.mock.calls[0] ?? [];
    expect({ dir, label, sets: readers.readSets.mock.calls }).toEqual({
      dir: '/data',
      label: LABEL,
      sets: [['/data']],
    });
  });
});
