import type { Metadata } from 'next';
import NextLink from 'next/link';

import { EmptyState, Link, Text } from '@gate/ui';

import { StoredTheme } from '@/components/StoredTheme';

/**
 * What every miss in census renders: an address no route matches, and the
 * `notFound()` a workspace, a dimension or a category page calls for a name it
 * does not know. It sits inside the frame the root layout draws, like every page, and
 * says the one thing to do next. The empty home's shape, since both are a page
 * with nothing measured to show. Next builds a miss's document in the browser,
 * so the stored theme is applied again here (`components/StoredTheme.tsx`).
 */

export const NOT_FOUND_TITLE = 'Nothing at this address';
export const NOT_FOUND_NOTE =
  'No workspace, dimension or category of this census lives here. It may have been renamed since the link was made.';
export const NOT_FOUND_ACTION = 'Back to the overview';

export const metadata: Metadata = { title: NOT_FOUND_TITLE };

export default function NotFound() {
  return (
    <main className="census-main">
      <StoredTheme />
      <div className="census-intro">
        <Text variant="heading-1" className="census-title">
          Census
        </Text>
      </div>
      <EmptyState
        className="census-empty"
        message={
          <>
            <span className="census-empty__title">{NOT_FOUND_TITLE}</span>
            <span className="census-empty__body">{NOT_FOUND_NOTE}</span>
          </>
        }
        action={
          <Link as={NextLink} href="/">
            {NOT_FOUND_ACTION}
          </Link>
        }
      />
    </main>
  );
}
