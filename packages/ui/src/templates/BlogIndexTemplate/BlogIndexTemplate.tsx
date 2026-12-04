import { clsx } from 'clsx';
import type { ReactNode } from 'react';

import { EmptyState } from '../../atoms/EmptyState/EmptyState';
import { Stack } from '../../atoms/Stack/Stack';
import { PostCard, type PostCardProps } from '../../molecules/PostCard/PostCard';

/**
 * `headingLevel` is the template's to give, not the caller's: the title above the
 * list is the page's `<h1>`, so every card below it is an `<h2>`. The level is the
 * one part of a card this layout already knows.
 */
type BlogIndexPost = Omit<PostCardProps, 'headingLevel'>;

export interface BlogIndexTemplateProps {
  title: string;
  intro?: ReactNode;
  posts: BlogIndexPost[];
  /**
   * What the empty state says. A slot rather than a string this package writes:
   * `/blog` and `/tags/[tag]` are empty for different reasons, and neither
   * wording belongs to the design system.
   */
  empty?: ReactNode;
  /**
   * What the empty state offers as a way on, beside what it says. `EmptyState`
   * has carried the slot since it was drawn; this is the template handing it
   * through, because a page with nothing on it is exactly where a reader needs
   * a route out and the layout is the only thing here that knows the list is
   * empty.
   */
  emptyAction?: ReactNode;
  /**
   * The page control under the list — a `Pagination`, on the pages that have
   * one. A slot rather than page numbers: the template knows nothing about how
   * many posts there are or where the other pages live, and a tag page has no
   * pages at all. Rendered only under a list, never under the empty state.
   */
  pagination?: ReactNode;
  className?: string;
}

/** True of any empty list of posts, which is all a fallback can be. */
const DEFAULT_EMPTY_MESSAGE = 'No posts yet.';

/**
 * Post-list page layout: a heading, an optional intro, and one `PostCard` per post
 * — or an `EmptyState` when there are none.
 *
 * A template owns arrangement and nothing else: it fetches nothing, is not async
 * and receives every post as a prop, which is what lets `/blog`, `/tags/[tag]` and
 * a Storybook story render the same component against their own data.
 */
export function BlogIndexTemplate({
  title,
  intro,
  posts,
  empty,
  emptyAction,
  pagination,
  className,
}: BlogIndexTemplateProps) {
  return (
    <Stack gap={8} className={clsx('ds-blog-index', className)}>
      <Stack gap={2}>
        <h1 className="ds-blog-index__title">{title}</h1>
        {intro && <p className="ds-blog-index__intro">{intro}</p>}
      </Stack>

      {posts.length > 0 ? (
        <Stack gap={3} className="ds-blog-index__list">
          {posts.map((post) => (
            <PostCard key={post.href} {...post} headingLevel="h2" />
          ))}
        </Stack>
      ) : (
        <EmptyState message={empty ?? DEFAULT_EMPTY_MESSAGE} action={emptyAction} />
      )}

      {/* Placed as a child, not wrapped: a `Pagination` with one page renders
          null, and a wrapper around null would still take the Stack's gap. */}
      {posts.length > 0 && pagination}
    </Stack>
  );
}
