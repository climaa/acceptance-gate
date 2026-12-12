import type { ManualStep } from '@gate/manual-kit';
import { Table, type StepListItem } from '@gate/ui';

/**
 * A scenario's parsed steps as the items `StepList` draws, the one mapping both
 * the reference pages and the tour page render through.
 *
 * A step that carries a DataTable gets it as a `Table` in the step's slot, under
 * its line — `StepList` imports no table and leaves the slot to its caller. The
 * parser has already read the first row as the header and refused a table of one
 * row, so here a table is always a header over at least one row. The table is
 * named by its step's line: two tables on one page are then told apart by role
 * and name, as `Table` asks.
 *
 * A step with no table gets no `slot` key, so it renders the same markup it did
 * before any step could carry one.
 */
export function toStepItems(steps: readonly ManualStep[]): StepListItem[] {
  return steps.map((step) => {
    const item: StepListItem = {
      keyword: step.keyword,
      meaning: step.keywordType,
      text: step.text,
    };

    if (!step.table) return item;

    return {
      ...item,
      slot: (
        <Table
          label={`${step.keyword} ${step.text}`}
          columns={step.table.header.map((header) => ({ header }))}
          rows={step.table.rows.map((cells, index) => ({ key: String(index), cells }))}
        />
      ),
    };
  });
}
