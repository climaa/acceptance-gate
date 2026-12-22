/**
 * The dead code pages as plain data: each finding with its priority, its place and
 * the prompt it copies. fallow gives every one the same severity, so the priority is
 * decided here, and only here, from the facts the measurement keeps
 * (collect/dead-code.ts):
 *
 * - high: an unlisted dependency or an import cycle;
 * - medium: code nothing uses, its own file included, and a file nothing names;
 * - low: an export its own file still uses, or a re-export: the code stays;
 * - to verify: a file its whole folder shares the fate of, or another file names, and
 *   an export whose use could not be read, a default one above all, which is what a
 *   framework loads.
 */
import {
  DEAD_KIND_NAME,
  DEAD_KINDS,
  type DeadKind,
  deadKindHref,
} from './dead-code-pages.ts';
import {
  findingPrompt,
  PRIORITIES,
  type Priority,
  priorityPrompt,
} from './dead-code-prompt.ts';
import type { DeadCode, Measurement } from './measurement.ts';
import { counted } from './words.ts';

/** How many findings each priority holds. */
export type Split = Readonly<Record<Priority, number>>;

/** One row of a kind's page: a finding, or the files of one folder together. */
export interface DeadItem {
  name: string;
  /** Under or beside the name: where it is, or why it is in doubt. */
  detail: string;
  /** The findings it stands for: more than one for a folder. */
  count: number;
  prompt: string;
}

export interface DeadGroup {
  priority: Priority;
  count: number;
  items: DeadItem[];
  /** For every finding of the group. */
  prompt: string;
}

export interface DeadKindView {
  kind: DeadKind;
  title: string;
  /** `null` where no tool of the measurement counts this kind, as in Python alone. */
  count: number | null;
  lead: string;
  /** `null` where the measurement keeps the count and not the paths. */
  split: Split | null;
  /** One per priority that has findings, highest first. */
  groups: DeadGroup[];
}

/** A kind's row on the card and on the parent page. */
export interface DeadKindRow {
  kind: DeadKind;
  title: string;
  count: number;
  /** `3 medium · 60 low`, or `null` where the paths were not kept. */
  split: string | null;
  /** Its page; none where it would list nothing. */
  href?: string;
}

export interface DeadCodeView {
  lead: string;
  split: Split | null;
  /** The kinds measured, by most findings; ties in the card's order. */
  rows: DeadKindRow[];
  kinds: Record<DeadKind, DeadKindView>;
}

export const PRIORITY_LABEL: Readonly<Record<Priority, string>> = {
  high: 'high',
  medium: 'medium',
  low: 'low',
  verify: 'to verify',
};

export const PRIORITY_MEANING: Readonly<Record<Priority, string>> = {
  high: 'Can break an install, a build or a run.',
  medium: 'Dead code: nothing uses it, its own file included.',
  low: 'The code stays. Only its export is surplus.',
  verify: 'Probably loaded by name, by a glob or by a framework.',
};

/** A finding before its prompt: what the prompt calls it, and the path it names. */
interface Finding extends Omit<DeadItem, 'prompt'> {
  priority: Priority;
  subjects: string[];
  path?: string;
}

type DeadFile = DeadCode['files'][number];
type DeadExport = DeadCode['exports'][number];

function exportPriority({ reExport, usedInFile }: DeadExport): Priority {
  if (reExport === true || usedInFile === true) return 'low';
  return usedInFile === false ? 'medium' : 'verify';
}

const exportFinding = (item: DeadExport): Finding => {
  const detail = `${item.path}:${item.line}`;
  return {
    priority: exportPriority(item),
    name: item.name,
    detail,
    count: 1,
    subjects: [`${item.name} (${detail})`],
    path: item.path,
  };
};

const folderOf = (path: string) => path.slice(0, path.lastIndexOf('/') + 1);
const globOf = (path: string) => `${folderOf(path)}*${/\.[^./]+$/.exec(path)?.[0] ?? ''}`;

