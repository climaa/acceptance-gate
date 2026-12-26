import { checkPageViews } from '@gate/next-kit/checks';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { vi } from 'vitest';

import RootLayout from '@/app/layout';

vi.mock('@gate/next-kit/analytics', async () => {
  const { BEACON_MARK } = await import('@gate/next-kit/checks');
  return { SiteAnalytics: () => BEACON_MARK };
});

// The frames read the query, and the static renderer mounts no App Router to answer.
vi.mock('@/components/CensusFrame', () => ({
  CensusFrame: ({ children }: { children: ReactNode }) => children,
}));

vi.mock('@/components/Filtered', () => ({
  FilteredFrame: ({ children }: { children: ReactNode }) => children,
}));

vi.mock('@/app/home-view', () => ({ loadHomeView: async () => ({}) }));

// The layout is async, because it reads the home's view for its frame: awaited first,
// its element tree is then plain enough for the static renderer.
checkPageViews(async () =>
  renderToStaticMarkup(await RootLayout({ children: createElement('main') })),
);
