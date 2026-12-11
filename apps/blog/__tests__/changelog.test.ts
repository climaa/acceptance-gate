import { MDXRemote } from 'next-mdx-remote/rsc';
import {
  createElement,
  isValidElement,
  type ComponentProps,
  type ReactElement,
} from 'react';
import fs from 'node:fs';
import path from 'node:path';
// Imported explicitly rather than relying on `globals: true` — same reason as
// content.test.ts: tsconfig's `**/*.ts` include means tsc typechecks this file.
import { renderToStaticMarkup } from 'react-dom/server';
import * as runtime from 'react/jsx-runtime';
import { compile, run } from '@mdx-js/mdx';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChangelogScreen, type ChangelogRelease } from '../components/ChangelogScreen';
import { changelogMdxOptions, mdxComponents } from '../lib/mdx';
import { getReleases, narrativeTitle, releaseDate, type Release } from '../lib/releases';
import {
  CHANGELOG_INTRO_HOW,
  CHANGELOG_INTRO_WHAT,
  CHANGELOG_RELEASE_LINK_PREFIX,
  CHANGELOG_UNAVAILABLE_NOTE,
  SITE_URL,
} from '../lib/site';

/**
 * The changelog's build-time half: what the page is given, and what a release
 * body turns into. Both are asserted here rather than in an e2e scenario,
 * because both are decided long before a browser is involved — per
 * CODING_STANDARDS, the lowest layer that can catch the failure.
 *
 * Nothing here reaches the network. The fixture path is the same one CI builds
 * with, so the shapes these tests assert on are the shapes the deployed
 * pipeline was exercised against.
 */

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('narrativeTitle', () => {
  // The reason this function exists: GitHub's `name` already opens with the tag,
  // so rendering the tag beside an unsplit name prints the version twice.
  it('drops the tag and the em-dash a release name opens with', () => {
    // Arrange & Act
    const title = narrativeTitle('v1.3.0 — the console gets a manual', 'v1.3.0');

    // Assert
    expect(title).toBe('the console gets a manual');
  });

  it('leaves a name that does not open with its tag whole', () => {
    // Arrange & Act & Assert
    expect(narrativeTitle('A release with its own ideas', 'v1.3.0')).toBe(
      'A release with its own ideas',
    );
  });

  // A name that opens with the tag but separates with something else is not
  // guessed at — dropping words from a title is worse than repeating a version.
  it('leaves a name whole when the separator is not an em-dash', () => {
    // Arrange & Act & Assert
    expect(narrativeTitle('v1.3.0: the console gets a manual', 'v1.3.0')).toBe(
      'v1.3.0: the console gets a manual',
    );
  });

  it('reports no narrative when the release has no name', () => {
    // Arrange & Act & Assert
    expect(narrativeTitle(null, 'v1.3.0')).toBeNull();
  });

  /**
   * The case the whole function exists to prevent, reached from the other side.
   * GitHub defaults a release's name to its tag, so a release published without
   * a written title arrives as `name === tag` — and returning that would have
   * the page print the version as both its badge and its heading.
   */
  it('reports no narrative when the name is only the tag', () => {
    // Arrange & Act & Assert
    expect(narrativeTitle('v1.3.0', 'v1.3.0')).toBeNull();
  });

  it('reports no narrative when the name is a tag and an empty dash', () => {
    // Arrange & Act & Assert
    expect(narrativeTitle('v1.3.0 — ', 'v1.3.0')).toBeNull();
  });
});

