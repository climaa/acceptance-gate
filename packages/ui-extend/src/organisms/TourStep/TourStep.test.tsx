import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { TourStep, type TourStepProps } from './TourStep';

// `globals` is off in vitest.config.ts, so Testing Library registers no automatic
// cleanup — without this every render stacks in the same document and the queries
// below match the previous test's DOM.
afterEach(cleanup);

const STILL = {
  light: 'console-light.jpg',
  dark: 'console-dark.jpg',
  width: 1280,
  height: 820,
  alt: 'The visual-diff console: three screenshot sets and two reports.',
};

const PROPS: TourStepProps = {
  number: 1,
  title: 'Open the console',
  lede: 'It opens on what has been photographed so far.',
  still: STILL,
  callouts: [
    {
      label: 'One row per screenshot set',
      box: { x: 35, y: 236, width: 572, height: 66 },
    },
    {
      label: 'How many stories it holds',
      box: { x: 363, y: 194, width: 60, height: 230 },
    },
  ],
  scenario: 'The console lists the screenshot sets',
  steps: [
    { keyword: 'When', meaning: 'Action', text: 'I visit the console' },
    { keyword: 'Then', meaning: 'Outcome', text: 'I see each screenshot set' },
  ],
  href: 'https://console.example/',
  action: 'See the sets',
};

/** The step as a caller lists it: one `<li>` of the tour's `<ol>`. */
function renderStep(props: Partial<TourStepProps> = {}) {
  return render(
    <ol>
      <TourStep {...PROPS} {...props} />
    </ol>,
  );
}

/** The tour step's own item: the outer one, which the scenario's lines sit inside. */
const stepItem = (container: HTMLElement) =>
  container.querySelector<HTMLLIElement>('ol > li.ds-tour-step');

describe('TourStep', () => {
  it('renders as one list item, so a tour lists its steps in an ordered list', () => {
    // Arrange
    const { container } = renderStep();

    // Act
    const item = stepItem(container);

    // Assert
    expect(item?.tagName).toBe('LI');
    expect(within(item!).getByRole('heading', { name: /Open the console/ })).toBeTruthy();
  });

  it('keeps "Checked at merge by" and the scenario inside its own list item', () => {
    // Arrange
    const { container } = renderStep();

    // Act
    const item = stepItem(container);

    // Assert
    expect(item?.textContent).toContain(
      'Checked at merge by “The console lists the screenshot sets”',
    );
    expect(within(item!).getByText('I visit the console')).toBeTruthy();
  });

  it('keeps the label inside its list item when the checked block is folded', () => {
    // Arrange
    const { container } = renderStep({ folded: true });

    // Act
    const summary = stepItem(container)?.querySelector('summary');

    // Assert
    expect(summary?.textContent).toContain(
      'Checked at merge by “The console lists the screenshot sets”',
    );
  });

  it('words the label with a given checkedBy, keeping the scenario’s name as written', () => {
    // Arrange
    const checkedBy = (scenario: string) => `Comprobado al fusionar por «${scenario}»`;

    // Act
    const { container } = renderStep({ checkedBy, folded: true });
    const summary = stepItem(container)?.querySelector('summary');

    // Assert
    expect(summary?.textContent).toBe(
      'Comprobado al fusionar por «The console lists the screenshot sets»',
    );
  });

  it('folds the checked block into a closed disclosure whose summary takes focus', () => {
    // Arrange
    const { container } = renderStep({ folded: true });
    const details = container.querySelector('details');
    const summary = details?.querySelector('summary');

    // Act
    summary?.focus();

    // Assert: a native <details>, so Enter and Space toggle it from the keyboard.
    expect(details?.open).toBe(false);
    expect(details?.firstElementChild).toBe(summary);
    expect(document.activeElement).toBe(summary);
  });

  it('opens the folded block on its summary, showing the scenario’s steps', () => {
    // Arrange
    const { container } = renderStep({ folded: true });
    const details = container.querySelector('details')!;

    // Act
    fireEvent.click(details.querySelector('summary')!);

    // Assert
    expect(details.open).toBe(true);
    expect(within(details).getByText('I visit the console')).toBeTruthy();
  });

  it('renders no disclosure when the checked block is not folded', () => {
    // Arrange
    const { container } = renderStep();

    // Act
    const details = container.querySelector('details');

    // Assert
    expect(details).toBeNull();
  });

  it('links into the product with the step’s action', () => {
    // Arrange
    renderStep();

    // Act
    const link = screen.getByRole('link', { name: 'See the sets' });

    // Assert
    expect(link.getAttribute('href')).toBe('https://console.example/');
  });

  it('has no live link when the step has no path', () => {
    // Arrange
    renderStep({ href: undefined });

    // Act
    const links = screen.queryAllByRole('link');

    // Assert
    expect(links).toHaveLength(0);
  });

  it('lists the callouts under the still, numbered as the still numbers them', () => {
    // Arrange
    const { container } = renderStep({ current: 2 });

    // Act
    const items = container.querySelectorAll('.ds-callout-list__item');

    // Assert
    expect([...items].map((item) => item.textContent)).toEqual([
      '1One row per screenshot set',
      '2How many stories it holds',
    ]);
    expect(items[1]?.getAttribute('aria-current')).toBe('step');
  });

  it('shows the still described by its alt', () => {
    // Arrange
    renderStep();

    // Act
    const images = screen.getAllByAltText(STILL.alt);

    // Assert: one per theme, the stylesheet removing the other.
    expect(images.map((image) => image.getAttribute('src'))).toEqual([
      'console-light.jpg',
      'console-dark.jpg',
    ]);
  });

  it('adds a cropped still for a phone when given its window', () => {
    // Arrange
    const { container } = renderStep({ crop: { width: 326, height: 208 } });

    // Act
    const figures = container.querySelectorAll('figure');

    // Assert
    expect(figures).toHaveLength(2);
    expect(figures[1]?.classList.contains('ds-still-figure--cropped')).toBe(true);
  });

  it('says the step’s number once, through the list rather than the heading', () => {
    // Arrange
    renderStep({ number: 3 });

    // Act
    const heading = screen.getByRole('heading');

    // Assert
    expect(heading.querySelector('[aria-hidden="true"]')?.textContent).toBe('3.');
  });
});
