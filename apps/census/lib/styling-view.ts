/**
 * The styling health pages as plain data: each finding with its priority, its place
 * and the prompt it copies. fallow warns of every one alike, so the priority is
 * decided here, and only here, from the facts the measurement keeps
 * (collect/styling.ts):
 *
 * - medium: a block written three times or more, and a selector at ten or more;
 * - low: every other one, which works as it is;
 * - to verify: what fallow itself asks to verify first, an `!important` that turns
 *   motion off, and every unused class, since code can build a class's name.
 *
 * None is high: nothing here breaks an install, a build or a run.
 */
import {
  type Finding,
  type FindingsView,
  findingsView,
  type Priority,
  type Split,
} from './findings.ts';
import type { Measurement, RepositoryHealth, StylingFindings } from './measurement.ts';
import { STYLING_PAGES, type StylingKind } from './styling-pages.ts';
import { STYLING_WORK } from './styling-prompt.ts';
import { counted } from './words.ts';

export type StylingView = FindingsView<StylingKind>;

type Styling = NonNullable<RepositoryHealth['styling']>;
type Item<K extends keyof StylingFindings> = StylingFindings[K][number];

/** How often a block is written, and how complex a selector is, before it is medium. */
const OFTEN = 3;
const COMPLEX = 10;

const priorityOf = (verify: boolean | undefined, medium: boolean): Priority => {
  if (verify === true) return 'verify';
  return medium ? 'medium' : 'low';
};

const at = ({ path, line }: { path: string; line: number }) => `${path}:${line}`;

function driftFinding(item: Item<'tokenDrift'>): Finding {
  const { path, value, token, verify } = item;
  const nearest =
    token === undefined ? '' : ` · nearest is ${token.name}, ${token.value}`;
  return {
    priority: priorityOf(verify, false),
    name: value,
    detail: `${at(item)}${nearest}`,
    count: 1,
    subjects: [`${value} (${at(item)}${nearest.replace(' · ', ', ')})`],
    path,
  };
}

const times = (n: number) => (n === 2 ? 'twice' : `${n} times`);

function blockFinding({ declarations, places, verify }: Item<'duplicateBlocks'>) {
  // The schema holds a block to one place at least.
  const [first] = places.map(at);
  const more = places.length === 1 ? '' : ` and ${places.length - 1} more`;
  const written = counted(declarations, 'declaration');
  return {
    priority: priorityOf(verify, places.length >= OFTEN),
    name: `${written}, ${times(places.length)}`,
    detail: `${first}${more}`,
    count: 1,
    subjects: [`the block of ${written} (${places.map(at).join(', ')})`],
  } satisfies Finding;
}

/** The selectors of one priority in one stylesheet: they are simplified together. */
function selectorFindings(selectors: StylingFindings['complexSelectors']): Finding[] {
  const sheets = new Map<string, Item<'complexSelectors'>[]>();
  for (const item of selectors) {
    const key = `${priorityOf(item.verify, item.complexity >= COMPLEX)} ${item.path}`;
    sheets.set(key, [...(sheets.get(key) ?? []), item]);
  }
  return [...sheets.values()]
    .map((sheet): Finding => {
      const { path, verify } = sheet[0]!;
      const top = Math.max(...sheet.map((s) => s.complexity));
      const lines = sheet.map((s) => s.line);
      return {
        priority: priorityOf(verify, top >= COMPLEX),
        name: path,
        detail: `${counted(sheet.length, 'selector')} · complexity ${sheet.length > 1 ? 'up to ' : ''}${top}`,
        count: sheet.length,
        subjects: [
          `${path} (${lines.length === 1 ? 'line' : 'lines'} ${lines.join(', ')})`,
        ],
        path,
      };
    })
    .sort((a, b) => b.count - a.count);
}

function importantFinding(item: Item<'important'>): Finding {
  const { path, properties, reducedMotion, verify } = item;
  const name = properties.join(', ');
  return {
    priority: priorityOf(verify === true || reducedMotion === true, false),
    name,
    detail: `${at(item)}${reducedMotion === true ? ' · under prefers-reduced-motion' : ''}`,
    count: properties.length,
    subjects: [`${name} (${at(item)})`],
    path,
  };
}

const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);

function classFinding(item: Item<'unusedClasses'>): Finding {
  const { name, path, builtIn } = item;
  const why = (file?: string) =>
    file === undefined ? 'no file names it' : `its name is built in ${file}`;
  return {
    priority: 'verify',
    name: `.${name}`,
    detail: `${at(item)} · ${why(builtIn && nameOf(builtIn))}`,
    count: 1,
    subjects: [`.${name} (${at(item)}, ${why(builtIn)})`],
    path,
  };
}

const FINDINGS: Readonly<Record<StylingKind, (found: StylingFindings) => Finding[]>> = {
  'token-drift': (found) => found.tokenDrift.map(driftFinding),
  'duplicate-blocks': (found) => found.duplicateBlocks.map(blockFinding),
  'complex-selectors': (found) => selectorFindings(found.complexSelectors),
  important: (found) => found.important.map(importantFinding),
  'unused-classes': (found) => found.unusedClasses.map(classFinding),
};