describe('getReleases, built from the fixture', () => {
  function useFixture() {
    vi.stubEnv('BLOG_RELEASES_FIXTURE', '1');
  }

  it('publishes neither drafts nor prereleases', async () => {
    // Arrange
    useFixture();

    // Act
    const releases = await getReleases();

    // Assert
    expect(releases?.map((release) => release.tag)).toEqual([
      'v0.3.0',
      'v0.2.0',
      'v0.1.0',
      'v0.0.9',
    ]);
  });

  // The shape GitHub produces when nobody writes a title. It has to reach the
  // page as a null title, which is what tells the page to render the tag as the
  // heading rather than printing the version twice.
  it('gives a release named only by its tag no title', async () => {
    // Arrange
    useFixture();

    // Act
    const untitled = (await getReleases())?.find((release) => release.tag === 'v0.0.9');

    // Assert
    expect(untitled).toBeDefined();
    expect(untitled?.title).toBeNull();
  });

  it('orders releases newest first', async () => {
    // Arrange
    useFixture();

    // Act
    const dates = (await getReleases())?.map((release) => release.date);

    // Assert
    expect(dates).toEqual(['2026-03-14', '2026-02-08', '2026-01-05', '2025-12-20']);
  });

  /**
   * Ordering has to survive the date being trimmed for display. Two releases on
   * one day are ordinary here — a fix follows its feature within the hour — and
   * sorting the trimmed date would leave them in whatever order the API sent,
   * which is not a guarantee the API makes.
   */
  it('orders two releases published on the same day by time', async () => {
    // Arrange
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [
          {
            tag_name: 'v2.0.0',
            name: 'v2.0.0 — the morning one',
            html_url: 'https://example.test/2',
            published_at: '2026-05-01T08:00:00Z',
            body: '',
            draft: false,
            prerelease: false,
          },
          {
            tag_name: 'v2.1.0',
            name: 'v2.1.0 — the afternoon one',
            html_url: 'https://example.test/21',
            published_at: '2026-05-01T16:00:00Z',
            body: '',
            draft: false,
            prerelease: false,
          },
        ],
      }),
    );

    // Act
    const tags = (await getReleases())?.map((release) => release.tag);

    // Assert
    expect(tags).toEqual(['v2.1.0', 'v2.0.0']);
  });

  it('reduces a release to what the page renders', async () => {
    // Arrange
    useFixture();

    // Act
    const [latest] = (await getReleases()) ?? [];

    // Assert
    expect(latest).toMatchObject({
      tag: 'v0.3.0',
      title: 'the third fixture release, with a compare link',
      date: '2026-03-14',
      url: expect.stringContaining('/releases/tag/v0.3.0'),
    });
  });

  // The fixture switch has to win before any request is considered — a build
  // that reads the fixture *and* calls GitHub is still a build that hit the
  // live API, which is the thing the fixture exists to prevent.
  it('makes no request at all', async () => {
    // Arrange
    useFixture();
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    // Act
    await getReleases();

    // Assert
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

/**
 * Fail-open, and the three ways it is reached.
 *
 * `null` rather than an empty array throughout: an empty array is a legitimate
 * answer meaning "no releases yet", and a page that cannot tell the two apart
 * would render "nothing shipped" over a fetch that failed.
 */
describe('getReleases, when the build cannot establish the releases', () => {
  it('returns null when the request does not succeed', async () => {
    // Arrange
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503 }));

    // Act & Assert
    expect(await getReleases()).toBeNull();
  });

  it('returns null when the request throws', async () => {
    // Arrange
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('getaddrinfo ENOTFOUND')));

    // Act & Assert
    expect(await getReleases()).toBeNull();
  });

  // The case a status check cannot catch: a 200 carrying something that is not
  // a list of releases. Without the schema this renders an empty page, which
  // reads as "nothing shipped" rather than as a fault.
  it('returns null when a 200 does not describe releases', async () => {
    // Arrange
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ message: 'API rate limit exceeded' }),
      }),
    );

    // Act & Assert
    expect(await getReleases()).toBeNull();
  });

  it('returns null when a release is missing a field the page renders', async () => {
    // Arrange
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [{ tag_name: 'v1.0.0', draft: false, prerelease: false }],
      }),
    );

    // Act & Assert
    expect(await getReleases()).toBeNull();
  });
});

/**
 * The token is the documented answer to a rate limit, which means it gets
 * reached for under pressure — the worst moment to discover it was never
 * exercised. Both branches, because the unauthenticated one is the default and
 * a stray `authorization: Bearer undefined` would be a 401, not a fallback.
 */
