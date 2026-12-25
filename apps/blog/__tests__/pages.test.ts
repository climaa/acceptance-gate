import NextLink from 'next/link';
import { MDXRemote } from 'next-mdx-remote/rsc';
import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
// Imported explicitly rather than relying on `globals: true` — same reason as
// content.test.ts: tsconfig's `**/*.ts` include means tsc typechecks this file.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { BlogIndexTemplateProps, PostTemplateProps } from '@gate/ui-extend';
import AboutPage from '../app/about/page';
import BlogIndexPage from '../app/blog/page';
import PostPage, {
  generateMetadata as postMetadata,
  generateStaticParams,
} from '../app/blog/[slug]/page';
import HomePage, { metadata as homeMetadata } from '../app/(home)/page';
import { drawn } from './drawn';
import { mdxComponents, mdxRemoteOptions } from '../lib/mdx';
import { getAllPosts, getPostBySlug, tagPath } from '../lib/posts';
import { HOME_THESIS, SITE_ALTERNATES, SITE_OPEN_GRAPH } from '../lib/site';

/**
 * What the three post-bearing routes render now that the design system draws
 * them: heading order, where each link points, and the nested-anchor bug the
 * hand-rolled cards carried.
 *
 * `/blog` and `/` are synchronous and render here in full; the post page is an
 * async Server Component holding `MDXRemote`, so it is read as the props it
 * hands `PostTemplate` — the same way tags.test.ts reads its own page.
 */

const PUBLISHED = getAllPosts();

/** The slice the home page lists — the newest four, which is also page 1 of `/blog`. */
const ON_HOME = PUBLISHED.slice(0, 4);

/**
 * The article the post-page cases render. Optional only because
 * `noUncheckedIndexedAccess` says so — the fixture guard below fails first if
 * content stops carrying a published post.
 */
const [ARTICLE] = PUBLISHED;
const ARTICLE_SLUG = ARTICLE?.slug ?? '';

/** A tag whose display text and slug differ, which is where a wrong href shows. */
const MULTI_WORD_TAG = 'visual regression';

/**
 * Every tag a chip on the first page carries, each once. The home page and page
 * 1 of the index show the newest four, so the chips change with every post that
 * publishes; checking each against its own route holds whatever the four are.
 * The multi-word case — the one an encoded href would get wrong — is pinned on
 * the post page below with `MULTI_WORD_TAG`, which does not depend on order.
 */
const TAGS_ON_HOME = [...new Set(ON_HOME.flatMap((post) => post.tags))];

/** Each chip lands on the route /tags/[tag] prerenders, never on an encoding of
 *  its display text — a second URL for one page. */
const expectPrerenderedTagHrefs = (html: string) => {
  const hrefs = hrefsIn(html);

  for (const tag of TAGS_ON_HOME) {
    expect(hrefs).toContain(tagPath(tag));
    if (tagPath(tag) !== `/tags/${encodeURIComponent(tag)}`) {
      expect(hrefs).not.toContain(`/tags/${encodeURIComponent(tag)}`);
    }
  }
};

const headingLevels = (html: string) =>
  [...html.matchAll(/<h([1-6])\b/g)].map(([, level]) => Number(level));

/** An anchor opened before the previous one closed — invalid, and unreachable. */
const hasNestedAnchor = (html: string) =>
  /<a\b[^>]*>(?:(?!<\/a>)[\s\S])*?<a\b/.test(html);

const hrefsIn = (html: string) =>
  [...html.matchAll(/href="([^"]*)"/g)].map(([, href]) => href);

const renderPage = (Page: () => ReactNode) => renderToStaticMarkup(createElement(Page));

/**
 * `searchParams` beside `params` because `PageProps<'/blog/[slug]'>` is the whole
 * contract Next hands a page, not the half this one reads. The page itself never
 * touches it: under `cacheComponents` reading it would open a dynamic hole in a
 * route built to prerender.
 */
const postPage = async (slug: string): Promise<PostTemplateProps> =>
  drawn(
    await PostPage({
      params: Promise.resolve({ slug }),
      searchParams: Promise.resolve({}),
    }),
  );

const blogIndex = (): BlogIndexTemplateProps => drawn(BlogIndexPage());

describe('content/posts', () => {
  // A suite whose fixtures no longer exist would pass while protecting nothing —
  // the same guard content.test.ts carries.
  it('finds the published posts it was written against', () => {
    // Arrange & Act & Assert
    expect(PUBLISHED.length).toBeGreaterThan(0);
    expect(PUBLISHED.flatMap((post) => post.tags)).toContain(MULTI_WORD_TAG);
    expect(TAGS_ON_HOME.length).toBeGreaterThan(0);
  });
});

