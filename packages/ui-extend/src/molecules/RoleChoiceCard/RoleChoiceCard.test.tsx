import { cleanup, render, screen, within } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { RoleChoiceCard, type RoleChoiceCardProps } from './RoleChoiceCard';

// `globals` is off in vitest.config.ts, so Testing Library registers no automatic
// cleanup — without this every render stacks in the same document.
afterEach(cleanup);

// Stands in for `next/link`, which packages/ui may not depend on (see Link.tsx).
function RouterLink(props: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a data-router="" {...props} />;
}

const PROPS: RoleChoiceCardProps = {
  answer: 'I plan the week',
  role: 'Planner',
  product: 'Buildings',
  tours: [
    { title: 'Plan your first week', href: '/buildings/plan' },
    { title: 'Publish the week and read the answers', href: '/buildings/publish' },
  ],
};

describe('RoleChoiceCard', () => {
  it('names the answer in a heading', () => {
    // Arrange
    render(<RoleChoiceCard {...PROPS} />);

    // Act
    const heading = screen.getByRole('heading', { level: 2, name: 'I plan the week' });

    // Assert
    expect(heading).toBeTruthy();
  });

  it('takes the heading level a list of answers asks for', () => {
    // Arrange
    render(<RoleChoiceCard {...PROPS} headingLevel="h3" />);

    // Act
    const heading = screen.getByRole('heading', { level: 3 });

    // Assert
    expect(heading.textContent).toBe('I plan the week');
  });

  it('says the role and the product in sentence case, the capitals left to the stylesheet', () => {
    // Arrange
    render(<RoleChoiceCard {...PROPS} />);

    // Act
    const line = screen.getByText(/^Planner ·/);

    // Assert
    expect(line.textContent).toBe('Planner · Buildings');
  });

  it('lists its tours as links, in order', () => {
    // Arrange
    render(<RoleChoiceCard {...PROPS} />);

    // Act
    const links = within(screen.getByRole('list')).getAllByRole('link');

    // Assert
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Plan your first week', '/buildings/plan'],
      ['Publish the week and read the answers', '/buildings/publish'],
    ]);
  });

  it('renders each tour link through the router link it is given', () => {
    // Arrange
    render(<RoleChoiceCard {...PROPS} as={RouterLink} />);

    // Act
    const link = screen.getByRole('link', { name: 'Plan your first week' });

    // Assert
    expect(link.hasAttribute('data-router')).toBe(true);
  });

  it('hides the drawn glyphs, so a link is named by its tour alone', () => {
    // Arrange
    const { container } = render(
      <RoleChoiceCard {...PROPS} icon={<svg data-testid="icon" />} />,
    );

    // Act
    const glyphs = container.querySelectorAll('svg');

    // Assert
    expect(glyphs).toHaveLength(3);
    for (const glyph of glyphs) {
      expect(glyph.closest('[aria-hidden="true"]')).not.toBeNull();
    }
  });
});
