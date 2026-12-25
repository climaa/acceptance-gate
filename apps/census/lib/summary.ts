/**
 * The summary card: the four lines a reader should take away before anything
 * else. Each is written only when its condition holds, so a repository with
 * nothing to say on a point says nothing rather than a zero.
 */
import { TILE_MISMATCH } from './collect/tiles.ts';
import { utcDate } from './dates.ts';
import { FEATURE_MAP, type FeatureMap } from './features.ts';
import {
  appsByPath,
  appShare,
  componentsOf,
  farFromTile,
  overCeilingOf,
  staticReach,
  unmeasuredCode,
} from './figures.ts';
import { dimensionHref } from './filter.ts';
import {
  DIMENSIONS,
  type Dimension,
  type History,
  type Measurement,
} from './measurement.ts';
import { DIMENSION_LABEL, WINDOW_DAYS, deltaOf } from './trend.ts';
import { workspaceHref } from './workspace-address.ts';
import { WORKSPACE_SECTION } from './workspace-sections.ts';

export interface Highlight {
  /** `alert` leads with the alert badge; a dimension, with its key colour. */
  tone: 'alert' | Dimension;
  /** The dimension an `alert` is about, so a dimension's page can keep its own. */
  about?: Dimension;
  text: string;
  /**
   * Where the line's figure is drawn: its dimension's page, or the gaps of the
   * one workspace it names. A page that is already there leaves it out.
   */
  href?: string;
}

/** A line's words, and the page that shows what they count. */
type Detail = Pick<Highlight, 'text' | 'href'>;

export interface Summary {
  caption: string;
  highlights: Highlight[];
}

/**
 * Visual's first detail: the workspace with the most components missing a story,
 * counted from the story-missing gaps, so a component exempt from a story
 * (`noStory`) is not counted here either.
 */
function storyDetail(m: Measurement, map: FeatureMap): Detail | undefined {
  const missing = (name: string) =>
    m.gaps.filter((g) => g.kind === 'story-missing' && g.workspace === name).length;
  const [widest] = componentsOf(m)
    .map((c) => ({ ...c, unstoried: missing(c.ws.name) }))
    .sort((a, b) => b.unstoried - a.unstoried);
  if (widest === undefined || widest.unstoried === 0) return undefined;
  const owner = appsByPath(map)[widest.ws.path] ?? widest.ws.name;
  return {
    text: `${widest.unstoried} of ${widest.total} ${owner} components have no story`,
    href: `${workspaceHref(m, widest.ws)}#${WORKSPACE_SECTION.gaps.id}`,
  };
}

/** Visual's other detail: screenshots that no longer draw their tile. */
function tileDetail(m: Measurement): string | undefined {
  const far = farFromTile(m);
  if (far === 0) return undefined;
  const one = far === 1;
  return `${far} ${one ? 'screenshot sits' : 'screenshots sit'} over ${TILE_MISMATCH} % from ${one ? 'its tile' : 'their tiles'}`;
}

function widestGap(m: Measurement, map: FeatureMap): Highlight[] {
  const counts = DIMENSIONS.map((d) => ({
    d,
    n: m.gaps.filter((g) => g.dimension === d).length,
  }));
  const [top] = [...counts].sort((a, b) => b.n - a.n);
  if (top === undefined || top.n === 0) return [];
  const story = top.d === 'visual' ? storyDetail(m, map) : undefined;
  const detail =
    story?.text ??
    (top.d === 'visual' ? tileDetail(m) : undefined) ??
    `${top.n} of the ${m.gaps.length} gaps`;
  return [
    {
      tone: 'alert',
      about: top.d,
      text: `${DIMENSION_LABEL[top.d]} is the widest gap: ${detail}.`,
      href: story?.href ?? dimensionHref(top.d),
    },
  ];
}

function unmeasuredNotUntested(m: Measurement): Highlight[] {
  const reach = staticReach(m);
  if (unmeasuredCode(m).length === 0 || reach === null) return [];
  return [
    {
      tone: 'code',
      text: `Most red coverage is unmeasured, not untested: ${reach}% of files are reached by a test.`,
      href: dimensionHref('code'),
    },
  ];
}

function biggestRise(m: Measurement, history: History, map: FeatureMap): Highlight[] {
  const rises = DIMENSIONS.map((d) => ({
    d,
    delta: deltaOf(history.points, (p) => p.dimensions[d]) ?? 0,
  }));
  const [top] = [...rises].sort((a, b) => b.delta - a.delta);
  if (top === undefined || top.delta <= 0) return [];
  const value = history.points.at(-1)?.dimensions[top.d];
  const apps = appShare(m, map);
  const detail =
    top.d === 'acceptance'
      ? `: ${apps.part} of ${apps.whole} apps now have a scenario`
      : `, to ${value}%`;
  return [
    {
      tone: top.d,
      text: `${DIMENSION_LABEL[top.d]} rose ${top.delta} points in ${WINDOW_DAYS} days${detail}.`,
      href: dimensionHref(top.d),
    },
  ];
}

function healthCost(m: Measurement): Highlight {
  return { tone: 'health', text: healthWords(m), href: dimensionHref('health') };
}

function healthWords(m: Measurement): string {
  const { score, grade, penalties } = m.health;
  // No score to cost points from: the headline is what is over the ceiling.
  if (score === undefined || grade === undefined)
    return `Health: ${overCeilingOf(m)} over 20.`;
  const lost = Math.round(penalties.reduce((a, p) => a + p.points, 0) * 10) / 10;
  const [worst] = [...penalties].sort((a, b) => b.points - a.points);
  const cost =
    worst === undefined || lost === 0
      ? ''
      : ` ${worst.name} costs ${worst.points} of the ${lost} points it loses.`;
  return `Health ${score} ${grade}.${cost}`;
}

export function summaryOf(
  m: Measurement,
  history: History,
  map: FeatureMap = FEATURE_MAP,
): Summary {
  return {
    caption: `What changed and what to file first · measured ${utcDate(m.measuredAt)} at ${m.commit.slice(0, 7)}.`,
    highlights: [
      ...widestGap(m, map),
      ...unmeasuredNotUntested(m),
      ...biggestRise(m, history, map),
      healthCost(m),
    ],
  };
}
