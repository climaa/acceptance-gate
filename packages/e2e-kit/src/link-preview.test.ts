import type { Page } from '@playwright/test';
import { describe, expect, it } from 'vitest';

import {
  content,
  duplicates,
  LinkPreviews,
  parsePreview,
  pngSize,
  type PreviewSite,
} from './link-preview';

const FROM = { host: '', path: '/a', status: 200 };

const sitemap = (...paths: string[]) =>
  paths.map((path) => `<loc>https://example.dev${path}</loc>`).join('');

/** A server that answers from `bodies`, and records who asked it for what. */
function site(bodies: Record<string, string>, options?: PreviewSite) {
  const asked: { url: string; agent?: string; maxRedirects?: number }[] = [];
  const request = {
    get: async (
      url: string,
      init: { headers?: Record<string, string>; maxRedirects?: number } = {},
    ) => {
      asked.push({
        url,
        agent: init.headers?.['user-agent'],
        maxRedirects: init.maxRedirects,
      });
      return {
        status: () => (url in bodies ? 200 : 404),
        headers: () => ({ 'content-type': 'text/html' }),
        text: async () => bodies[url] ?? '',
        body: async () => Buffer.from(bodies[url] ?? ''),
      };
    },
  };
  const page = { request } as unknown as Page;

  return { previews: new LinkPreviews(page, options), asked };
}

describe('parsePreview', () => {
  it('tells a tag in the head from one streamed into the body', () => {
    // Arrange
    const html =
      '<head><meta property="og:title" content="A"></head>' +
      '<body><meta name="twitter:card" content="summary"></body>';

    // Act
    const { tags } = parsePreview(html, FROM);

    // Assert
    expect(tags.get('og:title')).toEqual({ content: 'A', inHead: true });
    expect(tags.get('twitter:card')).toEqual({ content: 'summary', inHead: false });
  });

  it('keeps the first of a repeated tag and leaves out every other meta', () => {
    // Arrange
    const html =
      '<head><meta name="description" content="x"><meta property="og:title">' +
      '<meta property="og:title" content="A"><meta property="og:title" content="B"></head>';

    // Act
    const preview = parsePreview(html, FROM);

    // Assert
    expect([...preview.tags.keys()]).toEqual(['og:title']);
    expect(content(preview, 'og:title')).toBe('A');
  });

  it.each([
    ['<link rel="canonical" href="https://example.dev/a">', 'https://example.dev/a'],
    ['', null],
  ])('reads the canonical address of %j', (html, expected) => {
    // Arrange & Act
    const { canonical } = parsePreview(html, FROM);

    // Assert
    expect(canonical).toBe(expected);
  });

  it.each([
    ['<meta name="robots" content="noindex, nofollow">', 'noindex, nofollow'],
    ['', null],
  ])('reads what %j asks of a crawler', (html, expected) => {
    // Arrange & Act
    const { robots } = parsePreview(html, FROM);

    // Assert
    expect(robots).toBe(expected);
  });
});

describe('duplicates', () => {
  it('names each repeat, two missing values included', () => {
    // Arrange
    const values = ['a', 'b', 'a', undefined, undefined];

    // Act
    const repeated = duplicates(values);

    // Assert
    expect(repeated).toEqual(['a', undefined]);
  });
});

describe('pngSize', () => {
  it('reads the size the IHDR chunk declares', () => {
    // Arrange
    const bytes = Buffer.alloc(24);
    bytes.writeUInt32BE(1200, 16);
    bytes.writeUInt32BE(630, 20);

    // Act
    const size = pngSize(bytes);

    // Assert
    expect(size).toEqual({ width: 1200, height: 630 });
  });
});

describe('LinkPreviews', () => {
  it('reads the page a scenario names, as a crawler that follows no redirect', async () => {
    // Arrange
    const { previews, asked } = site(
      { '/sitemap.xml': sitemap('/', '/about'), '/about': '<head></head>' },
      { pages: { 'the about page': { find: (paths) => paths[1] } } },
    );

    // Act
    await previews.readPage('the about page');

    // Assert
    expect(previews.onlyPage()).toMatchObject({ host: '', path: '/about', status: 200 });
    expect(asked.at(-1)).toEqual({
      url: '/about',
      agent: 'facebookexternalhit/1.1',
      maxRedirects: 0,
    });
  });

  it.each([
    ['nobody named', 'No page is known as "nobody named"'],
    ['a missing page', 'The sitemap lists no page that is a missing page'],
  ])('refuses %s', async (name, message) => {
    // Arrange
    const { previews } = site(
      { '/sitemap.xml': sitemap('/') },
      { pages: { 'a missing page': { find: () => undefined } } },
    );

    // Act
    const read = previews.readPage(name);

    // Assert
    await expect(read).rejects.toThrow(message);
  });

  it('reads every app it is given, each from its own server', async () => {
    // Arrange
    const { previews, asked } = site(
      {
        '/sitemap.xml': sitemap('/a'),
        'http://localhost:3101/sitemap.xml': sitemap('/a', '/b'),
      },
      { hosts: ['', 'http://localhost:3101'] },
    );

    // Act
    await previews.readAll('Twitterbot/1.0');

    // Assert
    expect(previews.pagesRead().map(({ host, path }) => host + path)).toEqual([
      '/a',
      'http://localhost:3101/a',
      'http://localhost:3101/b',
    ]);
    expect(asked.filter(({ agent }) => agent === 'Twitterbot/1.0')).toHaveLength(3);
  });

  it('reads a named page from the app that serves it', async () => {
    // Arrange
    const host = 'http://localhost:3101';
    const { previews } = site(
      { [`${host}/sitemap.xml`]: sitemap('/t'), [`${host}/t`]: '' },
      { pages: { 'the tables': { host, find: (paths) => paths[0] } } },
    );

    // Act
    await previews.readPage('the tables');

    // Assert
    expect(previews.onlyPage()).toMatchObject({ host, path: '/t', status: 200 });
  });

  it('refuses a sitemap that lists no page', async () => {
    // Arrange
    const { previews } = site({ '/sitemap.xml': '<urlset/>' });

    // Act
    const read = previews.readAll();

    // Assert
    await expect(read).rejects.toThrow('/sitemap.xml lists no page');
  });

  it('refuses to judge when nothing was read', () => {
    // Arrange
    const { previews } = site({});

    // Act
    const judge = () => previews.pagesRead();

    // Assert
    expect(judge).toThrow('No page was read');
  });

  it('asks the server under test for an image, not the one its address names', async () => {
    // Arrange
    const { previews, asked } = site({ 'http://localhost:3101/og?v=1': 'png' });

    // Act
    const image = await previews.image(
      'https://example.dev/og?v=1',
      'http://localhost:3101',
    );

    // Assert
    expect(asked.map(({ url }) => url)).toEqual(['http://localhost:3101/og?v=1']);
    expect(image).toMatchObject({ status: 200, contentType: 'text/html' });
    expect(image.bytes.toString()).toBe('png');
  });
});
