import type { Committed } from '@/lib/committed.ts';
import { deriveGaps } from '@/lib/gaps.ts';
import type {
  LayoutShift,
  MayShiftRow,
  ShiftRoute,
  ShiftUrl,
  Workspace,
} from '@/lib/measurement.ts';

type Measured = Extract<Committed, { state: 'measured' }>;

const APP = 'apps/blog';

const read = (
  url: string,
  mobile: number,
  desktop: number,
  moved?: string,
): ShiftUrl => ({
  state: 'measured',
  url,
  mobile,
  desktop,
  ...(moved !== undefined && { moved }),
});
const lost = (url: string, reason: string): ShiftUrl => ({
  state: 'unmeasured',
  url,
  reason,
});
const absent = (url: string): ShiftUrl => ({ state: 'absent', url });
const asked = (route: string, ...urls: ShiftUrl[]): ShiftRoute => ({
  state: 'asked',
  route,
  urls,
});
const notAsked = (route: string, reason: string): ShiftRoute => ({
  state: 'not-asked',
  route,
  reason,
});

const FOOTER = 'html>body>footer.ds-container.ds-site-footer';
const POST = '#main>article.ds-post-template.ds-stack>div.ds-prose>p';
const STACK = '#main>div.ds-stack>section.ds-stack';
const LAYOUT = '#main>div.changelog-layout>div.changelog-layout__main>div.ds-stack';
const ITEM = '#main>section.gallery>ul.gallery__grid>li.gallery__item';

const GLITCHTIP = '/the-research-said-glitchtip';
const PART = '/series/building-the-gate/part-three-what-the-baselines-do-not-see';
const NO_URL = 'No known URL: neither the sitemap nor the config names one';

const PRODUCTION: ShiftRoute[] = [
  asked('/gallery', read('/gallery', 0.447, 0.118, ITEM)),
  asked('/changelog', read('/changelog', 0.312, 0.118, LAYOUT)),
  asked(
    '/[slug]',
    read(GLITCHTIP, 0.173, 0.132, POST),
    read('/design-first', 0.12, 0.1, POST),
    lost('/the-gate', 'timed out'),
    lost('/the-tour', 'timed out'),
  ),
  asked('/tag/[tag]', read('/tag/agents', 0, 0)),
  asked('/search', lost('/search', 'answered 503')),
  asked('/series/[series]/[part]', absent(PART)),
  asked('/page/[n]', lost('/page/3', 'timed out')),
  asked('/archive/[year]', read('/archive/2025', 0.172, 0.03)),
  asked('/', read('/', 0.124, 0.02)),
  asked(
    '/authors/[author]',
    read('/authors/carlos-lima', 0.009, 0),
    read('/authors/guest', 0, 0),
  ),
  asked('/links', absent('/links')),
  asked('/about', read('/about', 0, 0)),
  notAsked('/draft/[id]', NO_URL),
  asked('/feed/[format]', lost('/feed/json', 'answered 503')),
  asked('/sample', absent('/sample')),
];

const LOCAL: ShiftRoute[] = [
  asked('/gallery', read('/gallery', 0.462, 0.118, ITEM)),
  notAsked('/changelog', 'skipped: built from fixture releases'),
  asked(
    '/[slug]',
    read(GLITCHTIP, 0.173, 0.132, POST),
    read('/design-first', 0.12, 0.1, POST),
    lost('/the-gate', 'timed out'),
    lost('/the-tour', 'timed out'),
  ),
  asked('/tag/[tag]', read('/tag/agents', 0.146, 0.092, FOOTER)),
  asked('/search', read('/search', 0.143, 0.087, FOOTER)),
  asked('/series/[series]/[part]', read(PART, 0.041, 0.118, STACK)),
  asked('/page/[n]', read('/page/3', 0.079, 0.069)),
  asked('/archive/[year]', absent('/archive/2025')),
  asked('/', read('/', 0, 0.02)),
  asked(
    '/authors/[author]',
    read('/authors/carlos-lima', 0.009, 0),
    absent('/authors/guest'),
  ),
  asked('/links', read('/links', 0, 0.008)),
  asked('/about', read('/about', 0, 0)),
  notAsked('/draft/[id]', NO_URL),
  asked('/feed/[format]', lost('/feed/json', 'timed out')),
  asked('/sample', lost('/sample', 'answered 404')),
];

/** One row per state an app with unreleased code can hold, most of its routes invented. */
const SHIFT: LayoutShift = {
  production: {
    url: 'https://carloslima.dev',
    version: '1.19.0',
    unreleased: { state: 'some' },
    result: { state: 'measured', routes: PRODUCTION, unmatched: [] },
  },
  local: {
    state: 'measured',
    routes: LOCAL,
    unmatched: [
      { state: 'measured', url: '/notes/2026/old-name', mobile: 0.064, desktop: 0.012 },
    ],
  },
  unconfirmed: [{ route: '/page/[n]', url: '/page/3' }],
  worked: { '/[slug]': 'PR #1250' },
};

const image = (post: string, line: number): MayShiftRow => ({
  file: `content/posts/${post}.mdx`,
  line,
  cause: 'image-without-size',
});

const MAY_SHIFT = [
  image('design-first-or-the-agent-designs-for-you', 42),
  image('design-first-or-the-agent-designs-for-you', 63),
  image('the-research-said-glitchtip', 39),
  image('the-research-said-glitchtip', 43),
];

/** The 14 routes this code has: Screen states counts the same ones the card lists. */
const ROUTES = {
  total: 14,
  loading: { own: 1, inherited: 8, none: 5 },
  error: { own: 0, inherited: 14, none: 0 },
  notFound: { own: 0, inherited: 14, none: 0 },
};

function shifted(ws: Workspace): Workspace {
  const visual = ws.dimensions.visual;
  if (visual.state !== 'measured')
    throw new Error('the sample measures the blog’s Visual');
  return {
    ...ws,
    dimensions: {
      ...ws.dimensions,
      visual: { ...visual, routes: ROUTES, layoutShift: SHIFT, mayShift: MAY_SHIFT },
    },
  };
}

/**
 * The sample with the blog's layout shift read on both sides, the lines that may
 * shift it, and the gaps they open: what the Layout shift card is drawn from, the
 * same figures as its tile.
 */
export function withLayoutShift(committed: Measured): Measured {
  const { measurement } = committed;
  const blog = measurement.workspaces.find((ws) => ws.path === APP);
  if (!blog) throw new Error('the sample measures the blog');
  const moved = shifted(blog);
  const opened = deriveGaps([moved], {}).filter((gap) => gap.kind === 'layout-shift');
  return {
    ...committed,
    measurement: {
      ...measurement,
      workspaces: measurement.workspaces.map((ws) => (ws === blog ? moved : ws)),
      gaps: [...measurement.gaps, ...opened],
    },
  };
}
