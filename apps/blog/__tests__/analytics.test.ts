import { checkPageViews } from '@gate/next-kit/checks';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { vi } from 'vitest';

import RootLayout from '@/app/layout';

vi.mock('@gate/next-kit/analytics', async () => {
  const { BEACON_MARK } = await import('@gate/next-kit/checks');
  return { SiteAnalytics: () => BEACON_MARK };
});

checkPageViews(() => renderToStaticMarkup(createElement(RootLayout, null, null)));
