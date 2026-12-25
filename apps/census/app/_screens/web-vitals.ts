import type { Committed } from '@/lib/committed.ts';
import { deriveGaps } from '@/lib/gaps.ts';
import type { LayoutShift, Paint, ShiftSide, Workspace } from '@/lib/measurement.ts';
import { withLayoutShift } from './layout-shift';

type Measured = Extract<Committed, { state: 'measured' }>;

const APP = 'apps/blog';

const read = (mobile: number, desktop: number, largest?: string): Paint => ({
  state: 'measured',
  mobile,
  desktop,
  ...(largest !== undefined && { largest }),
});
const QUICK = read(640, 520, '#main>div.ds-stack>h1');
const lost = (reason: string): Paint => ({ state: 'unmeasured', reason });

const ITEM = '#main>section.gallery>ul.gallery__grid>li.gallery__item>img';
const CARD = '#main>div.ds-stack>ul.post-list>li.post-card';
const FIGURE = '#main>article.ds-post-template>div.ds-prose>img';

/** URL → its largest paint on each side; an address not named reads quick. */
const PRODUCTION: Record<string, Paint> = {
  '/gallery': read(5020, 2240, ITEM),
  '/changelog': read(1180, 940, '#main>div.changelog-layout>header.changelog__head>h1'),
  '/the-research-said-glitchtip': read(3050, 2610, FIGURE),
  '/tag/agents': read(820, 700, CARD),
  '/': read(4960, 900, '#main>div.ds-stack>section.ds-stack>p.hero__lead'),
};
const LOCAL: Record<string, Paint> = {
  '/gallery': read(4810, 2090, ITEM),
  '/the-research-said-glitchtip': read(3120, 2700, FIGURE),
  '/tag/agents': read(4410, 5230, CARD),
  '/search': lost('never painted'),
  '/': read(880, 790, '#main>div.ds-stack>section.ds-stack>p.hero__lead'),
};

/** A side with each of its measured addresses given a paint. */
function painted(side: ShiftSide, paints: Record<string, Paint>): ShiftSide {
  if (side.state !== 'measured') return side;
  return {
    ...side,
    routes: side.routes.map((route) =>
      route.state !== 'asked'
        ? route
        : {
            ...route,
            urls: route.urls.map((url) =>
              url.state === 'measured'
                ? { ...url, paint: paints[url.url] ?? QUICK }
                : url,
            ),
          },
    ),
  };
}

function withPaints(shift: LayoutShift): LayoutShift {
  const { production, local } = shift;
  return {
    ...shift,
    ...(production && {
      production: { ...production, result: painted(production.result, PRODUCTION) },
    }),
    ...(local && { local: painted(local, LOCAL) }),
  };
}

function vital(ws: Workspace): Workspace {
  const visual = ws.dimensions.visual;
  if (visual.state !== 'measured' || visual.layoutShift === undefined)
    throw new Error('the sample measures the blog’s layout shift');
  const layoutShift = withPaints(visual.layoutShift);
  return { ...ws, dimensions: { ...ws.dimensions, visual: { ...visual, layoutShift } } };
}

/**
 * The layout-shift sample with each address's largest paint read: a route slow on
 * both sides, one made slow here, one made quick here, one between the lines and one
 * whose clean load never painted. What the Web vitals card is drawn from.
 */
export function withWebVitals(committed: Measured): Measured {
  const shifted = withLayoutShift(committed);
  const { measurement } = shifted;
  const blog = measurement.workspaces.find((ws) => ws.path === APP);
  if (!blog) throw new Error('the sample measures the blog');
  const read = vital(blog);
  const opened = deriveGaps([read], {}).filter((gap) => gap.kind === 'slow-paint');
  return {
    ...shifted,
    measurement: {
      ...measurement,
      workspaces: measurement.workspaces.map((ws) => (ws === blog ? read : ws)),
      gaps: [...measurement.gaps, ...opened],
    },
  };
}
