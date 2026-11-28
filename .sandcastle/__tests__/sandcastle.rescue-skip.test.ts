import {
  alreadyCommented,
  closedUnmergedPrFor,
  parseClosedPrs,
  rescueSkipComment,
  rescueSkipMarker,
} from '../sandcastle-rescue-skip.mts';

/** The pure half of the rescue's stale-branch rules (#923). */

describe('closedUnmergedPrFor', () => {
  it('finds a PR for the issue closed without merging', () => {
    // Arrange
    const prs = [
      {
        number: 1,
        headRefName: 'sandcastle/issue-42-a',
        mergedAt: '2026-11-01T00:00:00Z',
      },
      { number: 2, headRefName: 'sandcastle/issue-42-b', mergedAt: null },
    ];

    // Act / Assert
    expect(closedUnmergedPrFor(prs, '42')).toBe(2);
  });

  it('ignores merged PRs, other issues, a longer id with the same prefix and non-sandcastle heads', () => {
    // Arrange
    const prs = [
      {
        number: 1,
        headRefName: 'sandcastle/issue-42-a',
        mergedAt: '2026-11-01T00:00:00Z',
      },
      { number: 2, headRefName: 'sandcastle/issue-421-b', mergedAt: null },
      { number: 3, headRefName: 'feature/issue-42-c', mergedAt: null },
    ];

    // Act / Assert
    expect(closedUnmergedPrFor(prs, '42')).toBeNull();
  });
});

describe('parseClosedPrs', () => {
  it('reads gh pr list JSON, a missing mergedAt read as unmerged', () => {
    // Arrange
    const out = JSON.stringify([
      {
        number: 5,
        headRefName: 'sandcastle/issue-1-x',
        mergedAt: '2026-11-01T00:00:00Z',
      },
      { number: 6, headRefName: 'sandcastle/issue-1-y' },
      { number: 'seven', headRefName: 'sandcastle/issue-1-z', mergedAt: null },
    ]);

    // Act / Assert
    expect(parseClosedPrs(out)).toEqual([
      {
        number: 5,
        headRefName: 'sandcastle/issue-1-x',
        mergedAt: '2026-11-01T00:00:00Z',
      },
      { number: 6, headRefName: 'sandcastle/issue-1-y', mergedAt: null },
    ]);
  });

  it('reads output that is not a JSON array as no PRs', () => {
    // Act / Assert
    expect(parseClosedPrs('not json')).toEqual([]);
    expect(parseClosedPrs('{"number":1}')).toEqual([]);
  });
});

describe('the skip comment', () => {
  const branch = 'sandcastle/issue-9-x';
  const tip = '0123456789abcdef0123456789abcdef01234567';

  it('opens with a marker that changes with the rule and the tip', () => {
    // Arrange
    const marker = rescueSkipMarker(branch, 'conflicts', tip);

    // Act
    const body = rescueSkipComment({
      id: '9',
      branch,
      tip,
      skip: { reason: 'conflicts', detail: 'it does not merge cleanly into origin/main' },
    });

    // Assert
    expect(body.split('\n')[0]).toBe(marker);
    expect(body).toContain(
      'skipped `sandcastle/issue-9-x` at `0123456789ab`: it does not merge cleanly',
    );
    expect(alreadyCommented([body], marker)).toBe(true);
    expect(
      alreadyCommented([body], rescueSkipMarker(branch, 'conflicts', 'f'.repeat(40))),
    ).toBe(false);
    expect(alreadyCommented([body], rescueSkipMarker(branch, 'closed-pr', tip))).toBe(
      false,
    );
  });

  it('tells a closed-PR skip how to re-implement, and names an unknown tip', () => {
    // Act
    const body = rescueSkipComment({
      id: '9',
      branch,
      tip: null,
      skip: { reason: 'closed-pr', detail: '#9 had PR #12 closed unmerged' },
    });

    // Assert
    expect(body).toContain('tip=unknown');
    expect(body).toContain(
      'skipped `sandcastle/issue-9-x`: #9 had PR #12 closed unmerged.',
    );
    expect(body).toContain('re-implemented from the current base');
  });
});
