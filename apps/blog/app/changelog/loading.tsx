import { Prose, Skeleton, Stack } from '@gate/ui';

/**
 * One release entry's shape: the version and date row, the heading, then body
 * lines in `Prose`, as ChangelogScreen's ReleaseEntry draws them.
 */
function ReleaseSkeleton() {
  return (
    <Stack gap={3}>
      <Stack gap={2}>
        <Stack direction="row" gap={3} align="center" wrap>
          <Skeleton width={12} />
          <Skeleton width={10} />
        </Stack>
        <Skeleton height={6} />
      </Stack>
      <Prose>
        <Skeleton lines={4} />
      </Prose>
    </Stack>
  );
}

/**
 * Mirrors ChangelogScreen's main column: the title, the intro, then the
 * releases at the gap between two releases. No aside: the comment control is
 * there only once releases are, and a placeholder for it would promise one.
 * Prerendered today, so this shows only if `/changelog` goes dynamic.
 */
export default function Loading() {
  return (
    <Stack gap={8}>
      <Skeleton variant="block" height={10} width={16} />
      <Prose>
        <Skeleton lines={3} />
      </Prose>
      <Stack gap={10}>
        <ReleaseSkeleton />
        <ReleaseSkeleton />
      </Stack>
    </Stack>
  );
}