/** Why the files of one folder are in doubt. */
function doubt(files: readonly DeadFile[], unused: ReadonlySet<string>): string {
  const namers = [
    ...new Set(files.flatMap((f) => (f.namedIn === undefined ? [] : [f.namedIn]))),
  ];
  // A folder nothing imports is a glob's, unless every file of it is named somewhere.
  if (files.some((f) => f.namedIn === undefined)) {
    return 'the whole folder, so a glob probably loads it';
  }
  const more = namers.length === 1 ? '' : ` and ${namers.length - 1} more`;
  return namers.every((namer) => unused.has(namer))
    ? `named only in ${namers[0]}${more}, unused as well`
    : `named in ${namers[0]}${more}`;
}

/** The files to verify, one row a folder: they share their reason, and their answer. */
function doubtfulFiles(files: readonly DeadFile[], unused: ReadonlySet<string>) {
  const folders = new Map<string, DeadFile[]>();
  for (const file of files) {
    const glob = globOf(file.path);
    folders.set(glob, [...(folders.get(glob) ?? []), file]);
  }
  return [...folders]
    .map(([glob, group]): Finding => {
      const name = group.length === 1 ? group[0]!.path : glob;
      const whole = group.length > 1 && group.every((f) => f.wholeFolder === true);
      return {
        priority: 'verify',
        name,
        detail: `${counted(group.length, 'file')} · ${doubt(group, unused)}`,
        count: group.length,
        // A folder only partly unused is listed by path: its glob names live files too.
        subjects: whole
          ? [`${glob} (${counted(group.length, 'file')})`]
          : group.map((f) => f.path),
        ...(whole || group.length === 1 ? { path: name } : {}),
      };
    })
    .sort((a, b) => b.count - a.count);
}

function fileFindings(files: readonly DeadFile[]): Finding[] {
  const inDoubt = (f: DeadFile) => f.wholeFolder === true || f.namedIn !== undefined;
  const loose = files.filter((f) => !inDoubt(f));
  return [
    ...loose.map(({ path }): Finding => ({
      priority: 'medium',
      name: path,
      detail: 'no tracked file names it',
      count: 1,
      subjects: [path],
      path,
    })),
    ...doubtfulFiles(files.filter(inDoubt), new Set(files.map((f) => f.path))),
  ];
}

function dependencyFinding({
  name,
  importedFrom,
}: DeadCode['unlistedDeps'][number]): Finding {
  const at = importedFrom.map(({ path, line }) => `${path}:${line}`);
  const [first = 'package.json'] = at;
  return {
    priority: 'high',
    name,
    detail: at.length > 1 ? `${first} and ${at.length - 1} more` : first,
    count: 1,
    subjects: [`${name} (${at.join(', ')})`],
  };
}

function cycleFinding({ files }: DeadCode['cycles'][number]): Finding {
  // The schema holds a cycle to one file at least.
  const first = files[0]!;
  const loop = [...files, first].join(' → ');
  return {
    priority: 'high',
    name: first,
    detail: loop,
    count: 1,
    subjects: [loop],
  };
}

const FINDINGS: Readonly<Record<DeadKind, (dead: DeadCode) => Finding[]>> = {
  files: (dead) => fileFindings(dead.files),
  exports: (dead) => dead.exports.map(exportFinding),
  types: (dead) => dead.types.map(exportFinding),
  'unlisted-dependencies': (dead) => dead.unlistedDeps.map(dependencyFinding),
  cycles: (dead) => dead.cycles.map(cycleFinding),
};

const sum = (rows: readonly { count: number | null }[]) =>
  rows.reduce((total, row) => total + (row.count ?? 0), 0);

function groupsOf(kind: DeadKind, findings: readonly Finding[]): DeadGroup[] {
  return PRIORITIES.map((priority) => ({
    priority,
    of: findings.filter((f) => f.priority === priority),
  }))
    .filter(({ of }) => of.length > 0)
    .map(({ priority, of }) => ({
      priority,
      count: sum(of),
      items: of.map(({ name, detail, count, subjects, path }) => ({
        name,
        detail,
        count,
        prompt: findingPrompt(kind, priority, { subject: subjects.join(', '), path }),
      })),
      prompt: priorityPrompt(
        kind,
        priority,
        of.flatMap((f) => f.subjects),
      ),
    }));
}

function splitOf(groups: readonly DeadGroup[]): Split {
  const of = (priority: Priority) =>
    sum(groups.filter((group) => group.priority === priority));
  return {
    high: of('high'),
    medium: of('medium'),
    low: of('low'),
    verify: of('verify'),
  };
}

