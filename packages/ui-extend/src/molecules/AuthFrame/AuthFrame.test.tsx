import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { AuthFrame, type AuthFrameProps } from './AuthFrame';

afterEach(cleanup);

const BASE: AuthFrameProps = {
  title: 'Sign in to Example Ledger',
  lede: 'The shared notebook your assistant reads and writes for you.',
  actions: <button type="button">Sign in</button>,
};

describe('AuthFrame', () => {
  it('is the page main landmark, titled by its one h1', () => {
    // Arrange
    render(<AuthFrame {...BASE} />);

    // Act
    const main = screen.getByRole('main');

    // Assert
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Sign in to Example Ledger',
    );
    expect(main.textContent).toContain(
      'The shared notebook your assistant reads and writes for you.',
    );
  });

  it('renders as another element when asked', () => {
    // Arrange
    const { container } = render(<AuthFrame {...BASE} as="section" />);

    // Act
    const frame = container.firstElementChild;

    // Assert
    expect(frame?.localName).toBe('section');
    expect(screen.queryByRole('main')).toBeNull();
  });

  it('announces a danger notice as an alert, and nothing as a status', () => {
    // Arrange
    const notice = {
      tone: 'danger',
      title: 'Could not reach the provider.',
      body: 'Try again.',
    } as const;

    // Act
    render(<AuthFrame {...BASE} notice={notice} />);

    // Assert
    expect(screen.getByRole('alert').textContent).toBe(
      'Could not reach the provider.Try again.',
    );
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('announces an info notice as a status, and nothing as an alert', () => {
    // Arrange
    const notice = {
      tone: 'info',
      title: 'Your session ended.',
      body: 'Sign in again.',
    } as const;

    // Act
    render(<AuthFrame {...BASE} notice={notice} />);

    // Assert
    expect(screen.getByRole('status').textContent).toBe(
      'Your session ended.Sign in again.',
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('announces nothing without a notice', () => {
    // Arrange
    const props = BASE;

    // Act
    render(<AuthFrame {...props} />);

    // Assert
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('shows the actions it is given', () => {
    // Arrange
    const actions = (
      <>
        <button type="button">Allow</button>
        <button type="button">Deny</button>
      </>
    );

    // Act
    render(<AuthFrame {...BASE} actions={actions} />);

    // Assert
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Allow',
      'Deny',
    ]);
  });

  it('draws no empty actions row when there is nothing to press', () => {
    // Arrange
    const props = { ...BASE, actions: null };

    // Act
    render(<AuthFrame {...props} />);

    // Assert
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('main').firstElementChild?.children).toHaveLength(1);
  });

  it('says the kicker above the title when given one', () => {
    // Arrange
    render(<AuthFrame {...BASE} kicker="Example Ledger" />);

    // Act
    const kicker = screen.getByText('Example Ledger');

    // Assert
    expect(
      kicker.compareDocumentPosition(screen.getByRole('heading', { level: 1 })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('says the note when given one', () => {
    // Arrange
    const note = 'Only invited accounts can enter.';

    // Act
    render(<AuthFrame {...BASE} note={note} />);

    // Assert
    expect(screen.getByText(note).localName).toBe('p');
  });

  it('says neither kicker nor note when given neither', () => {
    // Arrange
    const props = BASE;

    // Act
    render(<AuthFrame {...props} />);

    // Assert
    expect(screen.getByRole('main').querySelectorAll('p')).toHaveLength(1);
  });
});
