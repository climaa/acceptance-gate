/** What a shift's row and a paint's row both draw. */
import type { Band } from '../layout-shift.ts';
import type { ShiftBadge } from './types.ts';

export const BAND: Record<Band, ShiftBadge> = {
  good: { label: 'good', tone: 'success' },
  'needs-work': { label: 'needs work', tone: 'warning' },
  poor: { label: 'poor', tone: 'danger' },
};

/** `main>div.a>p.b` → `… >div.a>p.b`: the last two parts, enough to know it by. */
export function shortSelector(full: string): string {
  const parts = full.split('>');
  return parts.length < 3 ? full : `… >${parts.slice(-2).join('>')}`;
}
