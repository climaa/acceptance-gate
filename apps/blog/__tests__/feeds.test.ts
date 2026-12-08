// Imported explicitly rather than relying on `globals: true` — same reason as
// content.test.ts: tsconfig's `**/*.ts` include means tsc typechecks this file.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { splitFrontmatter } from '../lib/frontmatter';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getAllPosts, getAllTags } from '../lib/posts';
import { SITE_URL } from '../lib/site';

// content/posts ships posts with `draft: true` alongside published ones —
// isPublished() must filter them out before they reach either feed.
//
// Read from disk rather than hardcoded: a literal list has to be edited every
// time a post is published, so the first symptom of forgetting is this suite
// failing on a content change that is entirely correct. Reading the frontmatter
// directly is still independent of the code under test — `getAllPosts()` is the
// function that hides drafts, so an expectation built from it could never catch
// it failing to. Same reasoning as content.test.ts reading the directory itself.
const POSTS_DIR = path.resolve(__dirname, '..', 'content', 'posts');

const DRAFT_SLUGS = fs
  .readdirSync(POSTS_DIR)
  .filter((file) => /\.mdx?$/.test(file))
  .filter(
    (file) =>
      splitFrontmatter(fs.readFileSync(path.join(POSTS_DIR, file), 'utf8')).data.draft ===
      true,
  )
  .map((file) => file.replace(/\.mdx?$/, ''));

// Duplicated from app/sitemap.ts on purpose: an expectation that imports the
// value under test cannot catch that value being wrong.
const STATIC_ROUTES = ['/', '/blog', '/changelog', '/about'];

// Duplicated from lib/paging.ts for the same reason. Page 1 is `/blog`, already
// among the static routes, so the sitemap owes one entry per page after it.
const POSTS_PER_PAGE = 4;
const laterPagesOf = (count: number) =>
  Array.from(
    { length: Math.max(1, Math.ceil(count / POSTS_PER_PAGE)) - 1 },
    (_, i) => i + 2,
  );

// Duplicated from app/rss.xml/route.ts for the reason above: importing the
// escaper under test would make every expectation below agree with it by
// construction, including when it is wrong. A title carrying an apostrophe
// reaches the feed as `&apos;`, so an assertion written against the raw
// frontmatter string fails on correct output.
function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// Built with `new URL` rather than lib/site's absoluteUrl() for the same reason.
function postUrl(slug: string): string {
  return new URL(`/blog/${slug}`, SITE_URL).toString();
}

function tagUrl(slug: string): string {
  return new URL(`/tags/${slug}`, SITE_URL).toString();
}

// The imports are dynamic because a test may mock `../lib/posts` first, and the
// modules under test read it at import time.
async function requestFeed(): Promise<Response> {
  const { GET } = await import('../app/rss.xml/route');
  return GET();
}

async function renderFeed(): Promise<string> {
  const response = await requestFeed();
  return response.text();
}

async function renderSitemap() {
  const { default: sitemap } = await import('../app/sitemap');
  return sitemap();
}

function mockEmptyPostList(): void {
  vi.doMock('../lib/posts', () => ({ getAllPosts: () => [], getAllTags: () => [] }));
}

afterEach(() => {
  vi.resetModules();
  vi.doUnmock('../lib/posts');
});

