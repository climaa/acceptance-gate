import { ABSENT_TAG, SKIP_TAG } from '@gate/visual-diff/policy';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { StepList } from './StepList';
import * as stepListStories from './StepList.stories';

// `globals` is off in vitest.config.ts, so Testing Library registers no automatic
// cleanup — without this every render stacks in the same document and the queries
// below match the previous test's DOM.
afterEach(cleanup);

const SCENARIO = [
  { keyword: 'When', meaning: 'Action', text: 'I visit the console' },
  { keyword: 'Then', meaning: 'Outcome', text: 'I see each set' },
  { keyword: 'And', meaning: 'Conjunction', text: 'a dirty set is marked' },
] as const;

describe('StepList', () => {
  it('renders a semantic ordered list, one item per step, in order', () => {
    render(<StepList steps={[...SCENARIO]} />);

    const list = screen.getByRole('list');
    const items = screen.getAllByRole('listitem');

    expect(list.tagName).toBe('OL');
    expect(items.map((item) => item.textContent?.trim())).toEqual([
      'When I visit the console',
      'Then I see each set',
      'And a dirty set is marked',
    ]);
  });

  it('renders nothing at all for no steps', () => {
    const { container } = render(<StepList steps={[]} />);

    expect(container.firstChild).toBeNull();
  });

  it('repeats a step that legitimately appears twice', () => {
    // Position, not text, is a step's identity — the console's "The selected job
    // tab is a link" opens two of its cycles with the same words.
    render(
      <StepList
        steps={[
          { keyword: 'When', text: 'I visit the console' },
          { keyword: 'Then', text: 'the tab is selected' },
          { keyword: 'When', text: 'I visit the console' },
        ]}
      />,
    );

    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });
});

describe('runs', () => {
  it('gives a conjunction the run of the step it continues', () => {
    render(<StepList steps={[...SCENARIO]} />);

    const runs = screen.getAllByRole('listitem').map((item) => item.dataset.run);

    // The whole point: the trailing `And` is an outcome, not an action.
    expect(runs).toEqual(['action', 'outcome', 'outcome']);
  });

  it('carries a run across several conjunctions', () => {
    render(
      <StepList
        steps={[
          { keyword: 'When', meaning: 'Action', text: 'I visit' },
          { keyword: 'And', meaning: 'Conjunction', text: 'I choose two sets' },
          { keyword: 'And', meaning: 'Conjunction', text: 'I switch tab' },
          { keyword: 'Then', meaning: 'Outcome', text: 'the form is set' },
        ]}
      />,
    );

    const runs = screen.getAllByRole('listitem').map((item) => item.dataset.run);

    expect(runs).toEqual(['action', 'action', 'action', 'outcome']);
  });

  it('leaves a leading conjunction in no run, having nothing to continue', () => {
    render(
      <StepList
        steps={[
          { keyword: 'And', meaning: 'Conjunction', text: 'something first' },
          { keyword: 'Then', meaning: 'Outcome', text: 'a result' },
        ]}
      />,
    );

    const runs = screen.getAllByRole('listitem').map((item) => item.dataset.run);

    expect(runs).toEqual([undefined, 'outcome']);
  });

  it('starts no run for a meaning it has no rule for', () => {
    render(
      <StepList
        steps={[{ keyword: '*', meaning: 'Unknown', text: 'something happens' }]}
      />,
    );

    expect(screen.getByRole('listitem').dataset.run).toBeUndefined();
  });

  // The case the all-typed and none-typed tests both miss, and the one that was
  // wrong: a step with no meaning inherited the run above it, so an outcome read
  // as a continuation of the act.
  it('starts no run for a step whose meaning the caller did not supply', () => {
    render(
      <StepList
        steps={[
          { keyword: 'When', meaning: 'Action', text: 'an act' },
          { keyword: 'Then', text: 'an outcome, meaning omitted' },
        ]}
      />,
    );

    const runs = screen.getAllByRole('listitem').map((item) => item.dataset.run);

    expect(runs).toEqual(['action', undefined]);
  });

  it('breaks a run on a step it has no rule for', () => {
    render(
      <StepList
        steps={[
          { keyword: 'When', meaning: 'Action', text: 'an act' },
          { keyword: '*', meaning: 'Unknown', text: 'something' },
          { keyword: 'And', meaning: 'Conjunction', text: 'and something else' },
        ]}
      />,
    );

    const runs = screen.getAllByRole('listitem').map((item) => item.dataset.run);

    // The conjunction continues the Unknown, which is itself in no run — it does
    // not reach back past it to the action.
    expect(runs).toEqual(['action', undefined, undefined]);
  });

  it('assigns no runs at all when no step carries a meaning', () => {
    render(
      <StepList
        steps={[
          { keyword: 'Given', text: 'a precondition' },
          { keyword: 'When', text: 'an act' },
        ]}
      />,
    );

    const runs = screen.getAllByRole('listitem').map((item) => item.dataset.run);

    expect(runs).toEqual([undefined, undefined]);
  });
});

