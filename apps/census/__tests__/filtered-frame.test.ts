import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CensusFrame } from '@/components/CensusFrame';
import { FilteredFrame } from '@/components/Filtered';
import { NO_FILTER } from '@/lib/filter.ts';
import { homeView } from '@/lib/home.ts';
import { sample, SAMPLE_DAY } from './sample';

/**
 * The frame the root layout draws, at the reader's address: the filter it
 * presses is read from the path, and an address that is no filter page presses
 * none. `renderToStaticMarkup` mounts no App Router, so `next/navigation`
 * answers with the address each case sets.
 */
const address = vi.hoisted(() => ({ pathname: '/' }));

vi.mock('next/navigation', () => ({
  usePathname: () => address.pathname,
}));

// Spied, still drawn: off a filter page the frame ignores whatever filter it is
// handed (lib/frame.ts), so the markup alone cannot say which one that was.
vi.mock('@/components/CensusFrame', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/CensusFrame')>();
  return { CensusFrame: vi.fn(actual.CensusFrame) };
});

const measured = homeView(sample(), SAMPLE_DAY);
const PAGE = createElement('main', { id: 'page' });

/** The label of every selected segment in the band, in DOM order. */
const pressed = (html: string) =>
  [
    ...html.matchAll(
      /<a[^>]*ds-segmented__segment[^>]*aria-current="page"[^>]*>(.*?)<\/a>/g,
    ),
  ].map(([, label]) => label);

// Called rather than handed to `createElement`, as census-frame.test.ts does:
// it keeps no state of its own, and its props type requires `children`.
const frameAt = (pathname: string) => {
  address.pathname = pathname;
  return renderToStaticMarkup(
    FilteredFrame({
      view: measured,
      release: {
        version: '1.0.0',
        href: 'https://blog.carloslima.dev/changelog?utm_source=census#v1.0.0',
        notes: 'release notes',
      },
      children: PAGE,
    }),
  );
};

describe('the frame at the reader’s address', () => {
  beforeEach(() => {
    // Arrange (shared) · every case sets its own address
    address.pathname = '/';
  });

  it('presses nothing on the home', () => {
    // Arrange · Act
    const html = frameAt('/');

    // Assert
    expect(pressed(html)).toEqual(['All 57', 'All', 'All']);
  });

  it('presses the dimension a dimension’s page names', () => {
    // Arrange · Act
    const html = frameAt('/dimension/code');

    // Assert
    expect(pressed(html)).toEqual(['Code 9', 'Code', 'All']);
  });

  it('presses both the dimension and the category the address names', () => {
    // Arrange · Act
    const html = frameAt('/dimension/visual/category/apps');

    // Assert
    expect(pressed(html)).toEqual(['Visual 45', 'Visual', 'apps']);
  });

  it.each(['/dimension/nothing', '/category/nothing', '/some-workspace'])(
    'hands the frame no filter at %s, which is no filter page',
    (pathname) => {
      // Arrange
      vi.mocked(CensusFrame).mockClear();

      // Act
      frameAt(pathname);

      // Assert
      expect(vi.mocked(CensusFrame).mock.calls[0]?.[0].filter).toEqual(NO_FILTER);
    },
  );

  it('draws the page it was handed inside the frame', () => {
    // Arrange · Act
    const html = frameAt('/category/apps');

    // Assert
    expect(html).toContain('<main id="page"></main>');
    expect(html.indexOf('class="census-shell"')).toBeLessThan(
      html.indexOf('<main id="page">'),
    );
  });
});
