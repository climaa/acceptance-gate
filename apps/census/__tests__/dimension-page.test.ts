import { isValidElement, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import DimensionPage, {
  generateMetadata,
  generateStaticParams,
} from '@/app/dimension/[dimension]/page';
import { DIMENSIONS } from '@/lib/measurement.ts';

/**
 * `/dimension/[dimension]`, the route file itself: which addresses it
 * prerenders, how each is titled, and that a name which is no dimension is a
 * miss before anything is read for it.
 */
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

const at = (dimension: string) =>
  ({ params: Promise.resolve({ dimension }) }) as PageProps<'/dimension/[dimension]'>;

describe('/dimension/[dimension]', () => {
  it('prerenders one page per dimension and no other', () => {
    expect(generateStaticParams()).toEqual(
      DIMENSIONS.map((dimension) => ({ dimension })),
    );
  });

  it('titles a dimension’s page with its name, at its own address', async () => {
    // Act
    const metadata = await generateMetadata(at('visual'));

    // Assert
    expect(metadata.title).toBe('Visual · Census · acceptance-gate');
    expect(metadata.alternates?.canonical).toBe('/dimension/visual');
    expect(metadata.openGraph?.url).toBe('/dimension/visual');
  });

  it('falls back to the site title for a name that is no dimension', async () => {
    expect(await generateMetadata(at('layers'))).toEqual({
      title: 'Census · acceptance-gate',
    });
  });

  it('is a miss for a name that is no dimension', async () => {
    await expect(DimensionPage(at('layers'))).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('renders the dimension’s screen as the fallback of the one that reads the query', async () => {
    // Act
    const page = (await DimensionPage(at('health'))) as ReactElement<{
      fallback: ReactElement<{ dimension: string }>;
      children: ReactElement<{ dimension: string }>;
    }>;

    // Assert
    expect(isValidElement(page)).toBe(true);
    expect(page.props.fallback.props.dimension).toBe('health');
    expect(page.props.children.props.dimension).toBe('health');
  });
});