describe('stories', () => {
  it('skips no story — the empty state is shot inside an absence frame', () => {
    const skipping = Object.entries(stepListStories).filter(([, story]) =>
      (story as { tags?: readonly string[] })?.tags?.includes(SKIP_TAG),
    );

    expect(skipping).toEqual([]);
  });

  it('declares the absence-framed story, and only it, as drawing nothing', () => {
    // The tag lets its empty token ledger stand as the answer instead of a warning;
    // on a story that draws, it would hide a walk that looked in the wrong place.
    const absent = Object.entries(stepListStories)
      .filter(([, story]) =>
        (story as { tags?: readonly string[] })?.tags?.includes(ABSENT_TAG),
      )
      .map(([name]) => name);

    expect(absent).toEqual(['Empty']);
  });
});

describe('run boundaries', () => {
  it('marks the first step of every run, and only those', () => {
    render(
      <StepList
        steps={[
          { keyword: 'When', meaning: 'Action', text: 'an act' },
          { keyword: 'And', meaning: 'Conjunction', text: 'another act' },
          { keyword: 'Then', meaning: 'Outcome', text: 'an outcome' },
          { keyword: 'And', meaning: 'Conjunction', text: 'another outcome' },
        ]}
      />,
    );

    // Drawn as a break in the rule, because hue cannot carry it: in the dark
    // palette both run colours are greens.
    const starts = screen
      .getAllByRole('listitem')
      .map((item) => item.dataset.runStart !== undefined);

    expect(starts).toEqual([true, false, true, false]);
  });
});

describe('range', () => {
  const FOUR = [
    { keyword: 'Given', meaning: 'Context', text: 'a set' },
    { keyword: 'When', meaning: 'Action', text: 'I visit the console' },
    { keyword: 'Then', meaning: 'Outcome', text: 'I see each set' },
    { keyword: 'And', meaning: 'Conjunction', text: 'a dirty set is marked' },
  ] as const;

  it('marks each step inside or outside the range, counted as the list numbers them', () => {
    // Arrange
    render(<StepList steps={[...FOUR]} range={{ first: 2, last: 3 }} />);

    // Act
    const marks = screen.getAllByRole('listitem').map((item) => item.dataset.range);

    // Assert
    expect(marks).toEqual(['outside', 'inside', 'inside', 'outside']);
  });

  it('says a step is outside in words, so the mark does not rest on colour alone', () => {
    // Arrange
    render(<StepList steps={[...FOUR]} range={{ first: 2, last: 3 }} />);

    // Act
    const items = screen.getAllByRole('listitem');

    // Assert
    expect(items[0]?.textContent).toContain('outside the marked steps');
    expect(items[1]?.textContent).not.toContain('outside the marked steps');
    expect(items[3]?.textContent).toContain('outside the marked steps');
  });

  it('marks no step when no range is given', () => {
    // Arrange
    render(<StepList steps={[...FOUR]} />);

    // Act
    const items = screen.getAllByRole('listitem');

    // Assert
    expect(items.map((item) => item.dataset.range)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect(items.map((item) => item.textContent)).not.toContainEqual(
      expect.stringContaining('outside'),
    );
  });

  it('keeps the runs it draws when a range is marked', () => {
    // Arrange
    render(<StepList steps={[...FOUR]} range={{ first: 2, last: 3 }} />);

    // Act
    const runs = screen.getAllByRole('listitem').map((item) => item.dataset.run);

    // Assert
    expect(runs).toEqual(['context', 'action', 'outcome', 'outcome']);
  });
});

describe('slot', () => {
  it('renders what the caller passes under the step it belongs to', () => {
    // Arrange
    render(
      <StepList
        steps={[
          {
            keyword: 'Given',
            text: 'these screenshot sets',
            slot: <table aria-label="the sets" />,
          },
          { keyword: 'When', text: 'I visit the console' },
        ]}
      />,
    );

    // Act
    const [first, second] = screen.getAllByRole('listitem');

    // Assert
    expect(first?.querySelector('table')).toBe(
      screen.getByRole('table', { name: 'the sets' }),
    );
    expect(second?.querySelector('.ds-step-list__slot')).toBeNull();
  });

  it('renders no slot box for a step that has none', () => {
    // Arrange
    const { container } = render(<StepList steps={[...SCENARIO]} />);

    // Act
    const slots = container.querySelectorAll('.ds-step-list__slot');

    // Assert
    expect(slots).toHaveLength(0);
  });
});
