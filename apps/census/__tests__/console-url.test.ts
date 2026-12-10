import { describe, expect, it } from 'vitest';

import { consoleAddress, seenFrom, visualDiffConsole } from '@/lib/console-url.ts';

describe('visualDiffConsole', () => {
  it('opens the console it is named, without a trailing slash', () => {
    // Arrange
    const env = {
      CENSUS_VISUAL_DIFF_URL: 'https://localhost:3520/',
      NODE_ENV: 'development',
    };

    // Act
    const url = visualDiffConsole(env);

    // Assert
    expect(url).toBe('https://localhost:3520');
  });

  it("opens pnpm dev's console when a dev server is named none", () => {
    // Arrange
    const env = { NODE_ENV: 'development' };

    // Act
    const url = visualDiffConsole(env);

    // Assert
    expect(url).toBe('http://localhost:3300');
  });

  it('opens the deployed console from a build', () => {
    // Arrange
    const env = { NODE_ENV: 'production', CENSUS_VISUAL_DIFF_URL: ' ' };

    // Act
    const url = visualDiffConsole(env);

    // Assert
    expect(url).toBe('https://visual-diff-ui.carloslima.dev');
  });
});

describe('consoleAddress', () => {
  it("puts a shot's path on the console, its query kept", () => {
    // Arrange
    const path = ['set', 'baselines', 'shot', 'atoms__desktop__dark__atoms-x--a'];

    // Act
    const url = consoleAddress('http://localhost:3200', path, '?va-disable=1');

    // Assert
    expect(url).toBe(
      'http://localhost:3200/set/baselines/shot/atoms__desktop__dark__atoms-x--a?va-disable=1',
    );
  });

  it('keeps a decoded key in one segment on the named host', () => {
    // Arrange
    const path = ['set', 'baselines', 'shot', 'a/b#c', '//evil.example'];

    // Act
    const url = consoleAddress('https://localhost:3520', path);

    // Assert
    expect(url).toBe(
      'https://localhost:3520/set/baselines/shot/a%2Fb%23c/%2F%2Fevil.example',
    );
  });
});

describe('seenFrom', () => {
  // `request` below is the request's Host header, as the route hands it over.
  it('sends a loopback console to the host the visitor came in on, port and scheme kept', () => {
    // Arrange
    const request = '192.168.68.200:3510';

    // Act
    const url = seenFrom('https://localhost:3520', request);

    // Assert
    expect(url).toBe('https://192.168.68.200:3520');
  });

  it('treats 127.0.0.1 and [::1] as loopback too', () => {
    // Arrange
    const request = '10.0.0.5:3510';

    // Act
    const urls = ['http://127.0.0.1:3520', 'http://[::1]:3520'].map((console) =>
      seenFrom(console, request),
    );

    // Assert
    expect(urls).toEqual(['http://10.0.0.5:3520', 'http://10.0.0.5:3520']);
  });

  it('keeps a loopback console on localhost for a visitor on this machine', () => {
    // Arrange
    const request = 'localhost:3510';

    // Act
    const url = seenFrom('https://localhost:3520', request);

    // Assert
    expect(url).toBe('https://localhost:3520');
  });

  it('keeps the console as named when the request carries no host', () => {
    // Arrange
    const request = null;

    // Act
    const url = seenFrom('https://localhost:3520', request);

    // Assert
    expect(url).toBe('https://localhost:3520');
  });

  it('leaves a console named on any other host as named', () => {
    // Arrange
    const request = '192.168.68.200:3510';

    // Act
    const url = seenFrom('https://visual-diff-ui.carloslima.dev', request);

    // Assert
    expect(url).toBe('https://visual-diff-ui.carloslima.dev');
  });
});
