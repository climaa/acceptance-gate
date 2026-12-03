import { Skeleton, Stack } from '@gate/ui';

/*
 * Route-level loading states for the console. Each page already streams its
 * body through an in-page `<Suspense>` fallback, which stays: these cover the
 * navigation into a route, before its static shell arrives.
 *
 * The frames are the console's own surfaces, `vd-panel` and `vd-card`, rather
 * than `@gate/ui`'s Card: the dashboard's panels and the report's story cards
 * are drawn with those classes, so the placeholder sits where the page will.
 * It is also the one frame every served repository's console has: three of
 * them have no Card.
 */

/** One dashboard Panel's shape: its caps title above a few rows. */
function PanelSkeleton({ rows }: { rows: number }) {
  return (
    <div className="vd-panel">
      <Stack gap={4}>
        <Skeleton width={12} />
        <Skeleton lines={rows} />
      </Stack>
    </div>
  );
}

/**
 * Mirrors DashboardTemplate's shape: the two console columns, sets and reports
 * on one side, the job panel and history on the other.
 */
export function ConsoleLoading() {
  return (
    <div className="vd-console">
      <Stack gap={6} className="vd-console__column">
        <PanelSkeleton rows={4} />
        <PanelSkeleton rows={4} />
      </Stack>
      <Stack gap={6} className="vd-console__column">
        <PanelSkeleton rows={3} />
        <PanelSkeleton rows={4} />
      </Stack>
    </div>
  );
}

/** The header a report and a set open with: the back link, the heading, the facts under it. */
function HeaderSkeleton() {
  return (
    <Stack gap={3}>
      <Stack direction="row" gap={3} align="baseline" wrap>
        <Skeleton width={12} />
        <Skeleton variant="block" height={8} width={16} />
      </Stack>
      <Skeleton lines={2} />
    </Stack>
  );
}

/** One story's report card: its head and a few lines of variants. */
function StoryCardSkeleton() {
  return (
    <div className="vd-card">
      <Skeleton lines={3} />
    </div>
  );
}

/**
 * Mirrors ReportTemplate's shape: the header, then one card per story's
 * variants. Shared by `/report/[id]` and `/report/[id]/compare/[key]`, which
 * draws the same report under its comparison.
 */
export function ReportLoading() {
  return (
    <Stack gap={6}>
      <HeaderSkeleton />
      <StoryCardSkeleton />
      <StoryCardSkeleton />
    </Stack>
  );
}

/** One tier section of a set: its title above a row of screenshot thumbnails. */
function TierSkeleton() {
  return (
    <Stack gap={3}>
      <Skeleton width={12} />
      <Stack direction="row" gap={4} wrap>
        <Skeleton variant="block" width={16} height={16} />
        <Skeleton variant="block" width={16} height={16} />
        <Skeleton variant="block" width={16} height={16} />
        <Skeleton variant="block" width={16} height={16} />
      </Stack>
    </Stack>
  );
}

/** Mirrors SetTemplate's shape: the header, then the screenshots tier by tier. */
export function SetLoading() {
  return (
    <Stack gap={5}>
      <HeaderSkeleton />
      <TierSkeleton />
      <TierSkeleton />
    </Stack>
  );
}

/**
 * Mirrors ShotView expanded to a page: the head row (back link and the
 * variant key), the note under it, then the screenshot.
 */
export function ShotLoading() {
  return (
    <Stack gap={3}>
      <Stack direction="row" gap={3} align="baseline" wrap>
        <Skeleton width={12} />
        <Skeleton width={16} />
      </Stack>
      <Skeleton />
      <Skeleton variant="block" height={16} />
    </Stack>
  );
}
