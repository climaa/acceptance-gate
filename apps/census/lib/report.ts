/**
 * An audit's report, as markdown (CONTEXT.md, _audit_, _verdict_): laid out
 * around a verdict a person wrote, never one computed from the numbers.
 *
 * In order: the verdict's body, verbatim; the priorities its front matter
 * names under `top:`, grouped by theme; the scope the measurement covered; what
 * the audit does not detect, the front matter's `limits:` verbatim; and every
 * other gap, by theme and then path. A theme heading carries its count, and
 * nothing is summed into a score: on the repositories measured by hand, the
 * health grade inverted the real risk.
 *
 * Pure. `scripts/report.mjs` reads the measurement, the discovery and the
 * verdict, all from outside this repository, and writes what this returns
 * outside it too: the verdict, its limits and the report are private.
 */
import { specFilesCounted } from './collect/acceptance.ts';
import type { Discovery } from './discover.ts';
import type { Gap, GapKind, Measurement } from './measurement.ts';

/** The groups a report reads gaps in, in the order its appendix lists them. */
export const THEMES = [
  'Tests',
  'Complexity',
  'Dead code',
  'Dependencies',
  'Duplication',
  'UI states',
  'Metadata',
  'Acceptance',
  'Scaffolding',
] as const;
export type Theme = (typeof THEMES)[number];

/** Every kind's theme. A `Record`, so a new kind fails typecheck until it has one. */
const THEME_OF_KIND: Record<GapKind, Theme> = {
  'unmeasured-workspace': 'Tests',
  'uncovered-file': 'Tests',
  'over-ceiling': 'Complexity',
  'dead-file': 'Dead code',
  'unused-dependency': 'Dependencies',
  cycle: 'Dependencies',
  'duplicate-block': 'Duplication',
  'route-state-missing': 'UI states',
  'component-incomplete': 'UI states',
  'story-missing': 'UI states',
  'board-incomplete': 'UI states',
  'tile-mismatch': 'UI states',
  'layout-shift': 'UI states',
  'metadata-missing': 'Metadata',
  'metadata-base-missing': 'Metadata',
  'slow-paint': 'UI states',
  'scenario-not-run': 'Acceptance',
  'route-unvisited': 'Acceptance',
  'acceptance-missing': 'Acceptance',
  'app-unvisited': 'Acceptance',
};

/** The repo-relative path of the workspace a gap is filed under, as the discovery names it. */
function workspacePathOf(gap: Gap, discovery: Discovery): string | undefined {
  return discovery.workspaces.find((ws) => ws.name === gap.workspace)?.path;
}

const under = (dir: string, path: string) =>
  dir === '.' || path === dir || path.startsWith(`${dir}/`);

/**
 * A gap's theme. A dead file under a path the discovery found scaffolded (a
 * generator's primitives, shadcn's `aliases.ui`) is Scaffolding, not Dead code:
 * unused primitives are cheap to remove, and were half the dead files measured.
 */
export function themeOf(gap: Gap, discovery: Discovery): Theme {
  if (gap.kind !== 'dead-file') return THEME_OF_KIND[gap.kind];
  const ws = workspacePathOf(gap, discovery);
  if (ws === undefined) return 'Dead code';
  const path = ws === '.' ? gap.subject : `${ws}/${gap.subject}`;
  return discovery.scaffolding.some((s) => under(s.path, path))
    ? 'Scaffolding'
    : 'Dead code';
}

// ─── the verdict ───────────────────────────────────────────────────────────

/** A verdict file: the two lists of its front matter, then its body as written. */
export interface Verdict {
  top: string[];
  limits: string[];
  body: string;
}

const OPEN = /^---[ \t]*\r?\n/;
const CLOSE = /^---[ \t]*(?:\r?\n|$)/m;
const KEY = /^([A-Za-z][\w-]*):[ \t]*(\[\])?[ \t]*$/;
const ITEM = /^[ \t]*-[ \t]+(\S.*?)[ \t]*$/;
const KEYS = ['top', 'limits'];

