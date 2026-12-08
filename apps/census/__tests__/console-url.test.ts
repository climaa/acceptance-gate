import { describe, expect, it } from 'vitest';

import { visualDiffConsole } from '@/lib/console-url.ts';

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
