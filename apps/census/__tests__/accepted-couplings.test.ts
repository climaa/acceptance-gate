import { describe, expect, it } from 'vitest';

import {
  acceptedField,
  withoutAcceptedCouplings,
  withoutOwnSheetCouplings,
} from '@/lib/accepted-couplings.ts';
import type { FallowReports } from '@/lib/collect/health.ts';

const FIXTURES = 'apps/e2e/steps/acceptance/fixtures.ts';
const INTEGRITY = 'apps/e2e/scripts/suite-integrity.mjs';

const coupling = (partner: string) =>
  `Changes with ${partner} in 12 commits (62% coupling) without an import, make the dependency explicit or move the shared logic into one module`;

const target = (path: string, recommendation: string) => ({
  path,
  priority: 10,
  effort: 'medium',
  recommendation,
});

/** fallow's health report, trimmed to its targets: the only field the filter reads. */
const reportsWith = (targets: ReturnType<typeof target>[] | undefined) =>
  ({ health: { targets } }) as unknown as FallowReports;

const ACCEPTED = [
  {
    paths: [FIXTURES, INTEGRITY] as [string, string],
    reason: 'One scenario, two counts.',
  },
];

describe('withoutAcceptedCouplings', () => {
  it("drops an accepted pair's coupling targets and keeps every other target on the same file", () => {
    // Arrange
    const unused = target(
      FIXTURES,
      'Remove 2 unused exports to reduce surface area (10% dead)',
    );
    const otherPartner = target(FIXTURES, coupling('console.ts'));
    const reports = reportsWith([
      target(FIXTURES, coupling('suite-integrity.mjs')),
      unused,
      otherPartner,
      target(INTEGRITY, coupling('fixtures.ts')),
    ]);

    // Act
    const { reports: kept, explained } = withoutAcceptedCouplings(reports, ACCEPTED);

    // Assert
    expect(kept.health.targets).toEqual([unused, otherPartner]);
    expect(explained).toEqual(ACCEPTED);
  });

  it('reads a partner fallow names by a longer part of its path', () => {
    // Arrange
    const reports = reportsWith([target(INTEGRITY, coupling('acceptance/fixtures.ts'))]);

    // Act
    const { reports: kept, stale } = withoutAcceptedCouplings(reports, ACCEPTED);

    // Assert
    expect({ targets: kept.health.targets, stale }).toEqual({ targets: [], stale: [] });
  });

  it('keeps a coupling whose partner only shares the accepted file’s name', () => {
    // Arrange
    const elsewhere = target(FIXTURES, coupling('other/suite-integrity.mjs'));
    const reports = reportsWith([elsewhere]);

    // Act
    const { reports: kept } = withoutAcceptedCouplings(reports, ACCEPTED);

    // Assert
    expect(kept.health.targets).toEqual([elsewhere]);
  });

  it('names an accepted pair fallow does not report as stale', () => {
    // Arrange
    const reports = reportsWith([target(FIXTURES, coupling('console.ts'))]);

    // Act
    const { explained, stale } = withoutAcceptedCouplings(reports, ACCEPTED);

    // Assert
    expect(explained).toEqual([]);
    expect(stale).toEqual([
      `acceptedCouplings.0: fallow reports no hidden coupling between ${FIXTURES} and ${INTEGRITY}`,
    ]);
  });

  it('names every accepted pair as stale when fallow reports no target at all', () => {
    // Arrange: fallow leaves `targets` out of a report with none.
    const reports = reportsWith(undefined);

    // Act
    const { reports: kept, stale } = withoutAcceptedCouplings(reports, ACCEPTED);

    // Assert
    expect({ targets: kept.health.targets, stale: stale.length }).toEqual({
      targets: [],
      stale: 1,
    });
  });

  it('leaves the reports as they are when nothing is accepted', () => {
    // Arrange
    const reports = reportsWith([target(FIXTURES, coupling('suite-integrity.mjs'))]);

    // Act
    const read = withoutAcceptedCouplings(reports, []);

    // Assert
    expect(read).toEqual({ reports, explained: [], stale: [] });
  });
});

describe('acceptedField', () => {
  it('records nothing, not an empty list, when no pair explained a target', () => {
    // Arrange & Act & Assert
    expect(acceptedField([], [])).toEqual({});
  });

  it('keeps a pair with one file in a workspace left out, and drops one wholly in it', () => {
    // Arrange
    const across = { paths: ['packages/ui/a.ts', 'apps/web/b.ts'], reason: 'Across.' };
    const inside = { paths: ['packages/ui/a.ts', 'packages/ui/c.ts'], reason: 'Inside.' };

    // Act
    const field = acceptedField([across, inside] as (typeof ACCEPTED)[number][], [
      { path: 'packages/ui' },
    ]);

    // Assert
    expect(field).toEqual({ acceptedCouplings: [across] });
  });
});

describe('withoutOwnSheetCouplings', () => {
  const SIDEBAR = 'packages/ui/src/organisms/Sidebar/Sidebar';
  const has = (path: string) => path === `${SIDEBAR}.css`;

  it.each(['.tsx', '.test.tsx'])(
    "drops the coupling of a component's %s with the sheet beside it",
    (extension) => {
      // Arrange
      const reports = reportsWith([
        target(`${SIDEBAR}${extension}`, coupling('Sidebar.css')),
        target(`${SIDEBAR}${extension}`, coupling('Sidebar/Sidebar.css')),
      ]);

      // Act
      const kept = withoutOwnSheetCouplings(reports, has);

      // Assert
      expect(kept.health.targets).toEqual([]);
    },
  );

  it('keeps every other target, on the component or on another file', () => {
    // Arrange
    const others = [
      target(`${SIDEBAR}.tsx`, coupling('globals.css')),
      target(`${SIDEBAR}.tsx`, coupling('other/Sidebar.css')),
      target(
        `${SIDEBAR}.tsx`,
        'Remove 2 unused exports to reduce surface area (10% dead)',
      ),
      target('apps/census/components/Home.tsx', coupling('Sidebar.css')),
      target('packages/ui/src/organisms/Sidebar/groups.ts', coupling('Sidebar.css')),
    ];

    // Act
    const kept = withoutOwnSheetCouplings(reportsWith(others), has);

    // Assert
    expect(kept.health.targets).toEqual(others);
  });

  it('keeps a component coupled with a sheet of its name in another directory', () => {
    // Arrange: fallow names the partner by its file name alone.
    const elsewhere = target('apps/web/components/Sidebar.tsx', coupling('Sidebar.css'));

    // Act
    const kept = withoutOwnSheetCouplings(reportsWith([elsewhere]), has);

    // Assert
    expect(kept.health.targets).toEqual([elsewhere]);
  });

  it('leaves the reports as they are when fallow reports no target', () => {
    // Arrange
    const reports = reportsWith(undefined);

    // Act
    const kept = withoutOwnSheetCouplings(reports, has);

    // Assert
    expect(kept).toBe(reports);
  });
});