/** `3 medium · 60 low`: the priorities that have findings. */
export const splitWords = (split: Split): string =>
  PRIORITIES.filter((priority) => split[priority] > 0)
    .map((priority) => `${split[priority]} ${PRIORITY_LABEL[priority]}`)
    .join(' · ');

/** What each kind counts, one and many. */
const COUNTED: Readonly<Record<DeadKind, readonly [string, string]>> = {
  files: ['file nothing imports', 'files nothing imports'],
  exports: ['export nothing imports', 'exports nothing imports'],
  types: ['exported type nothing references', 'exported types nothing references'],
  'unlisted-dependencies': [
    'package imported and missing from package.json',
    'packages imported and missing from package.json',
  ],
  cycles: ['import cycle between modules', 'import cycles between modules'],
};

/** What the findings of a kind come to, after their count. */
function comesTo(kind: DeadKind, count: number, { medium, low }: Split): string {
  if (kind === 'files') {
    return medium === 0
      ? ' None is safe to delete yet.'
      : ` Start with the ${medium} no other file names.`;
  }
  if (low === 0) return '';
  const where = low === count ? (low === 1 ? 'In it' : 'In all of them') : `In ${low}`;
  return ` ${where} the code stays and only the export goes.`;
}

const kindLead = (kind: DeadKind, count: number | null, split: Split | null): string => {
  if (count === null) return 'Not measured: no tool of this measurement reads it.';
  if (count === 0) return `No ${DEAD_KIND_NAME[kind].title.toLowerCase()}.`;
  const found = `${counted(count, ...COUNTED[kind])}.`;
  return split === null ? found : `${found}${comesTo(kind, count, split)}`;
};

function pageLead(count: number, split: Split | null): string {
  if (count === 0) return 'Nothing unused, and every import is declared.';
  const findings = `${counted(count, 'finding')} across the repository.`;
  if (split === null) return findings;
  if (split.high > 0) {
    return `${findings} Start with the ${split.high} that can break an install, a build or a run.`;
  }
  return split.medium > 0
    ? `${findings} Start with the ${split.medium} that nothing uses.`
    : findings;
}

const counts = ({ dead }: Measurement['health']): Record<DeadKind, number | null> => ({
  files: dead.files,
  exports: dead.exports,
  types: dead.types ?? null,
  'unlisted-dependencies': dead.unlistedDeps ?? null,
  cycles: dead.cycles ?? null,
});

function kindView(kind: DeadKind, count: number | null, dead?: DeadCode): DeadKindView {
  const groups = dead === undefined ? [] : groupsOf(kind, FINDINGS[kind](dead));
  const split = dead === undefined ? null : splitOf(groups);
  return {
    kind,
    title: DEAD_KIND_NAME[kind].title,
    count,
    lead: kindLead(kind, count, split),
    split,
    groups,
  };
}

const rowsOf = ({ kind, title, count, split }: DeadKindView): DeadKindRow[] =>
  count === null
    ? []
    : [
        {
          kind,
          title,
          count,
          split: split === null ? null : splitWords(split),
          ...(split === null || count === 0 ? {} : { href: deadKindHref(kind) }),
        },
      ];

/** The dead code of a measurement; its counts alone where it kept no paths. */
export function deadCodeView({ health }: Pick<Measurement, 'health'>): DeadCodeView {
  const found = counts(health);
  const views = DEAD_KINDS.map((kind) => kindView(kind, found[kind], health.deadCode));
  const split =
    health.deadCode === undefined ? null : splitOf(views.flatMap((v) => v.groups));
  return {
    lead: pageLead(sum(views), split),
    split,
    rows: views.flatMap(rowsOf).sort((a, b) => b.count - a.count),
    kinds: Object.fromEntries(views.map((v) => [v.kind, v])) as DeadCodeView['kinds'],
  };
}

/** A list longer than this folds to its first rows: a fold that hides two is not worth a click. */
const FOLDS_PAST = 10;
const FOLDED_ROWS = 5;

/** The rows a list shows before it is opened, and how many the fold hides. */
export function foldItems<T>(items: readonly T[], expanded: boolean) {
  const shown =
    expanded || items.length <= FOLDS_PAST ? [...items] : items.slice(0, FOLDED_ROWS);
  return { shown, more: items.length - shown.length };
}
