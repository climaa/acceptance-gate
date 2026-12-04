import { Skeleton, Stack } from '@gate/ui';
import { PostCardSkeleton } from '@/lib/loading-skeletons';

/**
 * Mirrors HomeScreen's shape: the hero (title, lead, thesis), then the latest
 * posts under their section heading, one card-shaped placeholder per post the
 * page lists. Prerendered today, so this shows only if `/` goes dynamic.
 * In the `(home)` group so it wraps `/` alone: at the app's root it wrapped
 * every route, and hid the posts' content from a reader without JavaScript.
 */
export default function Loading() {
  return (
    <Stack gap={12}>
      <Stack gap={4}>
        <Skeleton variant="block" height={10} />
        <Skeleton lines={3} />
        <Skeleton width={16} />
      </Stack>
      <Stack gap={5}>
        <Skeleton height={6} width={16} />
        <Stack gap={3}>
          <PostCardSkeleton />
          <PostCardSkeleton />
          <PostCardSkeleton />
          <PostCardSkeleton />
        </Stack>
      </Stack>
    </Stack>
  );
}
