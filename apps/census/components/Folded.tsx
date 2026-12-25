import type { ReactNode } from 'react';

import type { Fold } from '@/lib/fold.ts';

/** A native fold: its control stays where it was pressed, and keeps the focus. */
export function Folded<Row>({
  fold,
  children,
}: {
  fold: Fold<Row> | null;
  children: (rows: readonly Row[]) => ReactNode;
}) {
  if (fold === null) return null;
  return (
    <details className="census-fold">
      <summary className="ds-btn ds-btn--secondary ds-btn--sm">
        <span className="census-fold__show">{fold.show}</span>
        <span className="census-fold__hide">{fold.hide}</span>
      </summary>
      {children(fold.rows)}
    </details>
  );
}
