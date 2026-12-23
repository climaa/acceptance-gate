import { Card, Skeleton, Stack } from '@gate/ui';
import { Prose } from '@gate/ui-extend';

/** The header every manual page opens with: the title, then its lead in `Prose`. */
function HeaderSkeleton() {
  return (
    <Stack gap={4}>
      <Skeleton variant="block" height={10} width={16} />
      <Prose>
        <Skeleton lines={3} />
      </Prose>
    </Stack>
  );
}

/** One card's shape: its title, then the lines under it. */
function CardSkeleton({ className }: { className?: string }) {
  return (
    <Card className={className}>
      <Stack gap={3}>
        <Skeleton height={5} />
        <Skeleton lines={3} />
      </Stack>
    </Card>
  );
}

/**
 * The index's shape before it became the cover: the header, a card under it,
 * a grid of page cards and a closing section. Not yet redrawn as the cover's
 * tour card and reference rows. Prerendered today, so this shows only if `/`
 * goes dynamic.
 */
export function IndexLoading() {
  return (
    <Stack gap={10}>
      <HeaderSkeleton />
      <CardSkeleton className="manual-start" />
      <div className="manual-index">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>
      <Stack gap={3}>
        <Skeleton height={6} width={16} />
        <Prose>
          <Skeleton lines={3} />
        </Prose>
      </Stack>
    </Stack>
  );
}

/**
 * The shape `/[slug]` and `/start` share: the header above a column of cards,
 * a scenario each on a reference page and a step each on the tour.
 * Prerendered today, so this shows only if either route goes dynamic.
 */
export function ManualPageLoading() {
  return (
    <Stack gap={10}>
      <HeaderSkeleton />
      <Stack gap={5}>
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </Stack>
    </Stack>
  );
}
