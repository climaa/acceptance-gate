// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { StatesCard } from '@/components/HomeSections';
import type { Overview } from '@/lib/overview.ts';

/**
 * The Screen states card: with `refreshable`, a button beside "N routes without
 * loading" re-reads the states from the local console's endpoint, and the one
 * status says what it is doing; without it, no button.
 */
const MEASURED: Overview['states'] = {
  caption: 'Next.js route files across 4 routes in blog and manual.',
  pies: [
    { name: 'loading', own: 1, inherited: 0, none: 3 },
    { name: 'error', own: 0, inherited: 4, none: 0 },
    { name: 'not-found', own: 0, inherited: 4, none: 0 },
  ],
  heading: '3 routes without loading',
  withoutLoading: [
    { app: 'blog', path: 'apps/blog', routes: ['/', '/about'], prompt: 'fix blog' },
    { app: 'manual', path: 'apps/manual', routes: ['/start'], prompt: 'fix manual' },
  ],
};

const FRESH: Overview['states'] = {
  ...MEASURED,
  pies: [{ name: 'loading', own: 2, inherited: 0, none: 2 }, ...MEASURED.pies.slice(1)],
  heading: '2 routes without loading',
  withoutLoading: [
    { app: 'blog', path: 'apps/blog', routes: ['/', '/about'], prompt: 'fix blog' },
  ],
};

const COMMIT = '0123456789abcdef0123456789abcdef01234567';
const READ_AT = '2026-12-01T09:05:00.000Z';

describe('StatesCard', () => {
  let host: HTMLDivElement;
  let root: Root;
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  });

  const mount = (refreshable: boolean) =>
    act(() => root.render(createElement(StatesCard, { data: MEASURED, refreshable })));
  const refresh = () =>
    host.querySelector<HTMLButtonElement>(
      'button[aria-label="Re-read route states from origin/main"]',
    );
  const status = () => host.querySelector('.census-routes__head [role="status"]')!;
  const heading = () => host.querySelector('.census-routes h3')!.textContent;
  const rows = () =>
    [...host.querySelectorAll('.census-routes__routes')].map((row) => row.textContent);

  it('has no refresh button when the console cannot refresh', () => {
    mount(false);

    expect(refresh()).toBeNull();
    expect(rows()).toEqual(['blog: /, /about', 'manual: /start']);
  });

  it('reads the states again and shows what it read, and when, and from which commit', async () => {
    let answer!: (response: Response) => void;
    fetchMock.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    mount(true);

    await act(async () => refresh()!.click());

    expect(status().textContent).toBe('Reading origin/main…');
    expect(refresh()!.disabled).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith('/api/route-states', { method: 'POST' });

    await act(async () =>
      answer(Response.json({ commit: COMMIT, readAt: READ_AT, states: FRESH })),
    );

    expect(heading()).toBe('2 routes without loading');
    expect(rows()).toEqual(['blog: /, /about']);
    expect(status().textContent).toMatch(/^Read at \d\d:\d\d from 0123456$/);
    expect(refresh()!.disabled).toBe(false);
    expect(host.querySelectorAll('[role="alert"]')).toHaveLength(0);
  });

  it('says why when the read fails, and keeps the numbers it had', async () => {
    fetchMock.mockResolvedValue(Response.json({ error: 'Could not read origin/main.' }));
    mount(true);

    await act(async () => refresh()!.click());

    expect(status().textContent).toBe('Could not read origin/main.');
    expect(heading()).toBe('3 routes without loading');
    expect(rows()).toEqual(['blog: /, /about', 'manual: /start']);
  });

  it('says the endpoint could not be reached when the request itself fails', async () => {
    fetchMock.mockRejectedValue(new TypeError('network'));
    mount(true);

    await act(async () => refresh()!.click());

    expect(status().textContent).toMatch(/^Could not reach .*\.$/);
    expect(rows()).toEqual(['blog: /, /about', 'manual: /start']);
  });

  it('says the endpoint could not be reached when it answers with an HTTP error', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 404 }));
    mount(true);

    await act(async () => refresh()!.click());

    expect(status().textContent).toMatch(/^Could not reach .*\.$/);
  });
});
