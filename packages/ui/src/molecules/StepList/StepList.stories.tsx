import type { Meta, StoryObj } from '@storybook/react';
import type { CSSProperties } from 'react';

import { StepList } from './StepList';

const meta: Meta<typeof StepList> = {
  title: 'Molecules/StepList',
  component: StepList,
};

export default meta;

/** The box an absent render is shot in. `#storybook-root` already spans the
 *  viewport but has no height when the story leaves no ink, so this frame lends it
 *  one — a minimum, never a fixed height, so anything that does start rendering
 *  grows the shot instead of being cropped out of it. */
const ABSENCE_FRAME = { minBlockSize: 'var(--space-8)' };

type Story = StoryObj<typeof StepList>;

/**
 * The state the manual actually renders, and the one the board draws: a run per
 * act, with each conjunction inside the run it continues. The `And` here sits
 * under `Then`, so it reads as another thing you see rather than another thing
 * you do — which is the entire argument for carrying the meanings.
 */
export const Scenario: Story = {
  args: {
    steps: [
      { keyword: 'When', meaning: 'Action', text: 'I visit the console' },
      {
        keyword: 'Then',
        meaning: 'Outcome',
        text: 'I see each screenshot set with its branch, story count and size',
      },
      {
        keyword: 'And',
        meaning: 'Conjunction',
        text: 'a set captured from a dirty tree is marked as dirty',
      },
    ],
  },
};

// No story for the untyped fallback, deliberately. It renders — the same steps in
// the same order, as a plain numbered list — and StepList.test.tsx covers it. But
// a molecule costs two baselines per story and the plan budgets two here, so a
// second captured story would double that, while skipping it would put a
// capturable state into a contract whose every entry means "cannot be captured".
// Neither is worth a prop permutation nothing renders today.

// The edge case StepList.test.tsx pins: no steps renders nothing at all, not an
// empty list. Shot inside the absence frame, so the baseline is an empty box —
// an empty <ol> with its margins would change it.
export const Empty: Story = {
  tags: ['visual-diff:absent'],
  args: { steps: [] },
  decorators: [
    (Story) => (
      <div style={ABSENCE_FRAME}>
        <Story />
      </div>
    ),
  ],
};

/**
 * The range a tour step shows: steps 2 to 3 sit on a band behind a 4 px rule,
 * and step 1 keeps its place, dimmed, on the plain 2 px border rule. The
 * thickness and the band carry the mark, so it survives dark mode, where the
 * run colours are both greens.
 */
export const StepRange: Story = {
  args: {
    ...Scenario.args,
    range: { first: 2, last: 3 },
  },
};

// The slot's sample content, as the board draws it: rules and the type scale
// only. Story-local on purpose — StepList never imports a table, the caller
// fills the slot, and the Table organism's cell padding is a console list's,
// not a step's.
const CELL: CSSProperties = {
  padding: 'calc(var(--space-3) / 2) 0',
  borderBottom: '1px solid var(--color-border)',
  textAlign: 'left',
  fontWeight: 'inherit',
};
const SAMPLE_TABLE: CSSProperties = {
  width: '100%',
  tableLayout: 'fixed',
  borderCollapse: 'collapse',
  fontSize: 'var(--text-sm)',
  lineHeight: 'var(--leading-normal)',
};
const HEADER: CSSProperties = {
  fontWeight: 'var(--weight-bold)',
  color: 'var(--color-text-muted)',
};
const BODY: CSSProperties = { fontFamily: 'var(--font-mono)' };

const SETS = [
  ['main-2026-08-24', 'feat/links', '154'],
  ['main-2026-08-17', 'main', '106'],
] as const;

function SetsTable() {
  return (
    <table style={SAMPLE_TABLE}>
      <colgroup>
        <col />
        <col />
        <col style={{ width: 'calc(var(--space-12) * 2)' }} />
      </colgroup>
      <thead style={HEADER}>
        <tr>
          {['label', 'branch', 'stories'].map((name) => (
            <th key={name} scope="col" style={CELL}>
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody style={BODY}>
        {SETS.map((row) => (
          <tr key={row[0]}>
            {row.map((cell) => (
              <td key={cell} style={CELL}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * A step that carries data: the table sits in the step's slot, under its line,
 * its first row the header. Sample text — no published scenario carries a table
 * yet.
 */
export const WithATable: Story = {
  args: {
    steps: [
      {
        keyword: 'Given',
        meaning: 'Context',
        text: 'these screenshot sets',
        slot: <SetsTable />,
      },
      { keyword: 'When', meaning: 'Action', text: 'I visit the console' },
      {
        keyword: 'Then',
        meaning: 'Outcome',
        text: 'I see each screenshot set with its branch, story count and size',
      },
    ],
  },
};
