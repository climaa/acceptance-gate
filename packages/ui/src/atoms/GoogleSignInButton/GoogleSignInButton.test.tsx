import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { GOOGLE_G_SVG } from './googleG';
import { GoogleMark } from './GoogleMark';
import { GoogleSignInButton } from './GoogleSignInButton';

afterEach(cleanup);

const HERE = dirname(fileURLToPath(import.meta.url));
const G_FILE = readFileSync(join(HERE, 'google-g.svg'), 'utf8');

/** The attributes that decide what the «G» draws; ids, styles and Figma notes do not. */
const DRAWING_ATTRIBUTES = [
  'viewBox',
  'width',
  'height',
  'x',
  'y',
  'd',
  'cx',
  'cy',
  'rx',
  'ry',
  'transform',
  'fill',
  'maskUnits',
  'filterUnits',
  'stdDeviation',
];

/** Every element of an SVG tree in document order, each with its drawing attributes. */
const drawing = (root: Element): string[] =>
  [root, ...root.querySelectorAll('*')].map((element) =>
    [
      element.localName,
      ...DRAWING_ATTRIBUTES.flatMap((name) => {
        const value = element.getAttribute(name);
        return value === null ? [] : [`${name}=${value}`];
      }),
    ].join(' '),
  );

describe('GoogleSignInButton', () => {
  it('is a button named by its label, the default call to action', () => {
    // Arrange
    render(<GoogleSignInButton />);

    // Act
    const button = screen.getByRole('button', { name: 'Continue with Google' });

    // Assert
    expect(button.getAttribute('type')).toBe('button');
    expect(button.hasAttribute('aria-busy')).toBe(false);
  });

  it('takes another of the calls to action Google allows', () => {
    // Arrange
    render(<GoogleSignInButton label="Sign in with Google" />);

    // Act
    const button = screen.queryByRole('button', { name: 'Sign in with Google' });

    // Assert
    expect(button).not.toBeNull();
  });

  it('keeps the «G» out of the accessible name', () => {
    // Arrange
    const { container } = render(<GoogleSignInButton />);

    // Act
    const mark = container.querySelector('svg');

    // Assert
    expect(mark?.getAttribute('aria-hidden')).toBe('true');
  });

  it('calls onClick when pressed', () => {
    // Arrange
    const onClick = vi.fn();
    render(<GoogleSignInButton onClick={onClick} />);

    // Act
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));

    // Assert
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('forwards disabled, and then ignores a press', () => {
    // Arrange
    const onClick = vi.fn();
    render(<GoogleSignInButton disabled onClick={onClick} />);
    const button = screen.getByRole<HTMLButtonElement>('button', {
      name: 'Continue with Google',
    });

    // Act
    fireEvent.click(button);

    // Assert
    expect(button.disabled).toBe(true);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('while loading, says it is busy, turns a ring and ignores a press', () => {
    // Arrange
    const onClick = vi.fn();
    const { container } = render(<GoogleSignInButton loading onClick={onClick} />);
    const button = screen.getByRole<HTMLButtonElement>('button', {
      name: 'Continue with Google',
    });

    // Act
    fireEvent.click(button);

    // Assert
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.disabled).toBe(true);
    expect(container.querySelector('.ds-spinner')).not.toBeNull();
    expect(onClick).not.toHaveBeenCalled();
  });

  it('turns no ring when it is not loading', () => {
    // Arrange
    const { container } = render(<GoogleSignInButton />);

    // Act
    const spinner = container.querySelector('.ds-spinner');

    // Assert
    expect(spinner).toBeNull();
  });

  it('lets a form submit it when asked', () => {
    // Arrange
    render(<GoogleSignInButton type="submit" />);

    // Act
    const button = screen.getByRole('button', { name: 'Continue with Google' });

    // Assert
    expect(button.getAttribute('type')).toBe('submit');
  });
});

describe('GoogleMark', () => {
  it('inlines the bytes of the committed google-g.svg', () => {
    // Arrange
    const file = G_FILE;

    // Act
    const inlined = GOOGLE_G_SVG;

    // Assert
    expect(inlined).toBe(file);
  });

  it('draws exactly what the committed google-g.svg draws', () => {
    // Arrange
    const file = new DOMParser().parseFromString(G_FILE, 'image/svg+xml');
    const { container } = render(<GoogleMark />);

    // Act
    const rendered = container.querySelector('svg');

    // Assert
    expect(drawing(rendered as Element)).toEqual(drawing(file.documentElement));
  });

  it('paints the gradient the committed file paints', () => {
    // Arrange
    const [gradient] = /conic-gradient\([^;"]*\)/.exec(G_FILE) ?? [''];

    // Act
    const markup = renderToStaticMarkup(<GoogleMark />);

    // Assert
    expect(gradient).not.toBe('');
    expect(markup).toContain(gradient);
  });

  it('fetches nothing: no URL in the markup it renders', () => {
    // Arrange
    const element = <GoogleSignInButton loading />;

    // Act
    const markup = renderToStaticMarkup(element);

    // Assert
    expect(markup).not.toMatch(/https?:|\/\//);
  });

  it('commits a file whose only URLs are XML namespaces', () => {
    // Arrange
    const namespaces = ['http://www.w3.org/2000/svg', 'http://www.w3.org/1999/xhtml'];

    // Act
    const urls = G_FILE.match(/https?:\/\/[^"\s]+/g) ?? [];

    // Assert
    expect(urls.filter((url) => !namespaces.includes(url))).toEqual([]);
  });

  it('gives each «G» on a page its own mask', () => {
    // Arrange
    const { container } = render(
      <>
        <GoogleMark />
        <GoogleMark />
      </>,
    );

    // Act
    const masks = [...container.querySelectorAll('mask')].map((mask) => mask.id);

    // Assert
    expect(new Set(masks).size).toBe(2);
  });
});
