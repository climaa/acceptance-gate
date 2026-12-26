import { describe, expect, it } from 'vitest';

import {
  neverDraws,
  pageMetadata,
  setsMetadataBase,
  statesMetadata,
} from '@/lib/collect/page-metadata.ts';

const PAGE = 'export default function Page() { return <main />; }';
const LAYOUT = "export const metadata = { title: 'A' };";
const read = (files: Record<string, string>, at?: string) =>
  pageMetadata(Object.keys(files), (file) => files[file]!, at);

describe('statesMetadata', () => {
  it.each([
    ['a constant', "export const metadata = { title: 'A' };"],
    [
      'a typed constant from a helper',
      'export const metadata: Metadata = pageMetadata({});',
    ],
    ['a function', 'export async function generateMetadata() { return {}; }'],
    ['an arrow', 'export const generateMetadata = async () => ({});'],
    ['one of several declared together', 'export const a = 1, metadata = {};'],
    ['a re-export', "export { metadata } from './shared';"],
    ['a renamed export', 'const m = {}; export { m as metadata };'],
  ])('reads %s', (_, source) => {
    // Act
    const states = statesMetadata('page.tsx', source);

    // Assert
    expect(states).toBe(true);
  });

  it.each([
    ['not exported', 'const metadata = {};'],
    ['exported as a type', 'export type metadata = string;'],
    ['a type passed on', "export type { metadata } from './shared';"],
    ['one type among values', "export { type metadata, a } from './shared';"],
    ['exported under another name', 'const metadata = {}; export { metadata as m };'],
    ['passed on unnamed', "export * from './shared';"],
    ['in a comment', '// export const metadata = {};'],
    ['a class', 'export class metadata {}'],
    ['an unnamed default', 'export default function () { return null; }'],
  ])('does not read one that is %s', (_, source) => {
    // Act
    const states = statesMetadata('page.tsx', source);

    // Assert
    expect(states).toBe(false);
  });

  it('reads an MDX page by its export line, whatever its prose', () => {
    // Arrange
    const prose = "# It's {1 < 2}\n\nSet `metadata` here.\n";

    // Act
    const read = [`export const metadata = {};\n\n${prose}`, prose].map((source) =>
      statesMetadata('page.mdx', source),
    );

    // Assert
    expect(read).toEqual([true, false]);
  });
});

describe('neverDraws', () => {
  it.each([
    ['only redirects', "export default function P() { redirect('/a'); }"],
    ['only misses', 'export default function P() { notFound(); }'],
    ['returns the redirect', "export default function P() { return redirect('/a'); }"],
    [
      'awaits it, in parentheses',
      "export default async function P() { await (redirect('/a')); }",
    ],
    [
      'reads first, and redirects either way',
      "export default async function P() { const a = await get(); if (a) redirect('/a'); redirect('/b'); }",
    ],
    ['is an arrow', "export default () => redirect('/a');"],
    ['is named at the end', "const P = () => { redirect('/a'); }; export default P;"],
    ['is declared, then named', "function P() { redirect('/a'); } export default P;"],
    [
      'returns only inside a callback',
      'export default function P() { const a = b.map((c) => { return c; }); redirect(a); }',
    ],
  ])('is true of a page that %s', (_, source) => {
    // Act
    const never = neverDraws('page.tsx', source);

    // Assert
    expect(never).toBe(true);
  });

  it.each([
    ['draws', PAGE],
    [
      'redirects under a condition',
      "export default function P() { if (a) redirect('/a'); return <main />; }",
    ],
    [
      'draws under a condition',
      "export default function P() { if (a) return <main />; redirect('/a'); }",
    ],
    ['is empty', 'export default function P() {}'],
    ['returns nothing', 'export default function P() { return; }'],
    ['comes from another module', "import P from './p'; export default P;"],
    ['is passed on', "export { default } from './p';"],
    ['is wrapped by a call', 'export default withAuth(P);'],
    [
      'calls a method of that name',
      "export default function P() { router.redirect('/a'); }",
    ],
  ])('is false of a page that %s', (_, source) => {
    // Act
    const never = neverDraws('page.tsx', source);

    // Assert
    expect(never).toBe(false);
  });

  it('is false of an MDX page', () => {
    // Act
    const never = neverDraws('page.mdx', 'redirect()');

    // Assert
    expect(never).toBe(false);
  });
});

describe('setsMetadataBase', () => {
  it.each([
    ['in a constant', 'export const metadata = { metadataBase: new URL(SITE) };', true],
    [
      'in what a function returns',
      'export async function generateMetadata() { return { metadataBase }; }',
      true,
    ],
    ['nowhere', LAYOUT, false],
    ['only in a comment', '// metadataBase: SITE\nexport const metadata = {};', false],
  ])('%s', (_, source, expected) => {
    // Act
    const sets = setsMetadataBase('layout.tsx', source);

    // Assert
    expect(sets).toBe(expected);
  });
});

describe('pageMetadata', () => {
  it('names each route’s own metadata, the nearest layout’s, or none', () => {
    // Arrange
    const files = {
      '(legal)/terms/page.tsx': PAGE,
      '[locale]/layout.tsx': LAYOUT,
      '[locale]/page.tsx': `${LAYOUT}\n${PAGE}`,
      '[locale]/adult/layout.tsx': LAYOUT,
      '[locale]/adult/door/page.tsx': PAGE,
      '[locale]/adults/page.tsx': PAGE,
      '[locale]/plain/layout.tsx': 'export default function L() {}',
      '[locale]/plain/page.tsx': PAGE,
    };

    // Act
    const metadata = read(files);

    // Assert
    const locale = { source: 'inherited', from: 'app/[locale]/layout.tsx' };
    expect(metadata?.routes).toEqual([
      { route: '/[locale]', source: 'own' },
      {
        route: '/[locale]/adult/door',
        source: 'inherited',
        from: 'app/[locale]/adult/layout.tsx',
      },
      { route: '/[locale]/adults', ...locale },
      { route: '/[locale]/plain', ...locale },
      { route: '/terms', source: 'none' },
    ]);
  });

  it('leaves out what is no page of its own, and a page that never draws', () => {
    // Arrange
    const files = {
      'page.tsx': PAGE,
      '@modal/(.)photo/page.tsx': PAGE,
      '_private/page.tsx': PAGE,
      'old/page.tsx': "export default function P() { redirect('/'); }",
    };

    // Act
    const metadata = read(files);

    // Assert
    expect(metadata?.routes.map(({ route }) => route)).toEqual(['/']);
  });

  it('names the outermost layout, and whether any layout sets metadataBase', () => {
    // Arrange
    const outer = { 'page.tsx': PAGE, 'a/layout.tsx': LAYOUT, 'layout.tsx': LAYOUT };
    const inner = {
      ...outer,
      'a/layout.tsx': 'export const metadata = { metadataBase };',
    };

    // Act
    const metadata = [read(outer, 'src/app'), read(inner), read({ 'page.tsx': PAGE })];

    // Assert
    expect(metadata.map((m) => [m?.layout, m?.metadataBase])).toEqual([
      ['src/app/layout.tsx', false],
      ['app/layout.tsx', true],
      ['app/layout.tsx', false],
    ]);
  });

  it('is nothing for an app with no route that draws', () => {
    // Act
    const metadata = read({ 'layout.tsx': LAYOUT });

    // Assert
    expect(metadata).toBeUndefined();
  });
});
