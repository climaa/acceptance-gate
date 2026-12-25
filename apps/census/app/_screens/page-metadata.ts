import type { Committed } from '@/lib/committed.ts';
import { deriveGaps } from '@/lib/gaps.ts';
import type { PageMetadata, Workspace } from '@/lib/measurement.ts';

type Measured = Extract<Committed, { state: 'measured' }>;

const APP = 'apps/blog';
const ACCOUNT = 'app/[locale]/account/layout.tsx';
const LOCALE = 'app/[locale]/layout.tsx';

/** Every part of the card at once: the three sources, two layouts, the fold, the setting. */
const READ: PageMetadata = {
  metadataBase: false,
  layout: LOCALE,
  routes: [
    ...['/[locale]', '/[locale]/blog', '/[locale]/blog/[slug]', '/[locale]/about'].map(
      (route) => ({ route, source: 'own' as const }),
    ),
    ...['/privacy', '/terms'].map((route) => ({ route, source: 'none' as const })),
    ...[
      '/[locale]/account',
      '/[locale]/account/orders',
      '/[locale]/account/orders/[orderId]/invoices/[invoiceId]',
      '/[locale]/account/settings',
    ].map((route) => ({ route, source: 'inherited' as const, from: ACCOUNT })),
    ...[
      '/[locale]/contact',
      '/[locale]/newsletter',
      '/[locale]/search',
      '/[locale]/series',
      '/[locale]/series/[series]',
      '/[locale]/tags/[tag]',
    ].map((route) => ({ route, source: 'inherited' as const, from: LOCALE })),
  ],
};

function withRead(ws: Workspace): Workspace {
  const visual = ws.dimensions.visual;
  if (visual.state !== 'measured') throw new Error('the sample measures its Visual');
  return {
    ...ws,
    dimensions: { ...ws.dimensions, visual: { ...visual, pageMetadata: READ } },
  };
}

/** The sample with the blog's metadata read, and the gaps it opens. */
export function withPageMetadata(committed: Measured): Measured {
  const { measurement } = committed;
  const blog = measurement.workspaces.find((ws) => ws.path === APP);
  if (!blog) throw new Error('the sample measures the blog');
  const read = withRead(blog);
  const subjects = {
    [APP]: { incomplete: [], unstoried: [], routes: [], pageMetadata: READ },
  };
  const opened = deriveGaps([read], subjects).filter((gap) =>
    gap.kind.startsWith('metadata-'),
  );
  return {
    ...committed,
    measurement: {
      ...measurement,
      workspaces: measurement.workspaces.map((ws) => (ws === blog ? read : ws)),
      gaps: [...measurement.gaps, ...opened],
    },
  };
}