/** A list item without the one pair of matching quotes YAML would have read off it. */
const unquote = (value: string) => /^(["'])(.*)\1$/.exec(value)?.[2] ?? value;

/** The front matter's block lists by key; a line that is neither a key nor an item under one is refused. */
function listsOf(block: string): Map<string, string[]> {
  const lists = new Map<string, string[]>();
  let current: string[] | undefined;
  for (const [n, line] of block.split(/\r?\n/).entries()) {
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
    const key = KEY.exec(line);
    const item = ITEM.exec(line);
    if (key) {
      const name = key[1]!;
      if (lists.has(name))
        throw new Error(`the verdict's front matter lists ${name}: twice`);
      lists.set(name, []);
      current = key[2] === undefined ? lists.get(name) : undefined;
    } else if (item && current) current.push(unquote(item[1]!));
    else
      throw new Error(
        `the verdict's front matter line ${n + 2} is neither a list key nor a "- " item under one: ${line}`,
      );
  }
  return lists;
}

/** The front matter between the leading `---` lines, and the body after them. */
function split(text: string): { block: string; body: string } {
  const open = OPEN.exec(text);
  if (!open) throw new Error('the verdict does not open with a --- front matter block');
  const rest = text.slice(open[0].length);
  const close = CLOSE.exec(rest);
  if (!close) throw new Error("the verdict's front matter is never closed by a --- line");
  return {
    block: rest.slice(0, close.index),
    body: rest.slice(close.index + close[0].length),
  };
}

/**
 * A verdict file, read by hand rather than through a YAML dependency: a leading
 * `---` block holding `top:` (gap ids, possibly `top: []`) and `limits:` (one
 * sentence each), then the body. Without `limits:` the report would not say
 * what it does not detect, so that is refused, as is an empty body.
 */
export function parseVerdict(text: string): Verdict {
  const { block, body } = split(text);
  const lists = listsOf(block);
  const other = [...lists.keys()].filter((key) => !KEYS.includes(key));
  if (other.length > 0)
    throw new Error(
      `the verdict's front matter has ${other.map((k) => `${k}:`).join(', ')}, and a report reads only top: and limits:`,
    );
  const top = lists.get('top');
  if (top === undefined)
    throw new Error("the verdict's front matter has no top: list of gap ids");
  const limits = lists.get('limits') ?? [];
  if (limits.length === 0)
    throw new Error(
      "the verdict's front matter has no limits: list, and a report that does not say what it does not detect is incomplete",
    );
  if (body.trim() === '') throw new Error('the verdict has no body to lead the report');
  return { top, limits, body };
}

// ─── the report ────────────────────────────────────────────────────────────

/** What a level would add, for each level an audit did not run (CONTEXT.md, _level_). */
const LEVEL_ADDS: Record<number, string> = {
  2: 'the test suites and their coverage',
  3: 'Visual: the Storybook build, its stories, tiles and baselines',
  4: 'Acceptance: the acceptance suite, run',
};

const LEVEL_RAN: Record<number, string> = {
  1: 'static: nothing of the repository was run',
  2: 'through tests',
  3: 'through visual',
  4: 'through acceptance',
};

/** One gap: what, where and its id. */
function gapLine(gap: Gap, discovery: Discovery): string {
  const where = workspacePathOf(gap, discovery) ?? gap.workspace;
  return `- ${gap.title} — in \`${where}\`, id \`${gap.id}\``;
}

/** Gaps grouped by theme, the themes in the order the gaps first reach them. */
function byTheme(gaps: readonly Gap[], discovery: Discovery): string[] {
  const groups = new Map<Theme, Gap[]>();
  for (const gap of gaps) {
    const theme = themeOf(gap, discovery);
    const members = groups.get(theme);
    if (members) members.push(gap);
    else groups.set(theme, [gap]);
  }
  return [...groups].map(([theme, members]) =>
    [
      `### ${theme} (${members.length})`,
      '',
      ...members.map((gap) => gapLine(gap, discovery)),
    ].join('\n'),
  );
}

/** The gaps `top:` names, in its order; an id named twice or not in the measurement is refused. */
function prioritiesOf(top: readonly string[], gaps: readonly Gap[]): Gap[] {
  const twice = top.filter((id, i) => top.indexOf(id) !== i);
  if (twice.length > 0) throw new Error(`top: lists ${twice.join(', ')} more than once`);
  const byId = new Map(gaps.map((gap) => [gap.id, gap]));
  const unknown = top.filter((id) => !byId.has(id));
  if (unknown.length > 0)
    throw new Error(
      `top: names ${unknown.join(', ')}, which the measurement has no gap for`,
    );
  return top.map((id) => byId.get(id)!);
}

/** Code-unit order, so the appendix reads the same whatever the locale. */
function compare(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/** Every gap `top:` left out, by theme, then workspace path, then subject. */
function appendixOf(
  gaps: readonly Gap[],
  top: readonly string[],
  discovery: Discovery,
): Gap[] {
  const chosen = new Set(top);
  const key = (gap: Gap) => ({
    theme: THEMES.indexOf(themeOf(gap, discovery)),
    path: workspacePathOf(gap, discovery) ?? gap.workspace,
  });
  const order = (a: Gap, b: Gap) => {
    const [ka, kb] = [key(a), key(b)];
    return (
      ka.theme - kb.theme ||
      compare(ka.path, kb.path) ||
      compare(a.subject, b.subject) ||
      compare(a.id, b.id)
    );
  };
  return gaps.filter((gap) => !chosen.has(gap.id)).sort(order);
}

function section(heading: string, blocks: readonly string[], none: string): string {
  return [`## ${heading}`, ...(blocks.length > 0 ? blocks : [none])].join('\n\n');
}

/**
 * What level 1 counted of a Playwright or Cypress suite, for the repository: the
 * sentence each deployed app's Acceptance shows in the console, word for word.
 */
function acceptanceLine(level: number, discovery: Discovery): string[] {
  const counted = level === 1 ? specFilesCounted(discovery.acceptance) : undefined;
  return counted === undefined ? [] : [`- Acceptance: ${counted}`];
}

const thousands = new Intl.NumberFormat('en-US');

/**
 * The generated source the audit set aside (lib/collect/generated.ts): none of
 * it files a gap or names a refactoring target, though fallow still weighs it.
 */
function generatedLine(measurement: Measurement): string[] {
  const generated = measurement.audit?.generated;
  if (generated === undefined) return [];
  if (generated.files === 0) return ['- Generated code set aside: none found'];
  const files = generated.files === 1 ? '1 file' : `${generated.files} files`;
  return [
    `- Generated code set aside: ${thousands.format(generated.lines)} lines in ${files} a tool writes, named so or headed so; they file no gap and name no refactoring target, though fallow still weighs them in its own figures`,
  ];
}

function scope(measurement: Measurement, discovery: Discovery): string {
  const level = measurement.level ?? 4;
  const tools = Object.entries(measurement.tools).map(([tool, v]) => `${tool} ${v}`);
  const missing = discovery.missing.map((m) => `  - ${m.field}: ${m.why}`);
  const notRun = [2, 3, 4]
    .filter((n) => n > level)
    .map((n) => `  - Level ${n} would add ${LEVEL_ADDS[n]}`);
  return [
    '## Scope',
    '',
    `- Repository: \`${measurement.repo}\``,
    `- Level: ${level} (${LEVEL_RAN[level]})`,
    `- Commit: \`${measurement.commit}\``,
    `- Measured at: ${measurement.measuredAt}`,
    `- Tools: ${tools.join(', ') || 'none recorded'}`,
    ...acceptanceLine(level, discovery),
    ...generatedLine(measurement),
    missing.length > 0
      ? `- What discovery could not settle:\n${missing.join('\n')}`
      : '- What discovery could not settle: nothing',
    notRun.length > 0 ? `- Not run:\n${notRun.join('\n')}` : '- Not run: every level ran',
  ].join('\n');
}

/** The report: the verdict's body, Priorities, Scope, what it does not detect, Appendix. */
export function renderReport({
  measurement,
  discovery,
  verdict,
}: {
  measurement: Measurement;
  discovery: Discovery;
  verdict: string;
}): string {
  const { top, limits, body } = parseVerdict(verdict);
  const priorities = prioritiesOf(top, measurement.gaps);
  const appendix = appendixOf(measurement.gaps, top, discovery);
  const sections = [
    section(
      'Priorities',
      byTheme(priorities, discovery),
      'The verdict names no priority.',
    ),
    scope(measurement, discovery),
    section('What this does not detect', [limits.map((l) => `- ${l}`).join('\n')], ''),
    section('Appendix', byTheme(appendix, discovery), 'Every gap is a priority.'),
  ];
  return `${body}${body.endsWith('\n') ? '' : '\n'}\n${sections.join('\n\n')}\n`;
}
