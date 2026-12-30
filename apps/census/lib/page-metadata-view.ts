/**
 * The Metadata card of `/[workspace]`, as plain data: where an App Router app's
 * routes take their title, description and link preview from, and the routes and
 * the setting to fix. Read from the app's files alone, so it never says which
 * fields a served page carries: "0 gaps" is not drawn as a pass.
 */
import type { BadgeTone } from '@gate/ui';

import {
  exemptFromMetadata,
  exemptFromMetadataBase,
  FEATURE_MAP,
  type FeatureMap,
} from './features.ts';
import { appsByPath } from './figures.ts';
import { type Fold, fold, SHOWN } from './fold.ts';
import { metadataBasePrompt, metadataPrompt } from './gap-prompt.ts';
import type { PageMetadata, RouteMetadata, Workspace } from './measurement.ts';
import { counted, plural } from './words.ts';

export type MetadataSource = RouteMetadata['source'];

/** The routes that lean on one layout, or on none: one piece of work, one prompt. */
export interface MetadataGroup {
  /** `inherited from app/layout.tsx`. */
  label: string;
  prompt: string;
  /** The copy button's name. */
  copy: string;
  /** Empty when the groups before it have shown as many as the card does. */
  rows: string[];
  folded: Fold<string> | null;
}

export interface PageMetadataView {
  title: string;
  caption: string;
  badges: { label: string; tone?: BadgeTone }[];
  counts: { source: MetadataSource; count: number }[];
  missing: { heading: string; groups: MetadataGroup[] } | null;
  base: { heading: string; text: string; prompt: string; copy: string } | null;
}

const SOURCES: readonly MetadataSource[] = ['own', 'inherited', 'none'];

const countOf = ({ routes }: PageMetadata, source: MetadataSource) =>
  routes.filter((route) => route.source === source).length;

function captionOf(read: PageMetadata, app: string, exempt: number): string {
  const routes = counted(read.routes.length, 'route');
  return [
    `Where the title, description and link preview of ${routes} in ${app} come from, read from its files.`,
    ...(countOf(read, 'inherited') > 0
      ? ["A route with none of its own shows its layout's."]
      : []),
    ...(exempt > 0
      ? [
          `${counted(exempt, 'route')} ${plural(exempt, 'goes', 'go')} without on purpose.`,
        ]
      : []),
  ].join(' ');
}

const labelOf = (route: RouteMetadata) =>
  route.source === 'inherited'
    ? `inherited from ${route.from}`
    : 'none, in the page or a layout';

/** The routes to fix by where they lean, the ones nothing covers first. */
function byLabel(routes: readonly RouteMetadata[]): [string, string[]][] {
  const groups = new Map<string, string[]>();
  const nothingFirst = [
    ...routes.filter(({ source }) => source === 'none'),
    ...routes.filter(({ source }) => source !== 'none'),
  ];
  for (const route of nothingFirst) {
    const label = labelOf(route);
    groups.set(label, [...(groups.get(label) ?? []), route.route]);
  }
  return [...groups];
}

/** The groups, ten routes between them before each folds the rest of its own. */
function groupsOf(path: string, routes: readonly RouteMetadata[]): MetadataGroup[] {
  let left = SHOWN;
  return byLabel(routes).map(([label, names]) => {
    const shown = fold(names, left, 'route');
    left -= shown.rows.length;
    return {
      label,
      prompt: metadataPrompt(path, names),
      copy: `Copy /sc:implement prompt for ${counted(names.length, 'route')}: ${label}`,
      ...shown,
    };
  });
}

const baseOf = (path: string, layout: string) => ({
  heading: '1 setting missing',
  text: `metadataBase, in ${layout}`,
  prompt: metadataBasePrompt(path, layout),
  copy: 'Copy /sc:implement prompt for metadataBase',
});

/** The card, or `null` for a workspace with no App Router route or none read yet. */
export function pageMetadataView(
  ws: Workspace,
  map: FeatureMap = FEATURE_MAP,
): PageMetadataView | null {
  const visual = ws.dimensions.visual;
  if (visual.state !== 'measured' || visual.pageMetadata === undefined) return null;
  const read = visual.pageMetadata;
  const without = read.routes.filter(({ source }) => source !== 'own');
  const open = without.filter(({ route }) => !exemptFromMetadata(map, ws.path, route));
  const base =
    read.metadataBase || exemptFromMetadataBase(map, ws.path)
      ? null
      : baseOf(ws.path, read.layout);
  const gaps = open.length + (base === null ? 0 : 1);
  return {
    title: 'Metadata · Next.js',
    caption: captionOf(
      read,
      appsByPath(map)[ws.path] ?? ws.name,
      without.length - open.length,
    ),
    badges: [
      { label: counted(gaps, 'gap'), ...(gaps > 0 && { tone: 'danger' as const }) },
      ...(read.metadataBase ? [{ label: 'metadataBase set' }] : []),
    ],
    counts: SOURCES.map((source) => ({ source, count: countOf(read, source) })),
    missing:
      open.length === 0
        ? null
        : {
            heading: `${counted(open.length, 'route')} without ${plural(open.length, 'its', 'their')} own metadata`,
            groups: groupsOf(ws.path, open),
          },
    base,
  };
}
