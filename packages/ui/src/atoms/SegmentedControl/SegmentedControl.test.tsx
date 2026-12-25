import { ALL_VIEWPORTS_TAG } from '@gate/visual-diff/policy';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import axe from 'axe-core';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SegmentedControl } from './SegmentedControl';
import meta from './SegmentedControl.stories';

// `globals` is off in vitest.config.ts, so Testing Library never sees a global
// `afterEach` to hook its automatic cleanup onto — without this every render
// stacks in the same document and `getByRole` matches the previous test's DOM.
afterEach(cleanup);

/** See TriStateCheckbox.test.tsx for why exactly these two rules are off. */
const expectNoAxeViolations = async (container: HTMLElement) => {
  const results = await axe.run(container, {
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });

  expect(results.violations.map((violation) => violation.id)).toEqual([]);
};

const MODES = [
  { value: 'side-by-side', label: 'Side by side' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'diff', label: 'Diff' },
] as const;

// The props every test starts from; each spreads them and overrides only what it
// is about. `onChange` is a filler — the tests that assert on the callback pass
// their own mock, so nothing accumulates calls across the file.
const baseProps = {
  label: 'Comparison mode',
  options: MODES,
  value: 'overlay',
  onChange: () => {},
};

const group = () => screen.getByRole('group', { name: 'Comparison mode' });

/** Every segment's `aria-pressed`, in DOM order. */
const pressedStates = (container: HTMLElement) =>
  [...container.querySelectorAll('button')].map((button) =>
    button.getAttribute('aria-pressed'),
  );

