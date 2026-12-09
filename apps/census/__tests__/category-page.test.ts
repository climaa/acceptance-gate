import { isValidElement, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import CategoryPage, {
  generateMetadata,
  generateStaticParams,
} from '@/app/category/[category]/page';
import DimensionCategoryPage, {
  generateMetadata as generateBothMetadata,
  generateStaticParams as generateBothParams,
} from '@/app/dimension/[dimension]/category/[category]/page';
import type { HomeView } from '@/lib/home.ts';
import { CATEGORIES } from '@/lib/measurement.ts';

/**
 * `/category/[category]` and `/dimension/[dimension]/category/[category]`, the
 * route files themselves: which addresses each prerenders, how each is titled,
 * that a name which is no category is a miss, and that the page is built from
 * the category's own view.
 */
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

const at = (category: string) =>
  ({ params: Promise.resolve({ category }) }) as PageProps<'/category/[category]'>;

const atBoth = (dimension: string, category: string) =>
  ({
    params: Promise.resolve({ dimension, category }),
  }) as PageProps<'/dimension/[dimension]/category/[category]'>;

type Screen = ReactElement<{ view: HomeView; category: string; dimension?: string }>;

/**
 * How many stories the page's view counts, which a category's view narrows to its
 * own workspaces: the scripts have none, the apps have many. Not the gap count,
 * which a measurement with no gaps leaves at zero for every category alike.
 */
const storiesOf = (page: Screen) =>
  page.props.view.state === 'measured' ? page.props.view.overview.stories.total : null;

describe('/category/[category]', () => {
  it('prerenders one page per category and no other', () => {
    expect(generateStaticParams()).toEqual(CATEGORIES.map((category) => ({ category })));
  });

  it('titles a category’s page with its name, at its own address', async () => {
    // Act
    const metadata = await generateMetadata(at('apps'));

    // Assert
    expect(metadata.title).toBe('apps · Census · acceptance-gate');
    expect(metadata.alternates?.canonical).toBe('/category/apps');
  });

  it('falls back to the site title for a name that is no category', async () => {
    expect(await generateMetadata(at('tools'))).toEqual({
      title: 'Census · acceptance-gate',
    });
  });

  it('is a miss for a name that is no category', async () => {
    await expect(CategoryPage(at('tools'))).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('renders the home from the category’s own view', async () => {
    // Act
    const page = (await CategoryPage(at('scripts'))) as Screen;
    const whole = (await CategoryPage(at('apps'))) as Screen;

    // Assert
    expect(isValidElement(page)).toBe(true);
    expect(page.props.category).toBe('scripts');
    expect(storiesOf(page)).toBe(0);
    expect(storiesOf(whole)).toBeGreaterThan(0);
  });
});

describe('/dimension/[dimension]/category/[category]', () => {
  it('prerenders every dimension of every category', () => {
    // Act
    const params = generateBothParams();

    // Assert
    expect(params).toHaveLength(12);
    expect(params).toContainEqual({ dimension: 'health', category: 'scripts' });
  });

  it('titles the page with both, at its own address', async () => {
    // Act
    const metadata = await generateBothMetadata(atBoth('code', 'apps'));

    // Assert
    expect(metadata.title).toBe('Code · apps · Census · acceptance-gate');
    expect(metadata.alternates?.canonical).toBe('/dimension/code/category/apps');
  });

  it.each([
    ['layers', 'apps'],
    ['code', 'tools'],
  ])('is a miss at /dimension/%s/category/%s', async (dimension, category) => {
    await expect(DimensionCategoryPage(atBoth(dimension, category))).rejects.toThrow(
      'NEXT_NOT_FOUND',
    );
    expect(await generateBothMetadata(atBoth(dimension, category))).toEqual({
      title: 'Census · acceptance-gate',
    });
  });

  it('renders the dimension’s screen over the category', async () => {
    // Act
    const page = (await DimensionCategoryPage(atBoth('visual', 'packages'))) as Screen;

    // Assert
    expect(page.props).toMatchObject({ dimension: 'visual', category: 'packages' });
  });
});
