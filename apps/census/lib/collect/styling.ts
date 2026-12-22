/**
 * The styling findings behind the counts: each one by its path, with the facts that
 * say how much it matters. fallow warns of every one alike, so census keeps what
 * tells them apart: how often a block is written, how complex a selector is, and
 * whether fallow itself asks to verify it first. Two facts it reads from the source:
 *
 * - which properties an `!important` forces, and whether its rule is one that turns
 *   motion off for readers who ask for it, where it belongs;
 * - whether some file builds a class's name from parts (`ds-meter--${hue}`), which
 *   is why nothing names it whole.
 *
 * Facts only, read from text and so approximate. What they come to is the page's.
 */
import type { StylingFindings } from '../measurement.ts';
import type { Sources } from './dead-code.ts';

type Place = { path: string; line: number };

/** What this reads of fallow's `health --css` report. */
export interface StylingReport {
  styling_findings?: readonly (Place & {
    code: string;
    sub_kind?: string;
    /** `font-size font-size: .875em`, `selector complexity 5`. */
    value: string;
    agent_disposition?: string;
    nearest_token?: { name: string; value: string };
  })[];
  css_analytics?: {
    files: readonly { path: string; analytics: { important_declarations: number } }[];
    duplicate_declaration_blocks?: readonly {
      declaration_count: number;
      occurrences: readonly Place[];
    }[];
    unreferenced_css_classes?: readonly (Place & { class: string })[];
  };
}

type Reported = NonNullable<StylingReport['styling_findings']>[number];

const placeOf = ({ path, line }: Place): Place => ({ path, line });
const keyOf = ({ path, line }: Place) => `${path}:${line}`;
const doubted = ({ agent_disposition }: Reported) => agent_disposition === 'verify-first';
const doubt = (verify: boolean) => (verify ? { verify } : {});

/** `.875em` as it is written by hand: `0.875em`. */
const withZero = (value: string) => value.replace(/(?<!\d)\.(?=\d)/g, '0.');

function driftOf(finding: Reported): StylingFindings['tokenDrift'][number] {
  const { nearest_token: token, value } = finding;
  return {
    ...placeOf(finding),
    // fallow opens the declaration with the axis it judged: `font-size font-size: 1em`.
    value: withZero(value.replace(/^\S+ (?=[\w-]+:)/, '')),
    ...(token === undefined
      ? {}
      : { token: { name: token.name, value: withZero(token.value) } }),
    ...doubt(doubted(finding)),
  };
}

const NOT_CODE = /\/\*[\s\S]*?\*\//g;
const blanked = (text: string) => text.replace(/[^\n]/g, ' ');
const lineAt = (text: string, index: number) => text.slice(0, index).split('\n').length;

interface OpenRule {
  prelude: string;
  line: number;
  properties: string[];
}

/** The rules of a stylesheet that force a declaration, and which ones they force. */
export function importantRules(css: string) {
  const text = css.replace(NOT_CODE, blanked);
  const open: OpenRule[] = [];
  const found: { line: number; properties: string[]; reducedMotion: boolean }[] = [];
  let from = 0;
  // A string or a url() may hold any of the three marks.
  for (const { 0: mark, index } of text.matchAll(/"[^"]*"|'[^']*'|url\([^)]*\)|[{};]/g)) {
    if (!/^[{};]$/.test(mark)) continue;
    const part = text.slice(from, index);
    const start = from + part.length - part.trimStart().length;
    from = index + 1;
    if (mark === '{') {
      open.push({ prelude: part, line: lineAt(text, start), properties: [] });
      continue;
    }
    if (/!\s*important\s*$/i.test(part)) {
      open.at(-1)?.properties.push(part.slice(0, part.indexOf(':')).trim());
    }
    if (mark === ';') continue;
    const reducedMotion = open.some((r) => r.prelude.includes('prefers-reduced-motion'));
    const rule = open.pop();
    if (rule !== undefined && rule.properties.length > 0) {
      found.push({ line: rule.line, properties: rule.properties, reducedMotion });
    }
  }
  return found;
}

function importantOf(
  { styling_findings: findings = [], css_analytics: css }: StylingReport,
  read: Sources['read'],
): StylingFindings['important'] {
  const doubts = new Set(findings.filter(doubted).map(keyOf));
  return (css?.files ?? [])
    .filter(({ analytics }) => analytics.important_declarations > 0)
    .flatMap(({ path }) =>
      importantRules(read(path) ?? '').map(({ line, properties, reducedMotion }) => ({
        path,
        line,
        properties,
        ...(reducedMotion ? { reducedMotion } : {}),
        ...doubt(doubts.has(keyOf({ path, line }))),
      })),
    );
}

/** A test or a story draws a class; it is not what sets it. */
const CHECKS = /(?:^|\/)__tests__\/|\.(?:test|spec|stories)\./;
const MARKUP = /\.(?:[cm]?[jt]sx?|vue|svelte|astro|mdx|html)$/;
/** `ds-meter--${`, or `'ds-meter--' +`: the start of a name whose end is a value. */
const BUILT = /([\w-]*[-_])(?:\$\{|['"`]\s*\+)/g;

/** Every start of a name some file builds, with the first file that does. */
function builtNames({ tracked, read }: Sources): Map<string, string> {
  const found = new Map<string, string>();
  for (const path of tracked) {
    if (!MARKUP.test(path) || CHECKS.test(path)) continue;
    for (const [, start] of (read(path) ?? '').matchAll(BUILT)) {
      if (!found.has(start!)) found.set(start!, path);
    }
  }
  return found;
}

/** The file that builds `name`: by the longest start of it that any file writes. */
function builderOf(name: string, built: ReadonlyMap<string, string>) {
  for (let end = name.length - 1; end > 1; end -= 1) {
    const path = built.get(name.slice(0, end));
    if (path !== undefined) return path;
  }
  return undefined;
}

function classesOf(
  { css_analytics: css }: StylingReport,
  sources: Sources,
): StylingFindings['unusedClasses'] {
  const unused = css?.unreferenced_css_classes ?? [];
  if (unused.length === 0) return [];
  const built = builtNames(sources);
  return unused.map((item) => {
    const builtIn = builderOf(item.class, built);
    return {
      name: item.class,
      ...placeOf(item),
      ...(builtIn === undefined ? {} : { builtIn }),
    };
  });
}

/** The styling findings of a repository; none where fallow had no CSS to score. */
export function stylingFindings(
  report: StylingReport,
  sources: Sources,
): StylingFindings {
  const findings = report.styling_findings ?? [];
  const of = (code: string) => findings.filter((f) => f.code === code);
  const doubts = new Set(of('css-duplicate-block').filter(doubted).map(keyOf));
  return {
    tokenDrift: of('css-token-drift').map(driftOf),
    duplicateBlocks: (report.css_analytics?.duplicate_declaration_blocks ?? []).map(
      ({ declaration_count: declarations, occurrences }) => ({
        declarations,
        places: occurrences.map(placeOf),
        ...doubt(occurrences.some((place) => doubts.has(keyOf(place)))),
      }),
    ),
    complexSelectors: of('css-selector-complexity')
      .filter((f) => f.sub_kind === 'complex-selector')
      .map((f) => ({
        ...placeOf(f),
        complexity: Number(/\d+/.exec(f.value)?.[0] ?? 0),
        ...doubt(doubted(f)),
      })),
    important: importantOf(report, sources.read),
    unusedClasses: classesOf(report, sources),
  };
}
