import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Skeleton, Stack } from '@gate/ui';
import { SetContents } from '@/components/SetContents';
import { SetLabelSchema } from '@/lib/job-contract';
import { pageMetadata } from '@/lib/share';
import { setHref } from '@/lib/shots';
import { NOT_FOUND_TITLE } from '@/lib/site';

/**
 * The set route: one screenshot set, read and handed to the template.
 *
 * The third route on this console, and the one that answers a question the other
 * two could not: a report needs two sets and a set needs a capture, so a fresh
 * checkout — which has captured nothing — had no way to look at the corpus every
 * pull request is judged against.
 */

/** The label is the page's `<h1>`, so it is the `<title>` too, and the root
 *  layout's `%s · visual-diff console` template wraps it. Validated for the same
 *  reason the report route validates its id: a title is the part of a miss a
 *  reader keeps, in a tab strip and in their history. A label that passes
 *  previews under it too, at the set's own address. */
export async function generateMetadata({
  params,
}: PageProps<'/set/[label]'>): Promise<Metadata> {
  const { label } = await params;
  if (!SetLabelSchema.safeParse(label).success) return { title: NOT_FOUND_TITLE };

  return pageMetadata({
    path: setHref(label),
    title: label,
    description: `Screenshot set ${label}: every screenshot it holds, by tier, viewport and theme.`,
  });
}

export default function SetPage({ params, searchParams }: PageProps<'/set/[label]'>) {
  return (
    <Stack gap={6}>
      {/* `params` is request data and the shots are read per request, so the
          whole body is a dynamic hole — awaited inside the boundary, never above
          it, or the route would have no static shell at all. `searchParams` is
          awaited in the same hole, for the same reason: the filter a link names
          is checked on the server, so a shared view opens filtered on first
          paint, with or without JavaScript. */}
      <Suspense fallback={<Skeleton lines={4} />}>
        <SetContents params={params} searchParams={searchParams} />
      </Suspense>
    </Stack>
  );
}
