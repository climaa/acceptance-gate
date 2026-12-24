import type { APIRequestContext, Page } from '@playwright/test';

/** Who asks, when a scenario does not name a crawler. Facebook's fetcher is the
 *  one Upwork, WhatsApp and LinkedIn's own fallbacks behave most like: it runs
 *  no JavaScript, so what it reads is the server's HTML and nothing else. */
const DEFAULT_CRAWLER = 'facebookexternalhit/1.1';

/** What a preview cannot go without. Every other tag a card can carry is a
 *  refinement; a page missing one of these previews as the bare host. */
export const PREVIEW_TAGS = [
  'og:title',
  'og:description',
  'og:url',
  'og:image',
  'twitter:card',
] as const;

/** One page as a crawler reads it: the raw response, never a rendered DOM. */
export interface Preview {
  /** The server it was asked of; '' is the suite's `baseURL`. */
  host: string;
  path: string;
  status: number;
  /** Every `og:*` and `twitter:*` tag, by name, with where it sits. */
  tags: Map<string, { content: string; inHead: boolean }>;
  canonical: string | null;
  /** What the page asks of a crawler, `noindex` for one. */
  robots: string | null;
}

/**
 * How a scenario names a page, resolved against its sitemap rather than typed, so
 * the scenarios do not go stale when the next page is published. `host` is the app
 * that serves it, when that is not the one `baseURL` names.
 */
export interface PreviewPage {
  host?: string;
  find: (paths: string[]) => string | undefined;
}

export interface PreviewSite {
  /** Every app whose sitemap is read; `['']` is the one `baseURL` names. */
  hosts?: readonly string[];
  /** The names a scenario may give a page. */
  pages?: Readonly<Record<string, PreviewPage>>;
}

function attribute(tag: string, name: string): string | null {
  return tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? null;
}

/** The tags, read off the raw markup. A regex rather than a DOM parser on
 *  purpose: the claim is about bytes on the wire, before any browser touched
 *  them, and `</head>`'s offset is what separates a tag in the head from one
 *  streamed into the body. */
export function parsePreview(
  html: string,
  from: Pick<Preview, 'host' | 'path' | 'status'>,
): Preview {
  const headEnd = html.indexOf('</head>');
  const tags: Preview['tags'] = new Map();
  let robots: Preview['robots'] = null;

  for (const match of html.matchAll(/<meta\s[^>]*>/g)) {
    const name = attribute(match[0], 'property') ?? attribute(match[0], 'name');
    const content = attribute(match[0], 'content');
    if (!name || content === null) continue;
    if (name === 'robots') robots ??= content;
    if (/^(og|twitter):/.test(name) && !tags.has(name))
      tags.set(name, { content, inHead: match.index < headEnd });
  }

  const link = html.match(/<link\s[^>]*rel="canonical"[^>]*>/)?.[0];

  return { ...from, tags, canonical: link ? attribute(link, 'href') : null, robots };
}

export const content = (preview: Preview, name: string): string | undefined =>
  preview.tags.get(name)?.content;

export const duplicates = (values: (string | undefined)[]): (string | undefined)[] =>
  values.filter((value, index) => values.indexOf(value) !== index);

/** The width and height a PNG declares in its IHDR chunk. */
export function pngSize(bytes: Buffer) {
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

/**
 * A site as a link-preview fetcher sees it: plain HTTP requests, no browser,
 * redirects not followed.
 *
 * The addresses the pages publish are absolute and name the production origin.
 * Every request is still made against the build under test — the origin is
 * checked, then swapped for that server's — or the suite would be grading the
 * site already deployed rather than the change in front of it.
 *
 * It keeps what it last read, because one step reads and the next ones judge.
 */
export class LinkPreviews {
  private readonly request: APIRequestContext;
  private readonly hosts: readonly string[];
  private readonly pages: Readonly<Record<string, PreviewPage>>;
  private previews: Preview[] = [];

  constructor(
    page: Pick<Page, 'request'>,
    { hosts = [''], pages = {} }: PreviewSite = {},
  ) {
    this.request = page.request;
    this.hosts = hosts;
    this.pages = pages;
  }

  /** One app's sitemap as it writes it: the origin it publishes under, and the
   *  path of every page in it. */
  async sitemap(host: string): Promise<{ origin: string; paths: string[] }> {
    const xml = await (await this.request.get(`${host}/sitemap.xml`)).text();
    const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
      ([, loc = '']) => new URL(loc),
    );
    const [first] = urls;
    if (!first) throw new Error(`${host}/sitemap.xml lists no page`);

    return { origin: first.origin, paths: urls.map((url) => url.pathname) };
  }

  /** Reads the one page a scenario names. */
  async readPage(name: string): Promise<void> {
    const page = this.pages[name];
    if (!page) throw new Error(`No page is known as "${name}"`);

    const host = page.host ?? this.hosts[0] ?? '';
    const path = page.find((await this.sitemap(host)).paths);
    if (!path) throw new Error(`The sitemap lists no page that is ${name}`);
    this.previews = [await this.fetch(host, path, DEFAULT_CRAWLER)];
  }

  /** Reads every page of every sitemap, as `crawler`. */
  async readAll(crawler = DEFAULT_CRAWLER): Promise<void> {
    const read = await Promise.all(
      this.hosts.map(async (host) => {
        const { paths } = await this.sitemap(host);
        return Promise.all(paths.map((path) => this.fetch(host, path, crawler)));
      }),
    );
    this.previews = read.flat();
  }

  /** What the last read got. Throws when nothing was read: a check over no page
   *  passes while saying nothing. */
  pagesRead(): Preview[] {
    if (this.previews.length === 0) {
      throw new Error(
        'No page was read — a "When … reads" or "requests" step must run first.',
      );
    }
    return this.previews;
  }

  onlyPage(): Preview {
    return this.pagesRead()[0] as Preview;
  }

  /** An absolute image address, fetched from `host` rather than from the server it
   *  names. */
  async image(address: string, host: string) {
    const url = new URL(address);
    const response = await this.request.get(`${host}${url.pathname}${url.search}`, {
      headers: { 'user-agent': DEFAULT_CRAWLER },
      maxRedirects: 0,
    });

    return {
      status: response.status(),
      contentType: response.headers()['content-type'],
      bytes: await response.body(),
    };
  }

  private async fetch(host: string, path: string, crawler: string): Promise<Preview> {
    const response = await this.request.get(`${host}${path}`, {
      headers: { 'user-agent': crawler },
      maxRedirects: 0,
    });

    return parsePreview(await response.text(), { host, path, status: response.status() });
  }
}
