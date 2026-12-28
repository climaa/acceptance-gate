import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { Pair } from './Pair';

// `globals` is off in vitest.config.ts, so Testing Library registers no automatic
// cleanup.
afterEach(cleanup);

describe('Pair', () => {
  it('wraps both slots once, Start before End', () => {
    // Arrange
    const ui = (
      <Pair>
        <Pair.Start>
          <p>start</p>
        </Pair.Start>
        <Pair.End>
          <p>end</p>
        </Pair.End>
      </Pair>
    );

    // Act
    const { container } = render(ui);

    // Assert
    const pair = container.firstElementChild;
    expect(pair?.className).toBe('ds-pair');
    expect([...(pair?.children ?? [])].map((c) => c.textContent)).toEqual([
      'start',
      'end',
    ]);
  });

  it('passes a className through beside its own', () => {
    // Arrange
    const ui = (
      <Pair className="app-pair">
        <Pair.Start>a</Pair.Start>
        <Pair.End>b</Pair.End>
      </Pair>
    );

    // Act
    const { container } = render(ui);

    // Assert
    expect(container.firstElementChild?.className).toBe('ds-pair app-pair');
  });

  it.each([
    ['null', null],
    ['false', false],
  ])('renders Start alone, unwrapped, when End holds %s', (_, empty) => {
    // Arrange
    const ui = (
      <Pair>
        <Pair.Start>
          <p>start</p>
        </Pair.Start>
        <Pair.End>{empty}</Pair.End>
      </Pair>
    );

    // Act
    const { container } = render(ui);

    // Assert
    expect(container.querySelector('.ds-pair')).toBeNull();
    expect(container.firstElementChild?.textContent).toBe('start');
  });

  it('renders End alone, unwrapped, when Start is left out', () => {
    // Arrange
    const ui = (
      <Pair>
        <Pair.End>
          <p>end</p>
        </Pair.End>
      </Pair>
    );

    // Act
    const { container } = render(ui);

    // Assert
    expect(container.querySelector('.ds-pair')).toBeNull();
    expect(screen.getByText('end').tagName).toBe('P');
  });

  it('renders nothing when both slots are empty', () => {
    // Arrange
    const ui = (
      <Pair>
        <Pair.Start>{false}</Pair.Start>
        <Pair.End>{null}</Pair.End>
      </Pair>
    );

    // Act
    const { container } = render(ui);

    // Assert
    expect(container.innerHTML).toBe('');
  });

  it.each([
    ['false', false],
    ['null', null],
    ['undefined', undefined],
  ])('hides a slot whose when is %s, and the other renders alone', (_, when) => {
    // Arrange
    const ui = (
      <Pair>
        <Pair.Start when={when}>
          <p>start</p>
        </Pair.Start>
        <Pair.End>
          <p>end</p>
        </Pair.End>
      </Pair>
    );

    // Act
    const { container } = render(ui);

    // Assert
    expect(container.querySelector('.ds-pair')).toBeNull();
    expect(container.textContent).toBe('end');
  });

  it.each([
    ['0', 0],
    ['an empty string', ''],
  ])('shows a slot whose when is %s: falsy is not hidden', (_, when) => {
    // Arrange
    const ui = (
      <Pair>
        <Pair.Start when={when}>
          <p>start</p>
        </Pair.Start>
        <Pair.End>
          <p>end</p>
        </Pair.End>
      </Pair>
    );

    // Act
    const { container } = render(ui);

    // Assert
    const pair = container.querySelector('.ds-pair');
    expect([...(pair?.children ?? [])].map((c) => c.textContent)).toEqual([
      'start',
      'end',
    ]);
  });

  it('calls a function child with its when value', () => {
    // Arrange
    const value: { label: string } | null = { label: 'measured' };
    const ui = (
      <Pair>
        <Pair.Start when={value}>{(data) => <p>{data.label}</p>}</Pair.Start>
        <Pair.End when>
          <p>end</p>
        </Pair.End>
      </Pair>
    );

    // Act
    const { container } = render(ui);

    // Assert
    const pair = container.querySelector('.ds-pair');
    expect([...(pair?.children ?? [])].map((c) => c.textContent)).toEqual([
      'measured',
      'end',
    ]);
  });

  it('refuses at compile time a function child with no when to call it with', () => {
    // Arrange
    const ui = (
      <Pair>
        {/* @ts-expect-error a function child needs `when` */}
        <Pair.Start>{(data: string) => <p>{data}</p>}</Pair.Start>
        <Pair.End>
          <p>end</p>
        </Pair.End>
      </Pair>
    );

    // Act
    const { container } = render(ui);

    // Assert
    expect(container.textContent).toBe('end');
  });
});