describe('the optional token', () => {
  function stubOk() {
    const fetchSpy = vi.fn().mockResolvedValue({ ok: true, json: async () => [] });
    vi.stubGlobal('fetch', fetchSpy);
    return fetchSpy;
  }

  // Asserted rather than indexed into: if the fetch never happened, the failure
  // should name that, not throw a TypeError from reading a header off undefined.
  const headersOf = (spy: ReturnType<typeof vi.fn>) => {
    expect(spy).toHaveBeenCalledOnce();
    const [, init] = spy.mock.calls[0] as [string, RequestInit];

    return init.headers as Record<string, string>;
  };

  it('authenticates when one is in the environment', async () => {
    // Arrange
    vi.stubEnv('GITHUB_TOKEN', 'ghp_example');
    const fetchSpy = stubOk();

    // Act
    await getReleases();

    // Assert
    expect(headersOf(fetchSpy).authorization).toBe('Bearer ghp_example');
  });

  it('sends no authorization header when there is none', async () => {
    // Arrange
    vi.stubEnv('GITHUB_TOKEN', '');
    const fetchSpy = stubOk();

    // Act
    await getReleases();

    // Assert
    expect(headersOf(fetchSpy)).not.toHaveProperty('authorization');
  });
});

/**
 * A release body is prose this repository did not write, compiled by the same
 * machinery that compiles its posts. Asserted on rendered markup rather than on
 * the plugin list, for content.test.ts's reason: a config that reads right and
 * renders the wrong thing is exactly what this catches.
 */
describe('the release body pipeline', () => {
  async function renderBody(source: string): Promise<string> {
    const compiled = await compile(source, {
      outputFormat: 'function-body',
      ...changelogMdxOptions.mdxOptions,
    });
    const { default: Content } = await run(compiled, runtime);

    return renderToStaticMarkup(createElement(Content, { components: mdxComponents }));
  }

  it('autolinks a bare #NNN to the repository', async () => {
    // Arrange & Act
    const html = await renderBody('Fixed in #427.');

    // Assert
    expect(html).toContain(
      '<a href="https://github.com/climaa/acceptance-gate/issues/427">#427</a>',
    );
  });

  // Both halves matter: no link inside a link, and the author's own destination
  // is left alone rather than rewritten to the issues path.
  it('leaves an already-linked reference alone', async () => {
    // Arrange & Act
    const html = await renderBody(
      'See [#242](https://github.com/climaa/acceptance-gate/pull/242).',
    );

    // Assert
    expect(html).toContain(
      '<a href="https://github.com/climaa/acceptance-gate/pull/242">#242</a>',
    );
    expect(html).not.toContain('/issues/242');
  });

  it('leaves a reference inside a code span literal', async () => {
    // Arrange & Act
    const html = await renderBody('A commit saying `Closes #12` auto-closed it.');

    // Assert
    expect(html).toContain('<code>Closes #12</code>');
    expect(html).not.toContain('/issues/12');
  });

  it('does not treat a number after a word character as a reference', async () => {
    // Arrange & Act
    const html = await renderBody('The ref is abc#12 and not a link.');

    // Assert
    expect(html).not.toContain('/issues/');
  });

  // This repository writes about colours, so a six-digit run after a hash is
  // more likely a hex value than an issue number a hundred thousand away.
  it('does not link a hex colour', async () => {
    // Arrange & Act
    const html = await renderBody('The token resolves to #123456 today.');

    // Assert
    expect(html).not.toContain('/issues/');
  });

  // GFM autolink literals already cover this; the test pins that they are on,
  // because two of the four real bodies end with a bare compare URL.
  it('links a bare compare URL', async () => {
    // Arrange & Act
    const html = await renderBody(
      'Full changelog: https://github.com/climaa/acceptance-gate/compare/v1.2.0...v1.3.0',
    );

    // Assert
    expect(html).toContain(
      '<a href="https://github.com/climaa/acceptance-gate/compare/v1.2.0...v1.3.0">',
    );
  });

  it('renders a GFM table', async () => {
    // Arrange & Act
    const html = await renderBody('| A | B |\n| - | - |\n| 1 | 2 |\n');

    // Assert
    expect(html).toContain('<table>');
  });

  // The body's own `##` sits under the entry's `h2`, so it has to become `h3`
  // or the outline contradicts the layout.
  it('pushes the body headings one level down', async () => {
    // Arrange & Act
    const html = await renderBody('## What changed\n\nSomething did.\n');

    // Assert
    expect(html).toContain('<h3>What changed</h3>');
  });

  /**
   * The reason the pipeline is compiled as markdown rather than MDX. Release
   * bodies are written on github.com, where a brace is a brace — under MDX it
   * opens an expression, and the build fails on prose nobody in this repository
   * can lint.
   */
  it('renders a brace in a body as a literal brace', async () => {
    // Arrange & Act
    const html = await renderBody('A literal {brace} in prose.');

    // Assert
    expect(html).toContain('{brace}');
  });

  /**
   * An angle bracket is the half markdown format does NOT rescue, and the
   * behaviour is worth pinning because it is lossy rather than loud.
   *
   * `<Tag>` parses as inline HTML, and with no `rehype-raw` in this pipeline a
   * raw node is dropped instead of rendered — the sentence survives, the tag
   * does not. Adding `rehype-raw` would fix the fidelity and hand a body
   * written outside this repository the ability to inject markup into the
   * blog, which is a worse trade. The prose that matters puts type signatures
   * in code spans, where nothing is dropped — the case below.
   */
  it('drops an unknown inline tag without failing the build', async () => {
    // Arrange & Act
    const html = await renderBody('A sentence with a <Tag> in it.');

    // Assert
    expect(html).toContain('A sentence with a');
    expect(html).toContain('in it.');
    expect(html).not.toContain('<Tag>');
  });

  it('keeps MDX-hostile characters inside a code span', async () => {
    // Arrange & Act
    const html = await renderBody('Use `Array<{ id: string }>` here.');

    // Assert
    expect(html).toContain('<code>Array&lt;{ id: string }&gt;</code>');
  });
});