describe('SegmentedControl', () => {
  it('names the container group with its label', () => {
    // Arrange & Act & Assert
    render(<SegmentedControl {...baseProps} />);

    group();
  });

  it('takes toolbar as the container role when asked', () => {
    // Arrange & Act & Assert
    render(<SegmentedControl {...baseProps} role="toolbar" />);

    screen.getByRole('toolbar', { name: 'Comparison mode' });
  });

  it('gives every segment its option label, exactly, as the accessible name', () => {
    // Arrange & Act
    render(<SegmentedControl {...baseProps} />);

    // Assert
    // The downstream e2e contract is `{ name, exact: true }`; a string `name`
    // here is already exact-matched by Testing Library, and the textContent
    // assertion is what pins the other half of it — no counts, no icon text, no
    // extra nodes may leak into a segment's name.
    for (const mode of MODES) {
      const segment = within(group()).getByRole('button', { name: mode.label });

      expect(segment.textContent).toBe(mode.label);
    }
  });

  it('presses exactly one segment, the one matching value', () => {
    // Arrange & Act
    const { container } = render(<SegmentedControl {...baseProps} />);

    // Assert
    expect(pressedStates(container)).toEqual(['false', 'true', 'false']);
  });

  it('reports the clicked segment’s value to onChange', () => {
    // Arrange
    const onChange = vi.fn();
    render(<SegmentedControl {...baseProps} onChange={onChange} />);

    // Act
    fireEvent.click(screen.getByRole('button', { name: 'Diff' }));

    // Assert
    expect(onChange).toHaveBeenCalledWith('diff');
  });

  it('moves the pressed segment when a controlled parent adopts the change', () => {
    // Arrange
    function Host() {
      const [value, setValue] = useState<string>('overlay');

      return <SegmentedControl {...baseProps} value={value} onChange={setValue} />;
    }

    const { container } = render(<Host />);

    // Act
    fireEvent.click(screen.getByRole('button', { name: 'Diff' }));

    // Assert
    // Asserted over all three: the previously active segment has to flip to
    // "false", not merely lose a class while two report pressed.
    expect(pressedStates(container)).toEqual(['false', 'false', 'true']);
  });

  it('presses nothing when value matches no option', () => {
    // Arrange & Act
    const { container } = render(<SegmentedControl {...baseProps} value="a11y" />);

    // Assert
    expect(pressedStates(container)).toEqual(['false', 'false', 'false']);
  });

  it('keeps every segment tabbable and out of form submission', () => {
    // Arrange & Act
    const { container } = render(<SegmentedControl {...baseProps} />);

    // Assert
    for (const button of container.querySelectorAll('button')) {
      // No roving tabindex: this is a button group, and Space/Enter come free
      // from the native button on each of them.
      expect(button.hasAttribute('tabindex')).toBe(false);
      expect(button.getAttribute('type')).toBe('button');
    }
  });

  it('is a button group, never a radio group', () => {
    // Arrange & Act
    render(<SegmentedControl {...baseProps} />);

    // Assert
    // The comparison-modal e2e contract pins button + aria-pressed on both form
    // factors; radios would make every mode scenario unfindable.
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('carries only the block class when no className is supplied', () => {
    // Arrange & Act
    const { container } = render(<SegmentedControl {...baseProps} />);

    // Assert
    expect(container.firstElementChild?.className).toBe('ds-segmented');
  });

  it('appends a caller-supplied className', () => {
    // Arrange & Act
    const { container } = render(
      <SegmentedControl {...baseProps} className="u-ml-auto" />,
    );

    // Assert
    expect(container.firstElementChild?.className).toBe('ds-segmented u-ml-auto');
  });

  it('renders nothing but the container when given no options', () => {
    // Arrange & Act
    const { container } = render(
      <SegmentedControl {...baseProps} options={[]} value="" />,
    );

    // Assert
    expect(container.querySelectorAll('button')).toHaveLength(0);
    group();
  });

  it('passes axe as a group', async () => {
    // Arrange & Act
    const { container } = render(<SegmentedControl {...baseProps} />);

    // Assert
    await expectNoAxeViolations(container);
  });

  it('passes axe as a toolbar', async () => {
    // Arrange & Act
    const { container } = render(<SegmentedControl {...baseProps} role="toolbar" />);

    // Assert
    await expectNoAxeViolations(container);
  });

  it('marks the strip to fill its container when asked', () => {
    // Arrange
    const props = { ...baseProps, fill: true, className: 'u-ml-auto' };

    // Act
    const { container } = render(<SegmentedControl {...props} />);

    // Assert
    expect(container.firstElementChild?.className).toBe(
      'ds-segmented ds-segmented--fill u-ml-auto',
    );
  });
});

/**
 * The capture contract, the mirror of the `visual-diff:skip` blocks on
 * SkipLink and TagList: this component reflows with width, so its stories are
 * captured at every viewport rather than at the one its tier promises.
 *
 * Asserted on the meta, not on a story. Storybook merges a meta's tags into
 * every story it holds, which is the point — every story of this atom has a mobile branch to photograph, the wrap and the
 * thumb-target floor both being below the breakpoint.
 *
 * Equality against the imported constant, because the story file must write the
 * literal (CSF is indexed statically and rejects a non-literal tag), and a
 * literal is exactly what goes stale. `src/__tests__/viewport-contract.test.ts`
 * is the other half: it is what notices a component that grows a breakpoint and
 * never gets a tag at all.
 */
describe('the capture contract', () => {
  it('is captured at every viewport, with the string policy.mjs declares', () => {
    // Arrange & Act & Assert
    expect(meta.tags).toEqual([ALL_VIEWPORTS_TAG]);
  });
});

describe('SegmentedControl with link segments', () => {
  const PAGES = [
    { value: 'all', label: 'All', href: '/' },
    { value: 'apps', label: 'apps', href: '/category/apps' },
    { value: 'scripts', label: 'scripts', href: '/category/scripts' },
  ] as const;
  const links = { label: 'Category', options: PAGES, value: 'apps' };

  it('renders a segment with an href as a link to it, named by its label alone', () => {
    // Arrange & Act
    render(<SegmentedControl {...links} />);

    // Assert
    for (const page of PAGES) {
      const link = screen.getByRole('link', { name: page.label });

      expect(link.getAttribute('href')).toBe(page.href);
      expect(link.textContent).toBe(page.label);
    }
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('marks the selected link as the current page, and never as pressed', () => {
    // Arrange
    const { container } = render(<SegmentedControl {...links} />);

    // Act
    const anchors = [...container.querySelectorAll('a')];

    // Assert
    expect(anchors.map((a) => a.getAttribute('aria-current'))).toEqual([
      null,
      'page',
      null,
    ]);
    expect(anchors.some((a) => a.hasAttribute('aria-pressed'))).toBe(false);
  });

  it('marks no link current when value matches no option', () => {
    // Arrange & Act
    const { container } = render(<SegmentedControl {...links} value="packages" />);

    // Assert
    expect(container.querySelector('[aria-current]')).toBeNull();
  });

  it('renders the link through the component the app hands it', () => {
    // Arrange: a router link, as an app composes one.
    const RouterLink = ({ href, ...rest }: { href: string }) => (
      <a data-router href={href} {...rest} />
    );

    // Act
    const { container } = render(<SegmentedControl {...links} linkAs={RouterLink} />);

    // Assert
    expect(container.querySelectorAll('a[data-router]')).toHaveLength(3);
    expect(screen.getByRole('link', { name: 'apps' }).getAttribute('aria-current')).toBe(
      'page',
    );
  });

  it('keeps a segment without an href a button beside the links', () => {
    // Arrange
    const onChange = vi.fn();
    const mixed = [...PAGES, { value: 'more', label: 'More' }];
    render(<SegmentedControl {...links} options={mixed} onChange={onChange} />);

    // Act
    fireEvent.click(screen.getByRole('button', { name: 'More' }));

    // Assert
    expect(onChange).toHaveBeenCalledWith('more');
    expect(screen.getAllByRole('link')).toHaveLength(3);
  });

  it('has no accessibility violation as a strip of links', async () => {
    // Arrange & Act
    const { container } = render(<SegmentedControl {...links} />);

    // Assert
    await expectNoAxeViolations(container);
  });
});
