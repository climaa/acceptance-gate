import { isValidElement, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import DeadCodePage, {
  generateMetadata as parentMetadata,
} from '@/app/dimension/health/dead-code/page';
import DeadKindPage, {
  generateMetadata,
  generateStaticParams,
} from '@/app/dimension/health/dead-code/[kind]/page';
import { DEAD_KINDS, deadPageAt } from '@/lib/dead-code-pages.ts';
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

const PARENT = '/dimension/health/dead-code';

const at = (kind: string) =>
  ({
    params: Promise.resolve({ kind }),
  }) as PageProps<'/dimension/health/dead-code/[kind]'>;

describe('deadPageAt', () => {
  it.each([
    [PARENT, { kind: null }],
    [`${PARENT}/exports`, { kind: 'exports' }],
    [`${PARENT}/everything`, null],
    [`${PARENT}/exports/more`, null],
    [`${PARENT}s`, null],
    ['/dimension/health', null],
  ])('reads %s as %o', (pathname, page) => {
    // Act & Assert
    expect(deadPageAt(pathname)).toEqual(page);
  });
});

describe('the frame on a dead code page', () => {
  const frame = (pathname: string) =>
    frameAt(homeView(sample(), SAMPLE_DAY), NO_FILTER, pathname);

  it('crumbs under Health, lights it and offers no filter', () => {
    // Act
    const { breadcrumb, dimensions, band } = frame(PARENT);

    // Assert
    expect(breadcrumb.slice(2)).toEqual([
      { label: 'Health', href: '/dimension/health' },
      { label: 'Dead code' },
    ]);
    expect(dimensions.filter((d) => d.current).map((d) => d.id)).toEqual(['health']);
    expect(band).toBe('meta');
  });

  it('crumbs through the parent page to a kind, by its short name', () => {
    // Act
    const { breadcrumb } = frame(`${PARENT}/unlisted-dependencies`);

    // Assert
    expect(breadcrumb.slice(3)).toEqual([
      { label: 'Dead code', href: PARENT },
      { label: 'Dependencies' },
    ]);
  });
});

describe('the dead code routes', () => {
  it('prerenders one page per kind', () => {
    // Act & Assert
    expect(generateStaticParams()).toEqual(DEAD_KINDS.map((kind) => ({ kind })));
  });

  it('titles each page with its name, at its own address', async () => {
    // Act
    const pages = await Promise.all([parentMetadata(), generateMetadata(at('cycles'))]);

    // Assert
    expect(pages.map((m) => [m.title, m.alternates?.canonical])).toEqual([
      ['Dead code · Census · acceptance-gate', PARENT],
      ['Circular dependencies · Census · acceptance-gate', `${PARENT}/cycles`],
    ]);
  });

  it('is a miss, under the site title, for a name that is no kind', async () => {
    // Act & Assert
    expect(await generateMetadata(at('all'))).toEqual({
      title: 'Census · acceptance-gate',
    });
    await expect(DeadKindPage(at('all'))).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('renders the screen of its kind', async () => {
    // Act
    const parent = await DeadCodePage();
    const page = (await DeadKindPage(at('files'))) as ReactElement<{ kind: string }>;

    // Assert
    expect(isValidElement(parent)).toBe(true);
    expect(page.props.kind).toBe('files');
  });
});