/**
 * The page's own fail-open branch.
 *
 * `getReleases` returning `null` is asserted above; that this is what a reader
 * then sees is a different claim, and it is the one the whole fail-open policy
 * is for. Rendered rather than reasoned about: the null branch is entirely
 * synchronous, so the page can be awaited once and rendered like any element.
 */
describe('the changelog page, when the releases are unavailable', () => {
  async function renderPage(releases: Awaited<ReturnType<typeof getReleases>>) {
    vi.doMock('../lib/releases', async (importOriginal) => ({
      ...(await importOriginal<typeof import('../lib/releases')>()),
      getReleases: async () => releases,
    }));
    const { default: ChangelogPage } = await import('../app/changelog/page');

    return renderToStaticMarkup(await ChangelogPage());
  }

  afterEach(() => {
    vi.doUnmock('../lib/releases');
    vi.resetModules();
  });

  it('says so in the written copy rather than rendering an empty page', async () => {
    // Arrange & Act
    const html = await renderPage(null);

    // Assert
    expect(html).toContain(CHANGELOG_UNAVAILABLE_NOTE);
  });

  it('offers the way on that the copy promises', async () => {
    // Arrange & Act
    const html = await renderPage(null);

    // Assert
    expect(html).toContain('href="https://github.com/climaa/acceptance-gate/releases"');
  });

  // The route still renders: a failed fetch is not a broken address, and the
  // page keeps its heading so the nav does not lead somewhere blank.
  it('still renders as the changelog', async () => {
    // Arrange & Act
    const html = await renderPage(null);

    // Assert
    expect(html).toContain('Changelog');
  });

  // The distinction the schema exists to preserve, asserted from the outside:
  // no releases yet is not the same event as a fetch that failed.
  it('does not show the note when there are simply no releases', async () => {
    // Arrange & Act
    const html = await renderPage([]);

    // Assert
    expect(html).not.toContain(CHANGELOG_UNAVAILABLE_NOTE);
  });
});

/**
 * The intro is for the reader who arrived cold, and that reader arrives on
 * every branch of the page — so it is asserted on the fail-open branch as well
 * as the ordinary one, and asserted to sit between the title and whatever the
 * column holds rather than merely to be present somewhere on the page.
 *
 * The ordinary branch is rendered with no releases, for the reason the
 * fail-open tests above give: a release body is a cache boundary that
 * suspends, and the synchronous renderer cannot wait for it. Where the intro
 * lands relative to a release is decided by the same JSX either way.
 */
