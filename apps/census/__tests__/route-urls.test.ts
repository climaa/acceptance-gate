import { describe, expect, it } from 'vitest';

import {
  isAbsent,
  knownUrls,
  routeOf,
  sitemapPaths,
  withOptOut,
} from '@/lib/collect/route-urls.ts';

const sitemap = (...locs: string[]) =>
  `<urlset>${locs.map((loc) => `<url><loc>${loc}</loc></url>`).join('')}</urlset>`;

describe('sitemapPaths', () => {
  it('keeps the path of each address, whatever origin it prints', () => {
    // Arrange
    const xml = sitemap(
      'https://blog.example.com/',
      'http://127.0.0.1:4101/blog/a?page=2',
      ' https://blog.example.com/tags/caf%C3%A9 ',
    );

    // Act
    const paths = sitemapPaths(xml);

    // Assert
    expect(paths).toEqual(['/', '/blog/a', '/tags/caf%C3%A9']);
  });

  it.each([
    ['an empty sitemap', '<urlset></urlset>'],
    ['a page that is no sitemap', '<html><body>Not found</body></html>'],
    ['an address that is none', sitemap('not an address')],
  ])('has none for %s', (_what, xml) => {
    // Arrange & Act
    const paths = sitemapPaths(xml);

    // Assert
    expect(paths).toEqual([]);
  });
});

describe('knownUrls', () => {
  it("joins the sitemap's, the config's and the routes with no parameter", () => {
    // Arrange
    const routes = ['/', '/about', '/blog/[slug]', '/report/[id]'];

    // Act
    const urls = knownUrls(routes, ['/', '/blog/a'], ['/report/sample']);

    // Assert
    expect(urls).toEqual(['/', '/blog/a', '/report/sample', '/about']);
  });

  it('asks once for a URL the sitemap repeats', () => {
    // Arrange & Act
    const urls = knownUrls(['/about'], ['/about', '/blog/a', '/blog/a']);

    // Assert
    expect(urls).toEqual(['/about', '/blog/a']);
  });

  it("keeps the sitemap's trailing slash, which the site does not redirect", () => {
    // Arrange & Act
    const urls = knownUrls(['/about'], ['/about/']);

    // Assert
    expect(urls).toEqual(['/about/']);
  });

  it('tells two queries of one page apart', () => {
    // Arrange & Act
    const urls = knownUrls([], [], ['/search?q=a', '/search?q=b', '/search']);

    // Assert
    expect(urls).toEqual(['/search?q=a', '/search?q=b', '/search']);
  });

  it('knows no URL of a parameterised route nothing lists', () => {
    // Arrange & Act
    const urls = knownUrls(['/blog/[slug]'], []);

    // Assert
    expect(urls).toEqual([]);
  });
});

describe('withOptOut', () => {
  it.each([
    ['/about', '/about?va-disable=1'],
    [
      '/iframe.html?globals=colorScheme:dark',
      '/iframe.html?globals=colorScheme:dark&va-disable=1',
    ],
  ])('appends the opt-out to %s as text', (url, expected) => {
    // Arrange & Act
    const asked = withOptOut(url);

    // Assert
    expect(asked).toBe(expected);
  });
});

const LOCALISED = [
  '/[locale]',
  '/[locale]/skills',
  '/[locale]/[...missing]',
  '/[locale]/work/[slug]',
];

describe('routeOf', () => {
  it('takes the path the server says it matched: `/` is `/[locale]`', () => {
    // Arrange & Act
    const route = routeOf('/', LOCALISED, '/en');

    // Assert
    expect(route).toBe('/[locale]');
  });

  it('takes the route itself when the server names it', () => {
    // Arrange & Act
    const route = routeOf('/report/a', ['/report/[id]', '/[...rest]'], '/report/[id]');

    // Assert
    expect(route).toBe('/report/[id]');
  });

  it('puts a static segment before a catch-all that also fits', () => {
    // Arrange & Act
    const route = routeOf('/en/skills', [...LOCALISED].reverse());

    // Assert
    expect(route).toBe('/[locale]/skills');
  });

  it.each([
    ['/blog/a', ['/blog/[...path]', '/blog/[slug]'], '/blog/[slug]'],
    ['/blog/a/b', ['/blog/[...path]', '/blog/[slug]'], '/blog/[...path]'],
    ['/docs', ['/docs/[[...path]]', '/docs/[...path]'], '/docs/[[...path]]'],
    ['/docs/a', ['/docs/[[...path]]', '/docs/[...path]'], '/docs/[...path]'],
    ['/about/', ['/about'], '/about'],
    ['/search?q=a', ['/search'], '/search'],
    ['/caf%C3%A9', ['/café', '/[slug]'], '/café'],
    ['/blog/a%2Fb', ['/blog/[slug]', '/blog/[a]/[b]'], '/blog/[slug]'],
    ['/blog/100%', ['/blog/[slug]'], '/blog/[slug]'],
    ['/100%', ['/100%'], '/100%'],
  ])('answers %s with the most specific route', (url, routes, expected) => {
    // Arrange & Act
    const route = routeOf(url, routes);

    // Assert
    expect(route).toBe(expected);
  });

  it('answers with none when no route fits, and never guesses', () => {
    // Arrange & Act
    const route = routeOf('/feed/a', ['/', '/blog/[slug]', '/feed']);

    // Assert
    expect(route).toBeUndefined();
  });

  it('reads the URL itself when the server names no path', () => {
    // Arrange & Act
    const route = routeOf('/', LOCALISED);

    // Assert
    expect(route).toBeUndefined();
  });
});

describe('isAbsent', () => {
  const POSTS = { routes: ['/blog/[slug]'], sitemap: ['/blog/b', '/blog/c'] };
  const post = { url: '/blog/a', route: '/blog/[slug]' };

  it("is true for a route that side's code does not have", () => {
    // Arrange & Act
    const absent = isAbsent({ url: '/new', route: '/new' }, POSTS);

    // Assert
    expect(absent).toBe(true);
  });

  it('is true for a 404 its sitemap no longer lists beside its siblings', () => {
    // Arrange & Act
    const absent = isAbsent({ ...post, status: 404 }, POSTS);

    // Assert
    expect(absent).toBe(true);
  });

  it('is true for a URL only the other side lists, which is not asked for', () => {
    // Arrange & Act
    const absent = isAbsent(post, POSTS);

    // Assert
    expect(absent).toBe(true);
  });

  it.each([
    [
      'a 404 with no sibling listed',
      { ...post, status: 404 },
      { ...POSTS, sitemap: ['/'] },
    ],
    [
      'a 404 its sitemap still lists',
      { ...post, status: 404 },
      { ...POSTS, sitemap: ['/blog/a/', '/blog/b'] },
    ],
    ['another failure', { ...post, status: 500 }, POSTS],
    [
      'a side whose code is not known',
      { url: '/new', route: '/new', status: 404 },
      { sitemap: POSTS.sitemap },
    ],
  ])('is false for %s: it stays unmeasured', (_what, url, side) => {
    // Arrange & Act
    const absent = isAbsent(url, side);

    // Assert
    expect(absent).toBe(false);
  });
});
