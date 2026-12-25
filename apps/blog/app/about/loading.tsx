import { Skeleton, Stack } from '@gate/ui';
import { Prose } from '@gate/ui-extend';

/**
 * Mirrors AboutScreen's shape: the page title above one column of body lines
 * constrained by `Prose`, as the real text is. Prerendered today, so this shows
 * only if `/about` goes dynamic.
 */
export default function Loading() {
  return (
    <Stack gap={8}>
      <Skeleton variant="block" height={10} width={16} />
      <Prose>
        <Skeleton lines={8} />
      </Prose>
    </Stack>
  );
}
