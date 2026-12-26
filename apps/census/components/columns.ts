/* The tile's column widths, shared by the server's tables and the Visual ones the
   browser filters. A plain module: a value exported from a 'use client' file
   reaches a server component as a reference, not as its string. */

/** 136px: Lines and Covered, and a component's tier. */
export const FIGURE = 'calc(var(--space-16) * 2 + var(--space-2))';

/** 120px: the coverage pill. */
export const PILL = 'calc(var(--space-16) + var(--space-12) + var(--space-2))';

/** 88px: one ✓ or ✕. */
export const MARK = 'calc(var(--space-16) + var(--space-4) + var(--space-2))';

/** 240px: the links a row opens. */
export const OPEN = 'calc(var(--space-16) * 3 + var(--space-12))';

/**
 * A column's width, which `app/styles/half-window.css` may narrow: a `<col>` takes
 * its length inline, where a stylesheet reaches it only through a property.
 */
export function narrowable(column: string, width: string): string {
  return `var(--census-col-${column}, ${width})`;
}
