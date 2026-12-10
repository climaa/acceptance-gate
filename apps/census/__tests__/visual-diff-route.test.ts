import {
  getRedirectStatusCodeFromError,
  getURLFromRedirectError,
} from 'next/dist/client/components/redirect';
import { isRedirectError } from 'next/dist/client/components/redirect-error';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { GET } from '@/app/api/visual-diff/[...path]/route.ts';

// `connection()` asks a request scope Next only has while it serves one.
vi.mock('next/server', () => ({ connection: async () => {} }));

/** The redirect `GET` throws, as Next's `redirect()` does, read back as an answer. */
async function follow(url: string, path: string[], host = new URL(url).host) {
  try {
    await GET(new Request(url, { headers: { host } }), {
      params: Promise.resolve({ path }),
    });
  } catch (error) {
    if (!isRedirectError(error)) throw error;
    return {
      location: getURLFromRedirectError(error),
      status: getRedirectStatusCodeFromError(error),
    };
  }
  throw new Error('GET answered without redirecting');
}

describe('GET /api/visual-diff/[...path]', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('sends a shot to the paired console, its key one segment and its query kept', async () => {
    // Arrange
    vi.stubEnv('CENSUS_VISUAL_DIFF_URL', 'https://localhost:3520');
    const path = ['set', 'baselines', 'shot', 'a/b#c'];

    // Act
    const answer = await follow(
      'http://localhost:3510/api/visual-diff/set/baselines/shot/a%2Fb%23c?q=1',
      path,
    );

    // Assert
    expect(answer).toEqual({
      location: 'https://localhost:3520/set/baselines/shot/a%2Fb%23c?q=1',
      status: 307,
    });
  });

  it('reads the paired console when the link is followed, not when the page was built', async () => {
    // Arrange
    const path = ['set', 'baselines'];
    const url = 'http://localhost:3510/api/visual-diff/set/baselines';
    vi.stubEnv('CENSUS_VISUAL_DIFF_URL', 'https://localhost:3520');
    const first = await follow(url, path);
    vi.stubEnv('CENSUS_VISUAL_DIFF_URL', 'https://localhost:3521');

    // Act
    const second = await follow(url, path);

    // Assert
    expect(first.location).toBe('https://localhost:3520/set/baselines');
    expect(second.location).toBe('https://localhost:3521/set/baselines');
  });

  it('sends a visitor on the network to the console on the same host, not its own localhost', async () => {
    // Arrange
    vi.stubEnv('CENSUS_VISUAL_DIFF_URL', 'https://localhost:3520');
    const path = ['set', 'baselines', 'shot', 'k'];

    // Act
    // A dev server's request URL names the address it binds, never the visitor's host.
    const answer = await follow(
      'https://0.0.0.0:3510/api/visual-diff/set/baselines/shot/k',
      path,
      '192.168.68.200:3510',
    );

    // Assert
    expect(answer.location).toBe('https://192.168.68.200:3520/set/baselines/shot/k');
  });
});
