/**
 * What the pages under a Health card share, whatever they list: findings by
 * priority, one view per kind and one over them all, and the SuperClaude prompt each
 * finding and each priority copies. What a finding is and how much it matters is
 * its own view's (dead-code-view.ts, styling-view.ts).
 */
import type { KindPages } from './kind-pages.ts';

export const PRIORITIES = ['high', 'medium', 'low', 'verify'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const PRIORITY_LABEL: Readonly<Record<Priority, string>> = {
  high: 'high',
  medium: 'medium',
  low: 'low',
  verify: 'to verify',
};

/** How many findings each priority holds. */
export type Split = Readonly<Record<Priority, number>>;

/** What a prompt asks for, for one kind at one priority. */
export interface Work {
  /** The SuperClaude command and its flags, apart so that one finding's path fits between. */
  command: '/sc:cleanup' | '/sc:implement' | '/sc:improve';
  flags: string;
  /** What to do, before the findings' names. */
  verb: string;
  /** What to check, and what each finding becomes. */
  then: string;
}

export type WorkOf<K extends string> = Readonly<
  Record<K, Partial<Record<Priority, Work>>>
>;

function workOf<K extends string>(works: WorkOf<K>, kind: K, priority: Priority): Work {
  const work = works[kind][priority];
  if (work === undefined) throw new Error(`no ${kind} finding is ${priority}`);
  return work;
}

/** The prompt for one finding; `path` is the command's target where it takes one. */
export function findingPrompt<K extends string>(
  works: WorkOf<K>,
  kind: K,
  priority: Priority,
  { subject, path }: { subject: string; path?: string },
): string {
  const { command, flags, verb, then } = workOf(works, kind, priority);
  const target = path === undefined || command === '/sc:implement' ? '' : `${path} `;
  return `${command} ${target}${flags}${verb} ${subject}: ${then}`;
}

/** The prompt for every finding of one priority, listed one a line. */
export function priorityPrompt<K extends string>(
  works: WorkOf<K>,
  kind: K,
  priority: Priority,
  subjects: readonly string[],
): string {
  const { command, flags, verb, then } = workOf(works, kind, priority);
  return [
    `${command} ${flags}${verb} each of these, one at a time: ${then}`,
    ...subjects.map((subject) => `- ${subject}`),
  ].join('\n');
}

/** One row of a kind's page: a finding, or several that share their place. */
export interface FindingItem {
  name: string;
  /** Under or beside the name: where it is, or why it is in doubt. */
  detail: string;
  /** The findings it stands for: more than one for a folder or a stylesheet. */
  count: number;
  prompt: string;
}

/** A finding before its prompt: what the prompt calls it, and the path it names. */
export interface Finding extends Omit<FindingItem, 'prompt'> {
  priority: Priority;
  subjects: string[];
  path?: string;
}

export interface FindingGroup {
  priority: Priority;
  count: number;
  items: FindingItem[];
  /** For every finding of the group. */
  prompt: string;
}

export interface KindView<K extends string = string> {
  kind: K;
  title: string;
  /** `null` where no tool of the measurement counts this kind, as in Python alone. */
  count: number | null;
  lead: string;
  /** `null` where the measurement keeps the count and not the paths. */
  split: Split | null;
  /** One per priority that has findings, highest first. */
  groups: FindingGroup[];
}

/** A kind's row on the card and on the parent page. */
export interface KindRow<K extends string = string> {
  kind: K;
  title: string;
  count: number;
  /** `3 medium · 60 low`, or `null` where the paths were not kept. */
  split: string | null;
  /** Its page; none where it would list nothing. */
  href?: string;
}

export interface FindingsView<K extends string = string> {
  lead: string;
  split: Split | null;
  /** The kinds measured, by most findings; ties in the card's order. */
  rows: KindRow<K>[];
  kinds: Record<K, KindView<K>>;
}

const sum = (rows: readonly { count: number | null }[]) =>
  rows.reduce((total, row) => total + (row.count ?? 0), 0);

function groupsOf<K extends string>(
  works: WorkOf<K>,
  kind: K,
  findings: readonly Finding[],
): FindingGroup[] {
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
        prompt: findingPrompt(works, kind, priority, {
          subject: subjects.join(', '),
          path,
        }),
      })),
      prompt: priorityPrompt(
        works,
        kind,
        priority,
        of.flatMap((f) => f.subjects),
      ),
    }));
}

function splitOf(groups: readonly FindingGroup[]): Split {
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

/** What a card's findings are, for `findingsView` to lay out. */
export interface FindingsOf<K extends string> {
  pages: KindPages<K>;
  works: WorkOf<K>;
  /** `null` for a kind nothing measured. */
  counts: Readonly<Record<K, number | null>>;
  /** Each kind's findings; `null` where the measurement kept the counts alone. */
  findings: ((kind: K) => readonly Finding[]) | null;
  /** A kind's sentence, for one with findings. */
  kindLead: (kind: K, count: number, split: Split | null) => string;
  pageLead: (count: number, split: Split | null) => string;
}

function leadOf<K extends string>(
  { pages, kindLead }: FindingsOf<K>,
  kind: K,
  count: number | null,
  split: Split | null,
): string {
  if (count === null) return 'Not measured: no tool of this measurement reads it.';
  if (count > 0) return kindLead(kind, count, split);
  const { title } = pages.names[kind];
  return `No ${title.toLowerCase()}.`;
}

function kindView<K extends string>(of: FindingsOf<K>, kind: K): KindView<K> {
  const count = of.counts[kind];
  const groups = of.findings === null ? [] : groupsOf(of.works, kind, of.findings(kind));
  const split = of.findings === null ? null : splitOf(groups);
  return {
    kind,
    title: of.pages.names[kind].title,
    count,
    lead: leadOf(of, kind, count, split),
    split,
    groups,
  };
}

/** The pages under one card, as plain data. */
export function findingsView<K extends string>(of: FindingsOf<K>): FindingsView<K> {
  const views = of.pages.kinds.map((kind) => kindView(of, kind));
  const split = of.findings === null ? null : splitOf(views.flatMap((v) => v.groups));
  const rowOf = ({ kind, title, count, split: parts }: KindView<K>): KindRow<K>[] =>
    count === null
      ? []
      : [
          {
            kind,
            title,
            count,
            split: parts === null ? null : splitWords(parts),
            ...(parts === null || count === 0 ? {} : { href: of.pages.hrefOf(kind) }),
          },
        ];
  return {
    lead: of.pageLead(sum(views), split),
    split,
    rows: views.flatMap(rowOf).sort((a, b) => b.count - a.count),
    kinds: Object.fromEntries(views.map((v) => [v.kind, v])) as Record<K, KindView<K>>,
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
