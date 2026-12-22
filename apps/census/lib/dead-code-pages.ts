/**
 * The dead code pages' addresses and names: Health's second level, one page over
 * the five kinds and one per kind under it. The frame reads these in the browser,
 * so nothing here knows a finding.
 *
 *     /dimension/health/dead-code          every kind
 *     /dimension/health/dead-code/exports  one kind
 */
import { dimensionHref } from './filter.ts';

export const DEAD_KINDS = [
  'files',
  'exports',
  'types',
  'unlisted-dependencies',
  'cycles',
] as const;

export type DeadKind = (typeof DEAD_KINDS)[number];

/** Each kind's title, and the shorter crumb a phone's top bar has room for. */
export const DEAD_KIND_NAME: Readonly<
  Record<DeadKind, { title: string; crumb: string }>
> = {
  files: { title: 'Unused files', crumb: 'Files' },
  exports: { title: 'Unused exports', crumb: 'Exports' },
  types: { title: 'Unused types', crumb: 'Types' },
  'unlisted-dependencies': { title: 'Unlisted dependencies', crumb: 'Dependencies' },
  cycles: { title: 'Circular dependencies', crumb: 'Cycles' },
};

export const DEAD_CODE_TITLE = 'Dead code';
export const DEAD_CODE_HREF = `${dimensionHref('health')}/dead-code`;

/** A kind's own page. */
export const deadKindHref = (kind: DeadKind) => `${DEAD_CODE_HREF}/${kind}`;

/** The kind a segment names, or `null` for one that names none. */
export const deadKindOf = (segment: string): DeadKind | null =>
  DEAD_KINDS.find((kind) => kind === segment) ?? null;

/** The dead code page at `pathname`, with its kind where it has one; `null` elsewhere. */
export function deadPageAt(pathname: string): { kind: DeadKind | null } | null {
  if (pathname === DEAD_CODE_HREF) return { kind: null };
  if (!pathname.startsWith(`${DEAD_CODE_HREF}/`)) return null;
  const kind = deadKindOf(pathname.slice(DEAD_CODE_HREF.length + 1));
  return kind === null ? null : { kind };
}
