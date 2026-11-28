import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { generateMetadata as workspaceMetadata } from '@/app/[workspace]/page';
import { generateMetadata as homeMetadata } from '@/app/page';
import { pageMetadata, SITE_SHARE_IMAGE } from '@/lib/share.ts';
import { SITE_OPEN_GRAPH, SITE_URL, siteTitle } from '@/lib/site.ts';

/**
 * What a pasted link to census previews as: the tags a crawler reads off
 * `<head>`, as the metadata the pages hand Next. Whether those tags land inside
 * `<head>` for each crawler is the deployed site's to show, and is checked
 * there. `apps/manual/__tests__/share.test.ts` holds the same contract.
 */

// Duplicated from lib/og.tsx on purpose: an expectation that imports the value
// under test cannot catch that value being wrong.
const CARD = { width: 1200, height: 630, type: 'image/png' };

const PAGE = { path: '/somewhere', title: 'Somewhere', description: 'A page.' };

describe('pageMetadata', () => {
  // A page with no og:url previewed as the bare host.
  it('names the page as both its canonical and its og:url', () => {
    const metadata = pageMetadata(PAGE);

    expect(metadata.alternates?.canonical).toBe(PAGE.path);
    expect(metadata.openGraph?.url).toBe(PAGE.path);
  });

  // Next merges metadata shallowly: an `openGraph` without these loses them.
  it('keeps the site-wide Open Graph fields', () => {
    const metadata = pageMetadata(PAGE);

    expect(metadata.openGraph).toMatchObject(SITE_OPEN_GRAPH);
  });

  it('heads the preview with the title the tab shows', () => {
    const metadata = pageMetadata(PAGE);

    expect(metadata.openGraph?.title).toBe(metadata.title);
  });

  it('shares the site card, at its canvas size, with alt text', () => {
    const metadata = pageMetadata(PAGE);

    expect(metadata.openGraph?.images).toEqual([{ ...SITE_SHARE_IMAGE, ...CARD }]);
    expect(SITE_SHARE_IMAGE.alt).not.toBe('');
  });

  // Previews cache by URL, so the address has to move with the words.
  it('names the card at a versioned address', () => {
    expect(SITE_SHARE_IMAGE.url).toMatch(/^\/og\/site\.png\?v=[0-9a-f]+$/);
  });

  it('says the same thing to X as to everyone else', () => {
    const metadata = pageMetadata(PAGE);

    expect(metadata.twitter).toEqual({
      card: 'summary_large_image',
      title: metadata.openGraph?.title,
      description: PAGE.description,
      images: metadata.openGraph?.images,
    });
  });
});

describe('the site origin', () => {
  // A metadataBase on a host that does not answer breaks every absolute URL.
  it('is the custom domain, over https', () => {
    expect(SITE_URL.href).toBe('https://census.carloslima.dev/');
  });
});

describe('siteTitle', () => {
  it('names the site, then the repository census measures', () => {
    expect(siteTitle('portafolio')).toBe('Census · portafolio');
  });
});

describe('the published pages', () => {
  it('preview the home at /, under the committed repository’s name', async () => {
    const metadata = await homeMetadata();

    expect(metadata.openGraph?.url).toBe('/');
    expect(metadata.title).toBe('Census · acceptance-gate');
  });

  it('preview a workspace at its own address, under its own name', async () => {
    const metadata = await workspaceMetadata({
      params: Promise.resolve({ workspace: 'census' }),
    } as PageProps<'/[workspace]'>);

    expect(metadata.openGraph?.url).toBe('/census');
    expect(metadata.alternates?.canonical).toBe('/census');
    expect(metadata.title).toBe('@gate/census · Census · acceptance-gate');
  });

  // The error path: an address that names no workspace still gets a title,
  // and the layout's preview rather than one claiming an address that 404s.
  it('fall back to the site title for an unknown workspace', async () => {
    const metadata = await workspaceMetadata({
      params: Promise.resolve({ workspace: 'no-such-workspace' }),
    } as PageProps<'/[workspace]'>);

    expect(metadata).toEqual({ title: 'Census · acceptance-gate' });
  });
});

/**
 * Two consoles side by side, one per repository: the tab is where they tell
 * apart, so it names the measurement's repository, never a constant.
 */
describe('a measurement from CENSUS_DATA_DIR', () => {
  let data: string | undefined;
  afterEach(() => {
    vi.unstubAllEnvs();
    if (data) rmSync(data, { recursive: true, force: true });
    data = undefined;
  });

  const measuring = (repo: string) => {
    data = mkdtempSync(path.join(tmpdir(), 'census-data-'));
    const fixture = (name: string) =>
      readFileSync(path.resolve(import.meta.dirname, '..', 'fixtures', name), 'utf8');
    writeFileSync(
      path.join(data, 'measurement.json'),
      JSON.stringify({ ...JSON.parse(fixture('measurement.json')), repo }),
    );
    writeFileSync(path.join(data, 'history.json'), fixture('history.json'));
    vi.stubEnv('CENSUS_DATA_DIR', data);
  };

  it('titles the home with that repository’s short name', async () => {
    measuring('climaa/portafolio');

    const metadata = await homeMetadata();

    expect(metadata.title).toBe('Census · portafolio');
  });

  it('titles a workspace with it too', async () => {
    measuring('climaa/portafolio');

    const metadata = await workspaceMetadata({
      params: Promise.resolve({ workspace: 'ui' }),
    } as PageProps<'/[workspace]'>);

    expect(metadata.title).toBe('@gate/ui · Census · portafolio');
  });
});
