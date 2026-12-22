/**
 * The SuperClaude prompts the dead code pages copy: one per finding, one for all of
 * a priority, and the card's one for boundaries nobody configured. What a finding
 * asks for follows from its kind and its priority (dead-code-view.ts): code nothing
 * uses is deleted, an export its own file uses only loses the keyword, and a file
 * that something may load by name is checked before anything is deleted.
 */
import type { DeadKind } from './dead-code-pages.ts';
import type { Measurement } from './measurement.ts';

export const PRIORITIES = ['high', 'medium', 'low', 'verify'] as const;
export type Priority = (typeof PRIORITIES)[number];

interface Work {
  /** The SuperClaude command and its flags, apart so that one finding's path fits between. */
  command: '/sc:cleanup' | '/sc:implement';
  flags: string;
  /** What to do, before the findings' names. */
  verb: string;
  /** What to check, and what each finding becomes. */
  then: string;
}

const CODE = '--type code --safe ';

const EXPORTS: Partial<Record<Priority, Work>> = {
  medium: {
    command: '/sc:cleanup',
    flags: CODE,
    verb: 'delete',
    then: 'nothing imports it and its own file does not use it; check that no script, config or framework uses it by name, then delete the code',
  },
  low: {
    command: '/sc:cleanup',
    flags: CODE,
    verb: 'stop exporting',
    then: 'nothing imports it from there; drop only the export and keep the code',
  },
  verify: {
    command: '/sc:cleanup',
    flags: `${CODE}--interactive `,
    verb: 'verify',
    then: 'nothing imports it, but a framework, a config or a script may load it by name; remove it only if nothing does',
  },
};

const WORK: Readonly<Record<DeadKind, Partial<Record<Priority, Work>>>> = {
  files: {
    medium: {
      command: '/sc:cleanup',
      flags: '--type files --safe ',
      verb: 'delete',
      then: 'nothing imports it and no tracked file names it; check that no framework loads it, then delete it',
    },
    verify: {
      command: '/sc:cleanup',
      flags: '--type files --safe --interactive ',
      verb: 'verify',
      then: "nothing imports it, but a script, a config, a glob or a framework may load it by name; if one does, declare it in the unused-code tool's config, as an entry in fallow's, so it stops being counted, and delete it only if nothing does",
    },
  },
  exports: EXPORTS,
  types: EXPORTS,
  'unlisted-dependencies': {
    high: {
      command: '/sc:implement',
      flags: '',
      verb: 'declare',
      then: 'it is imported and missing from package.json; add it to the package.json of the workspace that imports it, at the version the lockfile already resolves, or remove the import if it is not needed',
    },
  },
  cycles: {
    high: {
      command: '/sc:implement',
      flags: '',
      verb: 'break the import cycle',
      then: 'move what its files share into a module none of them imports back, without changing their behaviour',
    },
  },
};

const workOf = (kind: DeadKind, priority: Priority): Work => {
  const work = WORK[kind][priority];
  if (work === undefined) throw new Error(`no ${kind} finding is ${priority}`);
  return work;
};

/** The prompt for one finding; `path` is the command's target where it takes one. */
export function findingPrompt(
  kind: DeadKind,
  priority: Priority,
  { subject, path }: { subject: string; path?: string },
): string {
  const { command, flags, verb, then } = workOf(kind, priority);
  const target = path === undefined || command === '/sc:implement' ? '' : `${path} `;
  return `${command} ${target}${flags}${verb} ${subject}: ${then}`;
}

/** The prompt for every finding of one priority, listed one a line. */
export function priorityPrompt(
  kind: DeadKind,
  priority: Priority,
  subjects: readonly string[],
): string {
  const { command, flags, verb, then } = workOf(kind, priority);
  return [
    `${command} ${flags}${verb} each of these, one at a time: ${then}`,
    ...subjects.map((subject) => `- ${subject}`),
  ].join('\n');
}

/** The prompt for boundaries nobody configured; none where fallow, which checks them, did not run. */
export function boundariesPrompt({ fallow }: Measurement['tools']): string | undefined {
  if (fallow === undefined) return undefined;
  return `/sc:implement propose the architecture boundaries for fallow to check: zones for the workspaces and folders that already exist and rules for which may import which, under boundaries in the fallow config; read what they catch with npx -y fallow@${fallow} architecture --boundaries, then stop for owner review before changing any import`;
}
