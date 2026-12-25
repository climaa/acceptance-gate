import { isValidElement, type ReactElement } from 'react';
// Imported explicitly rather than relying on `globals: true` — same reason as
// content.test.ts: tsconfig's `**/*.ts` include means tsc typechecks this file.
import { describe, expect, it } from 'vitest';
import type { PaginationProps } from '@gate/ui';
import type { BlogIndexTemplateProps } from '@gate/ui-extend';
import BlogIndexPage from '../app/blog/page';
import BlogPagePage, {
  generateMetadata,
  generateStaticParams,
} from '../app/blog/page/[n]/page';
import { getAllPosts } from '../lib/posts';
import { drawn } from './drawn';

/**
 * The index, page by page: which posts each address lists, which addresses are
 * prerendered, and what the control under the list is told. The status line of
 * a miss is proxy.test.ts's; what renders under it is here.
 *
 * Both pages are read as the props their screen hands `BlogIndexTemplate`,
 * through `drawn`, the way pages.test.ts reads `/blog`.
 */

const PUBLISHED = getAllPosts();

// Duplicated from lib/paging.ts on purpose: an expectation that imports the
// value under test cannot catch that value being wrong.
const POSTS_PER_PAGE = 4;
const LAST_PAGE = Math.ceil(PUBLISHED.length / POSTS_PER_PAGE);

/**
 * `searchParams` beside `params` because `PageProps` is the whole contract Next
 * hands a page, not the half this one reads.
 */
const propsFor = (n: string) => ({
  params: Promise.resolve({ n }),
  searchParams: Promise.resolve({}),
});

const renderLaterPage = async (n: string): Promise<BlogIndexTemplateProps> =>
  drawn(await BlogPagePage(propsFor(n)));

const renderPageOne = (): BlogIndexTemplateProps => drawn(BlogIndexPage());

/** The control the page put under its list, read back through its own props. */
const paginationOf = (props: BlogIndexTemplateProps): PaginationProps => {
  const control = props.pagination;
  if (!isValidElement<PaginationProps>(control))
    throw new Error('no control under the list');
  return (control as ReactElement<PaginationProps>).props;
};

const hrefsOf = (props: BlogIndexTemplateProps) => props.posts.map((post) => post.href);

describe('content/posts', () => {
  // The cases below need a second page to exist; with four or fewer published
  // posts they would pass having tried nothing.
  it('carries more than one page of published posts', () => {
    // Arrange & Act & Assert
    expect(LAST_PAGE).toBeGreaterThan(1);
  });
});

describe('/blog/page/[n]', () => {
  it('prerenders every page after the first, and only those', () => {
    // Arrange
    const expected = Array.from({ length: LAST_PAGE - 1 }, (_, i) => ({
      n: String(i + 2),
    }));

    // Act
    const params = generateStaticParams();

    // Assert
    expect(params).toEqual(expected);
  });

  it('lists the posts that follow page 1, in order, without overlap', async () => {
    // Arrange
    const pageOne = hrefsOf(renderPageOne());

    // Act
    const pageTwo = hrefsOf(await renderLaterPage('2'));

    // Assert
    expect(pageTwo).toEqual(
      PUBLISHED.slice(POSTS_PER_PAGE, POSTS_PER_PAGE * 2).map(
        (post) => `/blog/${post.slug}`,
      ),
    );
    expect(pageTwo.some((href) => pageOne.includes(href))).toBe(false);
  });

  it('runs short on the last page rather than wrapping', async () => {
    // Arrange
    const lastPage = String(LAST_PAGE);

    // Act
    const last = await renderLaterPage(lastPage);

    // Assert
    expect(last.posts.length).toBe(PUBLISHED.length - POSTS_PER_PAGE * (LAST_PAGE - 1));
  });

  it('tells the control which page it is on and how many there are', async () => {
    // Arrange & Act
    const control = paginationOf(await renderLaterPage('2'));

    // Assert
    expect(control.page).toBe(2);
    expect(control.pageCount).toBe(LAST_PAGE);
    // The app owns its routes: page 1 is /blog, not /blog/page/1.
    expect(control.hrefFor?.(1)).toBe('/blog');
    expect(control.hrefFor?.(2)).toBe('/blog/page/2');
  });

  it('says where the reader is, under the same heading as page 1', async () => {
    // Arrange & Act
    const props = await renderLaterPage('2');

    // Assert
    expect(props.title).toBe('Blog');
    expect(props.intro).toBe(`Page 2 of ${LAST_PAGE}`);
  });

  it('names the page in its title and canonical address', async () => {
    // Arrange & Act
    const metadata = await generateMetadata(propsFor('2'));

    // Assert
    expect(metadata.title).toBe('Blog, page 2');
    expect(metadata.alternates?.canonical).toBe('/blog/page/2');
  });

  // 404, not an empty index: a page for anything a reader types is an unbounded
  // set of thin pages, and the sitemap only ever wrote these spellings.
  it('404s past the last page', async () => {
    // Arrange
    const pastTheEnd = String(LAST_PAGE + 1);

    // Act & Assert
    await expect(renderLaterPage(pastTheEnd)).rejects.toThrow();
  });

  it('404s on page 1 and on spellings the sitemap never wrote', async () => {
    // Arrange, then Act & Assert per spelling
    for (const n of ['1', '0', '02', 'two']) {
      await expect(renderLaterPage(n)).rejects.toThrow();
    }
  });

  it('carries no metadata for a page that does not exist', async () => {
    // Arrange
    const pastTheEnd = propsFor(String(LAST_PAGE + 1));

    // Act
    const metadata = await generateMetadata(pastTheEnd);

    // Assert
    expect(metadata).toEqual({});
  });
});

describe('/blog', () => {
  it('is page 1 of the same count, and its control knows it', () => {
    // Arrange & Act
    const control = paginationOf(renderPageOne());

    // Assert
    expect(control.page).toBe(1);
    expect(control.pageCount).toBe(LAST_PAGE);
  });
});