describe('the changelog page, before the first release', () => {
  async function renderPage(releases: Awaited<ReturnType<typeof getReleases>>) {
    vi.doMock('../lib/releases', async (importOriginal) => ({
      ...(await importOriginal<typeof import('../lib/releases')>()),
      getReleases: async () => releases,
    }));
    const { default: ChangelogPage } = await import('../app/changelog/page');

    return renderToStaticMarkup(await ChangelogPage());
  }

  afterEach(() => {
    vi.doUnmock('../lib/releases');
    vi.resetModules();
  });

  it('says what the repository is, after the title and inside the column', async () => {
    // Arrange & Act
    const html = await renderPage([]);

    const intro = html.indexOf(CHANGELOG_INTRO_WHAT);
    expect(intro).toBeGreaterThan(html.indexOf('Changelog'));
    expect(intro).toBeGreaterThan(html.indexOf('changelog-layout__main'));
  });

  it('says how to read the entries', async () => {
    // Arrange & Act
    const html = await renderPage([]);

    // Assert
    expect(html).toContain(CHANGELOG_INTRO_HOW);
  });

  // The fail-open note sends the reader to GitHub for "the release notes";
  // without the intro they would not know whose.
  it('keeps the intro when the releases are unavailable', async () => {
    // Arrange & Act
    const html = await renderPage(null);

    // Assert
    expect(html.indexOf(CHANGELOG_INTRO_WHAT)).toBeGreaterThan(-1);
    expect(html.indexOf(CHANGELOG_INTRO_WHAT)).toBeLessThan(
      html.indexOf(CHANGELOG_UNAVAILABLE_NOTE),
    );
  });
});

/**
 * The page's ordinary branch: what it hands the screen once there are releases.
 *
 * Read as props rather than rendered, for the reason the two blocks above give
 * and pages.test.ts gives for the post page: each body is an async cache
 * boundary holding `MDXRemote`, which the synchronous renderer cannot draw. The
 * body component is called instead, and what it returns is the element Next
 * would render, so its props are the contract.
 */
describe('the changelog page, with releases', () => {
  const RELEASES: Release[] = [
    {
      tag: 'v9.9.9',
      title: 'the newer release',
      date: '2026-03-14',
      url: 'https://github.com/climaa/acceptance-gate/releases/tag/v9.9.9',
      body: '## What changed\n\nFixed in #427.',
    },
    {
      tag: 'v9.9.8',
      title: null,
      date: '2026-02-08',
      url: 'https://github.com/climaa/acceptance-gate/releases/tag/v9.9.8',
      body: 'A body of its own.',
    },
  ];

  async function screenReleases(releases: Release[]): Promise<ChangelogRelease[]> {
    vi.doMock('../lib/releases', async (importOriginal) => ({
      ...(await importOriginal<typeof import('../lib/releases')>()),
      getReleases: async () => releases,
    }));
    const { default: ChangelogPage } = await import('../app/changelog/page');
    const screen = await ChangelogPage();
    const props = screen.props as ComponentProps<typeof ChangelogScreen>;
    if (props.releases === null)
      throw new Error('the page handed the screen no releases');

    return [...props.releases];
  }

  /** Calls the release's body component the way Next would, without rendering it. */
  async function compiledBody(release: ChangelogRelease): Promise<ReactElement> {
    if (!isValidElement<{ source: string }>(release.body)) {
      throw new Error('no body element');
    }
    const ReleaseBody = release.body.type as (props: {
      source: string;
    }) => Promise<ReactElement>;

    return ReleaseBody(release.body.props);
  }

  afterEach(() => {
    vi.doUnmock('../lib/releases');
    vi.resetModules();
  });

  it('keeps every release, in the order getReleases gave them', async () => {
    // Arrange & Act
    const releases = await screenReleases(RELEASES);

    // Assert
    expect(releases.map(({ tag }) => tag)).toEqual(['v9.9.9', 'v9.9.8']);
  });

  it('passes the tag, title, date and link through untouched', async () => {
    // Arrange & Act
    const [newer, older] = await screenReleases(RELEASES);

    // Assert
    expect(newer).toMatchObject({
      tag: 'v9.9.9',
      title: 'the newer release',
      date: '2026-03-14',
      url: RELEASES[0]?.url,
    });
    expect(older?.title).toBeNull();
  });

  // The page formats the date with releaseDate, so the screen never reaches for
  // a second formatter and the changelog reads its dates the way posts do.
  it('formats each date with the site’s one date formatter', async () => {
    // Arrange & Act
    const releases = await screenReleases(RELEASES);

    // Assert
    expect(releases.map(({ displayDate }) => displayDate)).toEqual(
      RELEASES.map((release) => releaseDate(release)),
    );
  });

  it('hands MDXRemote the release body with the changelog’s options and components', async () => {
    // Arrange
    const [newer] = await screenReleases(RELEASES);
    if (newer === undefined) throw new Error('no release reached the screen');
    // The instance the page imported: the blocks above reset the module
    // registry, so the file's top-level `lib/mdx` is no longer the page's, and
    // its components compare by reference.
    const mdx = await import('../lib/mdx');

    // Act
    const body = await compiledBody(newer);

    // Assert
    expect(body.type).toBe(MDXRemote);
    expect(body.props).toEqual({
      source: RELEASES[0]?.body,
      options: mdx.changelogMdxOptions,
      components: mdx.mdxComponents,
    });
  });

  // One cache boundary per release, not one per page: each body compiles its
  // own source, so a long body never becomes part of another's cache entry.
  it('compiles each release from its own source', async () => {
    // Arrange
    const releases = await screenReleases(RELEASES);

    // Act
    const bodies = await Promise.all(releases.map(compiledBody));

    // Assert
    expect(bodies.map((body) => (body.props as { source: string }).source)).toEqual(
      RELEASES.map(({ body }) => body),
    );
  });
});