describe('the about page', () => {
  /**
   * Written literally, as app-shell.test.ts writes the portfolio's: a test that
   * calls `tagOutbound` agrees with whatever it produces. The path comes before
   * the query, which is what `PORTFOLIO_LINK + '/skills'` would get wrong.
   */
  const SKILLS_HREF = 'https://carloslima.dev/skills?utm_source=blog';

  it("links the skills record, tagged like the site's other links", () => {
    // Arrange & Act
    const hrefs = hrefsIn(renderPage(AboutPage));

    // Assert
    expect(hrefs).toContain(SKILLS_HREF);
  });

  // The record lives on carloslima.dev; a second list here could disagree with
  // it, so the page keeps one line and the anchor reads as the address it opens.
  it('names the record in one line under Contact, after the portfolio', () => {
    // Arrange & Act
    const html = renderPage(AboutPage);
    const contact = html.slice(html.indexOf('<h2>Contact</h2>'));
    const text = contact.replace(/<[^>]*>/g, '').replaceAll('&#x27;', "'");

    // Assert
    expect(text).toContain(
      "Skills → carloslima.dev/skills — every skill, with the years I've used it.",
    );
    expect(text.indexOf('Portfolio →')).toBeLessThan(text.indexOf('Skills →'));
  });
});

describe('the home page', () => {
  // The cards sit under an existing <h2>, so they are h3 — the level the blog
  // index does not use. Wave 3 asserts heading order; this is where it is set.
  it('nests the post cards one level below the section heading', () => {
    // Arrange & Act
    const html = renderPage(HomePage);

    // Assert
    expect(headingLevels(html)).toEqual([1, 2, ...ON_HOME.map(() => 3)]);
  });

  it('links each card at the post it lists', () => {
    // Arrange & Act
    const html = renderPage(HomePage);

    // Assert
    expect(hrefsIn(html)).toEqual(
      expect.arrayContaining(ON_HOME.map((post) => `/blog/${post.slug}`)),
    );
  });

  // The repository's thesis, in the words the portfolio's project page and the
  // README use (W27). It is a sentence, not a heading: the heading order above
  // holds with it in place.
  it('says the thesis in the hero, after the lead and before the posts', () => {
    // Arrange
    const thesis = 'The agent writes. The gate checks. I decide what it checks.';

    // Act
    const html = renderPage(HomePage);

    // Assert
    expect(HOME_THESIS).toBe(thesis);
    expect(html).toContain(`<p class="hero__thesis">${thesis}</p>`);
    expect(html.indexOf('class="hero__lead"')).toBeLessThan(html.indexOf(thesis));
    expect(html.indexOf(thesis)).toBeLessThan(html.indexOf('Latest posts'));
  });

  // The bug PostCard exists to remove: wrapping the card body in one <a> puts
  // the tag links inside it, and a nested anchor is unreachable.
  it('nests no anchor inside another', () => {
    // Arrange & Act
    const html = renderPage(HomePage);

    // Assert
    expect(hasNestedAnchor(html)).toBe(false);
  });

  // The chips must land on the pages /tags/[tag] prerenders. TagList's own
  // default would encode the display text, which is a second URL for one page.
  it('points every tag chip at the prerendered tag route', () => {
    // Arrange & Act & Assert
    expectPrerenderedTagHrefs(renderPage(HomePage));
  });

  // Without its own metadata the home page inherited the layout's, which names
  // no page: it shipped with neither an og:url nor a canonical.
  it('names / as both its canonical and its og:url', () => {
    // Arrange & Act
    const { alternates, openGraph } = homeMetadata;

    // Assert
    expect(alternates?.canonical).toBe('/');
    expect(openGraph?.url).toBe('/');
  });

  // Next merges metadata shallowly: setting `openGraph` or `alternates` here
  // replaces the layout's objects whole, so the shared fields must be carried
  // over or og:site_name, og:locale and the RSS <link> vanish from `/`.
  it('keeps the site-wide Open Graph fields and the RSS alternate', () => {
    // Arrange & Act
    const { alternates, openGraph } = homeMetadata;

    // Assert
    expect(openGraph).toMatchObject(SITE_OPEN_GRAPH);
    expect(alternates).toMatchObject(SITE_ALTERNATES);
  });
});