describe('app/rss.xml', () => {
  it('lists every published post', async () => {
    // Arrange
    const posts = getAllPosts();

    // Act
    const xml = await renderFeed();

    // Assert
    expect(posts.length).toBeGreaterThan(0);
    posts.forEach((post) => {
      expect(xml).toContain(`<title>${escapeXml(post.title)}</title>`);
    });
  });

  it('omits drafts', async () => {
    // Arrange
    const publishedSlugs = getAllPosts().map((post) => post.slug);

    // Act
    const xml = await renderFeed();

    // Assert
    // With no drafts on disk the loop below asserts nothing and passes forever —
    // the failure mode this suite exists to prevent.
    expect(DRAFT_SLUGS.length).toBeGreaterThan(0);
    DRAFT_SLUGS.forEach((slug) => {
      expect(publishedSlugs).not.toContain(slug);
      expect(xml).not.toContain(`/blog/${slug}`);
    });
  });

  it('builds absolute item URLs from the site origin', async () => {
    // Arrange
    const posts = getAllPosts();

    // Act
    const xml = await renderFeed();

    // Assert
    posts.forEach((post) => {
      expect(xml).toContain(`<link>${postUrl(post.slug)}</link>`);
      expect(xml).toContain(`<guid>${postUrl(post.slug)}</guid>`);
    });
  });

  it('derives pubDate from frontmatter date, not the current time', async () => {
    // Arrange
    const posts = getAllPosts();

    // Act
    const xml = await renderFeed();

    // Assert
    posts.forEach((post) => {
      const expected = new Date(`${post.date}T00:00:00Z`).toUTCString();
      expect(xml).toContain(`<pubDate>${expected}</pubDate>`);
    });
  });

  it('is a valid RSS document even with zero posts', async () => {
    // Arrange
    mockEmptyPostList();

    // Act
    const xml = await renderFeed();

    // Assert
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<rss version="2.0">');
    expect(xml).toContain('</rss>');
    expect(xml).not.toContain('<item>');
  });

  // A title is author prose, so every character XML reserves will eventually
  // appear in one — `doesn't` is the first, and `&` in a title is the one that
  // would produce a feed no reader can parse. Mocked rather than read from disk
  // so the guard survives the day no published post happens to carry them.
  it('escapes XML metacharacters in a title and description', async () => {
    // Arrange
    vi.doMock('../lib/posts', () => ({
      getAllPosts: () => [
        {
          slug: 'metacharacters',
          title: `Tom & Jerry's <b>"quoted"</b> title`,
          description: `A & B's <i>"description"</i>`,
          date: '2026-09-08',
          tags: [],
          readingMinutes: 1,
        },
      ],
      getAllTags: () => [],
    }));

    // Act
    const xml = await renderFeed();

    // Assert
    expect(xml).toContain(
      '<title>Tom &amp; Jerry&apos;s &lt;b&gt;&quot;quoted&quot;&lt;/b&gt; title</title>',
    );
    expect(xml).toContain(
      '<description>A &amp; B&apos;s &lt;i&gt;&quot;description&quot;&lt;/i&gt;</description>',
    );
    expect(xml).not.toContain('<b>');
  });

  it('serves application/rss+xml', async () => {
    // Act
    const response = await requestFeed();

    // Assert
    expect(response.headers.get('Content-Type')).toContain('application/rss+xml');
  });
});

describe('app/sitemap', () => {
  it('includes one entry per post and per tag, plus the static routes', async () => {
    // Arrange
    const posts = getAllPosts();
    const tags = getAllTags();

    // Act
    const entries = await renderSitemap();

    // Assert
    const urls = entries.map((entry) => entry.url);
    const laterPages = laterPagesOf(posts.length);
    expect(urls).toHaveLength(
      posts.length + tags.length + STATIC_ROUTES.length + laterPages.length,
    );
    STATIC_ROUTES.forEach((pathname) => {
      expect(urls).toContain(new URL(pathname, SITE_URL).toString());
    });
    laterPages.forEach((page) => {
      expect(urls).toContain(new URL(`/blog/page/${page}`, SITE_URL).toString());
    });
    // Page 1 is /blog, never a second address of its own.
    expect(urls).not.toContain(new URL('/blog/page/1', SITE_URL).toString());
    posts.forEach((post) => {
      expect(urls).toContain(postUrl(post.slug));
    });
    tags.forEach((tag) => {
      expect(urls).toContain(tagUrl(tag.slug));
    });
  });

  // Every tag URL the sitemap advertises is prerendered by the tag route, which
  // is only true while both read the same deduplicated set.
  it('advertises the slug form of a tag, never the display text', async () => {
    // Act
    const entries = await renderSitemap();

    // Assert
    const tagUrls = entries
      .map((entry) => entry.url)
      .filter((url) => url.includes('/tags/'));
    expect(tagUrls.length).toBeGreaterThan(0);
    tagUrls.forEach((url) => {
      expect(url).toMatch(/\/tags\/[a-z0-9-]+$/);
    });
  });

  it('is a valid, non-empty document even with zero posts', async () => {
    // Arrange
    mockEmptyPostList();

    // Act
    const entries = await renderSitemap();

    // Assert
    expect(entries).toHaveLength(STATIC_ROUTES.length);
  });
});

describe('app/robots', () => {
  async function renderRobots() {
    const { default: robots } = await import('../app/robots');
    return robots();
  }

  it('advertises the sitemap as an absolute URL at the site origin', async () => {
    // Act
    const { sitemap } = await renderRobots();

    // Assert
    expect(sitemap).toBe(new URL('/sitemap.xml', SITE_URL).toString());
  });

  it('allows everything, so a future disallow cannot land silently', async () => {
    // Act
    const { rules } = await renderRobots();

    // Assert
    expect(rules).toEqual({ userAgent: '*', allow: '/' });
  });
});