/**
 * The scheduled check greps the deployed page for sentences that live in
 * TypeScript, from a workflow written in YAML. Nothing but this test keeps the
 * two in step, and the failure it prevents is the worst kind: reword the copy
 * and the alarm goes on passing while the page says something else entirely.
 *
 * The origin is here for the same reason and a sharper one. The custom domain
 * left the `.vercel.app` alias resolving, so a workflow still pointed at it
 * would keep polling a site nobody reads and keep reporting green. `lib/site.ts`
 * says changing `SITE_URL` is three edits; these assertions are what make the
 * other two impossible to forget.
 */
describe('the workflows that watch the deployed page', () => {
  const workflow = (name: string) =>
    fs.readFileSync(
      path.join(process.cwd(), '..', '..', '.github', 'workflows', name),
      'utf8',
    );

  /** A `KEY: value` or `KEY: 'value'` pair from a workflow's env block. */
  const envValue = (yaml: string, key: string) => {
    const [, quoted, bare] = new RegExp(`${key}: (?:'([^']+)'|(\\S+))`).exec(yaml) ?? [];
    return quoted ?? bare;
  };

  it.each(['changelog-check.yml', 'changelog-deploy.yml'])(
    '%s polls the origin lib/site.ts names',
    (name) => {
      // Arrange & Act & Assert
      expect(envValue(workflow(name), 'ORIGIN')).toBe(SITE_URL.origin);
    },
  );

  it('changelog-check.yml greps for a substring of the unavailable note', () => {
    // Arrange & Act
    const needle = envValue(workflow('changelog-check.yml'), 'UNAVAILABLE');

    // Assert
    expect(needle).toBeDefined();
    expect(CHANGELOG_UNAVAILABLE_NOTE).toContain(needle);
  });

  // The other half of that check: it also asserts the page shows releases, so a
  // page rendering neither them nor the note is not mistaken for a healthy one.
  it('changelog-check.yml greps for the text every release link opens with', () => {
    // Arrange & Act
    const needle = envValue(workflow('changelog-check.yml'), 'RELEASES_PRESENT');

    // Assert
    expect(needle).toBeDefined();
    expect(CHANGELOG_RELEASE_LINK_PREFIX).toContain(needle);
  });

  // Regression: v1.10.0's poll grepped for the bare tag and passed 0.6 s after
  // asking for the rebuild. The footer shows the version on every page, so the
  // tag was there before the release was. Only the entry's own id proves it.
  it('changelog-deploy.yml waits for the release entry, not for the bare tag', () => {
    // Arrange
    const tag = 'v9.9.9';

    // Act
    const needle = envValue(workflow('changelog-deploy.yml'), 'ENTRY')?.replace(
      '${{ env.TAG }}',
      tag,
    );
    const footerOnly = renderToStaticMarkup(
      createElement('a', { href: '/changelog' }, tag),
    );
    const page = renderToStaticMarkup(
      createElement(ChangelogScreen, {
        releases: [
          {
            tag,
            title: 'a release',
            date: '2026-01-01',
            displayDate: 'January 1, 2026',
            url: 'https://github.com/climaa/acceptance-gate/releases/tag/v9.9.9',
            body: 'The body.',
          },
        ],
      }),
    );

    // Assert
    expect(needle).toBeDefined();
    expect(page).toContain(needle);
    expect(footerOnly).not.toContain(needle);
    expect(workflow('changelog-deploy.yml')).toContain('grep -qF "$ENTRY"');
  });
});
