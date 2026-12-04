import { Card, Skeleton, Stack } from '@gate/ui';

/**
 * The intro both census pages open with: the title, then the lines under it
 * (the subtitle and the tools on `/`, the path and the tools on a workspace).
 */
function IntroSkeleton() {
  return (
    <Stack gap={3} className="census-intro">
      <Skeleton variant="block" height={10} width={16} />
      <Skeleton />
      <Skeleton width={16} />
    </Stack>
  );
}

/** One SectionCard's shape: the caps heading, its line, then the figure. */
function SectionCardSkeleton() {
  return (
    <Card>
      <Stack gap={3}>
        <Skeleton width={12} />
        <Skeleton />
        <Skeleton variant="block" height={16} />
      </Stack>
    </Card>
  );
}

/**
 * Mirrors HomeScreen's shape: the intro above the measured home's cards.
 * Prerendered today, so this shows only if `/` goes dynamic.
 */
export function HomeLoading() {
  return (
    <Stack as="main" gap={6} className="census-main">
      <IntroSkeleton />
      <SectionCardSkeleton />
      <SectionCardSkeleton />
      <SectionCardSkeleton />
      <SectionCardSkeleton />
    </Stack>
  );
}

/**
 * Mirrors DimensionScreen's shape: the intro, the one coverage row and the
 * metrics, then the dimension's own cards and its gaps. Prerendered today, so
 * this shows only if `/dimension/[dimension]` goes dynamic.
 */
export function DimensionLoading() {
  return (
    <Stack as="main" gap={6} className="census-main">
      <IntroSkeleton />
      <SectionCardSkeleton />
      <SectionCardSkeleton />
      <SectionCardSkeleton />
    </Stack>
  );
}

/** One dimension's StatTile: its label, its value and its detail line. */
function TileSkeleton() {
  return (
    <Card>
      <Stack gap={2}>
        <Skeleton width={10} />
        <Skeleton variant="block" height={8} width={12} />
        <Skeleton />
      </Stack>
    </Card>
  );
}

/**
 * Mirrors WorkspaceScreen's shape: the intro, the four dimension tiles, then
 * the code and health cards. Prerendered today, so this shows only if
 * `/[workspace]` goes dynamic.
 */
export function WorkspaceLoading() {
  return (
    <Stack as="main" gap={6} className="census-main census-workspace">
      <IntroSkeleton />
      <div className="census-tiles">
        <TileSkeleton />
        <TileSkeleton />
        <TileSkeleton />
        <TileSkeleton />
      </div>
      <SectionCardSkeleton />
      <SectionCardSkeleton />
    </Stack>
  );
}
