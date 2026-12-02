// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.ts` include means tsc typechecks this file.
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { BOARD_CACHE_CONTROL, GET } from '../app/api/designs/route';
import { DESIGN_BOARDS } from '../lib/comparison';
import { designBoardScaleUrl, designBoardUrl } from '../lib/design-urls';

/**
 * The design boards' route: the four committed exports and nothing else.
 *
 * Read against the real `designs/exports/` — the files a deployment ships, by
 * the same real path the route reads, so a board renamed or deleted without the
 * allowlist following fails here rather than as a broken image.
 */

/** Today's path, spelled out rather than imported: the characterization the
 *  served-repository resolver (step 4a) is held to. Off `process.cwd()`, two
 *  levels up — the parent's own `designs/exports`. */
const DESIGN_EXPORTS_DIR = path.join(process.cwd(), '..', '..', 'designs', 'exports');

const temporaryDirs: string[] = [];

afterAll(() => {
  for (const dir of temporaryDirs) fs.rmSync(dir, { recursive: true, force: true });
});

const ask = (query: string) => GET(new Request(`http://localhost/api/designs${query}`));

describe('GET /api/designs', () => {
  it.each(DESIGN_BOARDS)('serves the %s board as a PNG', async (board) => {
    const response = await ask(designBoardUrl(board).slice('/api/designs'.length));

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(bytes.byteLength).toBe(
      fs.statSync(path.join(DESIGN_EXPORTS_DIR, `${board}.png`)).size,
    );
  });

  it.each(DESIGN_BOARDS)('serves the %s board’s export scale as JSON', async (board) => {
    const response = await ask(designBoardScaleUrl(board).slice('/api/designs'.length));

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/json');
    const { scale } = (await response.json()) as { scale: number };
    expect(scale).toBeGreaterThan(0);
  });

  it('answers a scale for a name off the allowlist with a 404', async () => {
    const response = await ask('?board=nope&format=json');

    expect(response.status).toBe(404);
  });

  it('lets the CDN keep a board, and a browser for an hour', async () => {
    const response = await ask('?board=05-pages');

    expect(response.headers.get('cache-control')).toBe(BOARD_CACHE_CONTROL);
  });

  it('answers a name off the allowlist with a 404', async () => {
    const response = await ask('?board=acceptance-gate');

    expect(response.status).toBe(404);
  });

  // The allowlist is the confinement: a climb is never turned into a path.
  it('answers a climb with a 404, without touching the disk', async () => {
    const response = await ask(`?board=${encodeURIComponent('../../package')}`);

    expect(response.status).toBe(404);
  });

  // The allowlist IS the confinement (D11): a stem the served repository's
  // config does not list never becomes a path. Each of these is refused before
  // the disk is touched — not even a read that would fail — including boards that
  // really are exported but are not listed.
  describe('confinement', () => {
    const offTheList = [
      ['a climb', '../../package'],
      ['a climb into a listed board', '../exports/01-atoms'],
      ['an encoded climb', '%2e%2e/%2e%2e/package'],
      ['an absolute path', '/etc/passwd'],
      ['a path with a separator', 'exports/01-atoms'],
      ['an exported board the config does not list', 'x-console-components'],
      ['another unlisted export', '00-foundations'],
      ['a listed stem with a suffix', '01-atoms.png'],
      ['an empty name', ''],
    ] as const;

    it.each(offTheList)('refuses %s without reading the disk', async (_, board) => {
      const read = vi.spyOn(fs.promises, 'readFile');

      try {
        for (const format of ['', '&format=json', '&format=tiles']) {
          const response = await ask(`?board=${encodeURIComponent(board)}${format}`);
          expect(response.status).toBe(404);
        }
        expect(read).not.toHaveBeenCalled();
      } finally {
        read.mockRestore();
      }
    });
  });

  it('answers a request with no board with a 404', async () => {
    const response = await ask('');

    expect(response.status).toBe(404);
  });

  // A named repository's boards are the ones served, never the console's own.
  it('serves the board from the served repository when one is named', async () => {
    const served = fs.mkdtempSync(path.join(os.tmpdir(), 'vd-served-'));
    temporaryDirs.push(served);
    fs.writeFileSync(path.join(served, 'pnpm-workspace.yaml'), 'packages: []\n');
    fs.mkdirSync(path.join(served, 'designs', 'exports'), { recursive: true });
    fs.writeFileSync(path.join(served, 'designs', 'exports', '01-atoms.png'), 'abc');
    vi.stubEnv('VISUAL_DIFF_SERVED_ROOT', served);

    try {
      const response = await ask('?board=01-atoms');

      expect(response.status).toBe(200);
      expect(new Uint8Array(await response.arrayBuffer()).byteLength).toBe(3);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  // A variable that names no checkout serves nothing rather than the console's own.
  it('answers a 404 when the named repository is not a checkout', async () => {
    const notACheckout = fs.mkdtempSync(path.join(os.tmpdir(), 'vd-served-'));
    temporaryDirs.push(notACheckout);
    vi.stubEnv('VISUAL_DIFF_SERVED_ROOT', notACheckout);

    try {
      const response = await ask('?board=01-atoms');

      expect(response.status).toBe(404);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