describe('the blog index', () => {
  // Page 1 of the index, not the whole index: the rest is behind the control
  // under the list, which blog-paging.test.tsx reads page by page.
  it('lists the first page of posts, newest first, with the control under them', () => {
    // Arrange & Act
    const props = blogIndex();

    // Assert
    expect(props.posts.map((post) => post.href)).toEqual(
      ON_HOME.map((post) => `/blog/${post.slug}`),
    );
    expect(props.pagination).toBeTruthy();
  });

  it('renders the page title as the only h1, with each card an h2 below it', () => {
    // Arrange & Act
    const html = renderPage(BlogIndexPage);

    // Assert
    expect(headingLevels(html)).toEqual([1, ...ON_HOME.map(() => 2)]);
  });

  it('names the app’s router link once per card', () => {
    // Arrange & Act
    const props = blogIndex();

    // Assert
    expect(props.posts.every((post) => post.as === NextLink)).toBe(true);
  });

  it('points every tag chip at the prerendered tag route', () => {
    // The same four as the home page: page 1 is the newest four.
    // Arrange & Act & Assert
    expectPrerenderedTagHrefs(renderPage(BlogIndexPage));
  });

  it('nests no anchor inside another', () => {
    // Arrange & Act
    const html = renderPage(BlogIndexPage);

    // Assert
    expect(hasNestedAnchor(html)).toBe(false);
  });

  // Unreachable from content that has posts, and the slot the template exists to
  // have filled: an index that lists nothing must still say why.
  it('carries wording for the empty case', () => {
    // Arrange & Act
    const props = blogIndex();

    // Assert
    expect(props.empty).toBeTruthy();
  });
});

describe('the post page', () => {
  it('hands the article’s own frontmatter to the template', async () => {
    // Arrange & Act
    const props = await postPage(ARTICLE_SLUG);

    // Assert
    expect(props.title).toBe(ARTICLE?.title);
    expect(props.date).toBe(ARTICLE?.date);
    expect(props.readingMinutes).toBe(ARTICLE?.readingMinutes);
    expect(props.tags).toEqual(ARTICLE?.tags);
  });

  it('points every tag chip at the prerendered tag route', async () => {
    // Arrange & Act
    const props = await postPage(ARTICLE_SLUG);

    // Assert
    expect(props.tagHref?.(MULTI_WORD_TAG)).toBe(tagPath(MULTI_WORD_TAG));
  });

  it('names the app’s router link once for the whole article', async () => {
    // Arrange & Act
    const props = await postPage(ARTICLE_SLUG);

    // Assert
    expect(props.as).toBe(NextLink);
  });

  // The body stays the app's: the template takes rendered children, so MDXRemote
  // and the rehype pipeline never reach packages/ui.
  it('renders the body itself rather than handing over a source string', async () => {
    // Arrange & Act
    const props = await postPage(ARTICLE_SLUG);

    // Assert
    expect(isValidElement(props.children)).toBe(true);
  });

  // The body component is called, never rendered: MDXRemote is an async Server
  // Component, which renderToStaticMarkup cannot draw. What it returns is the
  // element Next would render, so its props are the contract.
  it('hands MDXRemote the post’s source with the app’s options and components', async () => {
    // Arrange
    const { children } = await postPage(ARTICLE_SLUG);
    if (!isValidElement<{ source: string }>(children)) throw new Error('no body element');
    const PostBody = children.type as (props: {
      source: string;
    }) => Promise<ReactElement>;

    // Act
    const body = await PostBody(children.props);

    // Assert
    expect(body.type).toBe(MDXRemote);
    expect(body.props).toEqual({
      source: getPostBySlug(ARTICLE_SLUG)?.content,
      options: mdxRemoteOptions,
      components: mdxComponents,
    });
  });

  it('404s on a slug no post carries', async () => {
    // Arrange & Act & Assert
    await expect(postPage('no-such-post')).rejects.toThrow();
  });

  // The metadata is asked for before the page itself 404s, so it has to answer
  // an unknown slug without throwing: an empty object leaves the layout's.
  it('hands Next no metadata of its own for a slug no post carries', async () => {
    // Arrange
    const params = Promise.resolve({ slug: 'no-such-post' });

    // Act
    const metadata = await postMetadata({ params, searchParams: Promise.resolve({}) });

    // Assert
    expect(metadata).toEqual({});
  });

  // One prerendered route per published post, and none for a draft: the e2e
  // fixture is a draft that only development serves.
  it('prerenders exactly the published posts, no draft among them', () => {
    // Arrange
    const published = PUBLISHED.map((post) => post.slug);

    // Act
    const slugs = generateStaticParams().map((params) => params.slug);

    // Assert
    expect(slugs).toEqual(published);
    expect(slugs).not.toContain('e2e-draft-fixture');
  });
});
