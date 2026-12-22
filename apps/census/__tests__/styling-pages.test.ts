import { isValidElement, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import StylingPage, {
  generateMetadata as parentMetadata,
} from '@/app/dimension/health/styling/page';
import StylingKindPage, {
  generateMetadata,
  generateStaticParams,
} from '@/app/dimension/health/styling/[kind]/page';
import { STYLING_PAGES } from '@/lib/styling-pages.ts';
import { NO_FILTER } from '@/lib/filter.ts';
import { frameAt } from '@/lib/frame.ts';
import { homeView } from '@/lib/home.ts';
import { sample, SAMPLE_DAY } from './sample';

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

const PARENT = '/dimension/health/styling';

const at = (kind: string) =>
  ({
    params: Promise.resolve({ kind }),
  }) as PageProps<'/dimension/health/styling/[kind]'>;

describe('the frame on a styling page', () => {
  const frame = (pathname: string) =>
    frameAt(homeView(sample(), SAMPLE_DAY), NO_FILTER, pathname);

  it('crumbs under Health, lights it and offers no filter', () => {
    // Act
    const { breadcrumb, dimensions, band } = frame(PARENT);

    // Assert
    expect(breadcrumb.slice(2)).toEqual([
      { label: 'Health', href: '/dimension/health' },
      { label: 'Styling health' },
    ]);
    expect(dimensions.filter((d) => d.current).map((d) => d.id)).toEqual(['health']);
    expect(band).toBe('meta');
  });

  it('crumbs through the parent page to a kind, by its short name', () => {
    // Act
    const { breadcrumb } = frame(`${PARENT}/duplicate-blocks`);

    // Assert
    expect(breadcrumb.slice(3)).toEqual([
      { label: 'Styling health', href: PARENT },
      { label: 'Duplicates' },
    ]);
  });
});

describe('the styling routes', () => {
  it('prerenders one page per kind', () => {
    // Act & Assert
    expect(generateStaticParams()).toEqual(STYLING_PAGES.kinds.map((kind) => ({ kind })));
  });

  it('titles each page with its name, at its own address', async () => {
    // Act
    const pages = await Promise.all([
      parentMetadata(),
      generateMetadata(at('unused-classes')),
    ]);

    // Assert
    expect(pages.map((m) => [m.title, m.alternates?.canonical])).toEqual([
      ['Styling health · Census · acceptance-gate', PARENT],
      ['Unused classes · Census · acceptance-gate', `${PARENT}/unused-classes`],
    ]);
  });

  it('is a miss, under the site title, for a name that is no kind', async () => {
    // Act & Assert
    expect(await generateMetadata(at('all'))).toEqual({
      title: 'Census · acceptance-gate',
    });
    await expect(StylingKindPage(at('all'))).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('renders the screen of its kind', async () => {
    // Act
    const parent = await StylingPage();
    const page = (await StylingKindPage(at('important'))) as ReactElement<{
      kind: string;
    }>;

    // Assert
    expect(isValidElement(parent)).toBe(true);
    expect(page.props.kind).toBe('important');
  });
});