/** What each kind counts, one and many. */
const COUNTED: Readonly<Record<StylingKind, readonly [string, string]>> = {
  'token-drift': [
    'raw value where a design token exists',
    'raw values where a design token exists',
  ],
  'duplicate-blocks': [
    'block of declarations written more than once',
    'blocks of declarations written more than once',
  ],
  'complex-selectors': [
    "selector over fallow's complexity",
    "selectors over fallow's complexity",
  ],
  important: ['declaration that forces a win', 'declarations that force a win'],
  'unused-classes': ['class no file names whole', 'classes no file names whole'],
};

/** The points one of fallow's penalties takes; `null` where they were not recorded. */
const pointsOf = ({ penalties }: Styling, name: string) =>
  penalties?.find((p) => p.name === name)?.points ?? null;

const START = 'written three times or more';

function blocksLead(styling: Styling, { medium }: Split): string {
  if (medium === 0) return '';
  const points = pointsOf(styling, 'duplication') ?? 0;
  const most = (styling.penalties ?? []).every((p) => p.points <= points);
  const cost = points > 0 && most ? ': duplication is what costs the score most' : '';
  return ` Start with the ${medium} ${START}${cost}.`;
}

function selectorsLead(styling: Styling, { medium }: Split): string {
  const selectors = styling.findings?.complexSelectors ?? [];
  const perSheet = new Map<string, number>();
  for (const { path } of selectors.filter((s) => s.complexity >= COMPLEX)) {
    perSheet.set(path, (perSheet.get(path) ?? 0) + 1);
  }
  const most = Math.max(0, ...perSheet.values());
  const free = pointsOf(styling, 'structural') === 0;
  return [
    free ? ' They cost the score nothing today.' : '',
    // Worth saying only of a crowd: past half of them, and more than one.
    medium > 1 && most * 2 > medium
      ? ` ${most === medium ? `All ${medium}` : `${most} of the ${medium}`} most complex sit in one file.`
      : '',
  ].join('');
}

function importantLead({ findings }: Styling): string {
  const rules = findings?.important ?? [];
  if (rules.length === 0 || rules.some((r) => r.reducedMotion !== true)) return '';
  return rules.length === 1
    ? ' All in one rule that turns motion off for readers who ask for it.'
    : ' All in rules that turn motion off for readers who ask for it.';
}

function classesLead({ findings }: Styling): string {
  const classes = findings?.unusedClasses ?? [];
  const built = classes.filter((c) => c.builtIn !== undefined).length;
  if (built === 0) return ' Check each one before you delete its rule.';
  const which =
    built === classes.length
      ? 'Code builds the name of every one'
      : `Code builds the name of ${built}`;
  return ` ${which}, so check before you delete a rule.`;
}

function comesTo(kind: StylingKind, styling: Styling, split: Split): string {
  switch (kind) {
    case 'duplicate-blocks':
      return blocksLead(styling, split);
    case 'complex-selectors':
      return selectorsLead(styling, split);
    case 'important':
      return importantLead(styling);
    case 'unused-classes':
      return classesLead(styling);
    default:
      return '';
  }
}

const sheetsOf = (styling: Styling) =>
  new Set((styling.findings?.complexSelectors ?? []).map((s) => s.path)).size;

function kindLead(
  styling: Styling,
  kind: StylingKind,
  count: number,
  split: Split | null,
): string {
  const found = counted(count, ...COUNTED[kind]);
  if (split === null) return `${found}.`;
  const where =
    kind === 'complex-selectors' ? `, in ${counted(sheetsOf(styling), 'file')}` : '';
  return `${found}${where}.${comesTo(kind, styling, split)}`;
}

function pageLead(styling: Styling, count: number, split: Split | null): string {
  if (count === 0) return 'Nothing to tidy: the CSS keeps to the design tokens.';
  const findings = `${counted(count, 'finding')} across the repository.`;
  const often = (styling.findings?.duplicateBlocks ?? []).filter(
    (b) => b.verify !== true && b.places.length >= OFTEN,
  ).length;
  if (split === null || often === 0) return findings;
  const points = pointsOf(styling, 'duplication') ?? 0;
  const cost = points > 0 ? `: duplication costs the score ${points} points` : '';
  return `${findings} Start with the ${counted(often, 'block')} ${START}${cost}.`;
}

/**
 * The styling health of a measurement: its counts alone where it kept no paths, and
 * `null` where fallow had no CSS to score.
 */
export function stylingView({ health }: Pick<Measurement, 'health'>): StylingView | null {
  const { styling } = health;
  if (styling === undefined) return null;
  const { findings } = styling;
  return findingsView({
    pages: STYLING_PAGES,
    works: STYLING_WORK,
    counts: {
      'token-drift': styling.tokenDrift,
      'duplicate-blocks': styling.duplicateBlocks,
      'complex-selectors': styling.complexSelectors,
      important: styling.important,
      'unused-classes': styling.unusedClasses ?? null,
    },
    findings: findings === undefined ? null : (kind) => FINDINGS[kind](findings),
    kindLead: (kind, count, split) => kindLead(styling, kind, count, split),
    pageLead: (count, split) => pageLead(styling, count, split),
  });
}
