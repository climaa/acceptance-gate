// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.ts` include means tsc typechecks this file.
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { BOARD_CACHE_CONTROL, GET } from '../app/api/designs/route';
import { BOARDS } from '../lib/served-config';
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
  it.each(BOARDS)('serves the %s board as a PNG', async (board) => {
    // Arrange
    const query = designBoardUrl(board).slice('/api/designs'.length);

    // Act
    const response = await ask(query);

    // Assert
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(bytes.byteLength).toBe(
      fs.statSync(path.join(DESIGN_EXPORTS_DIR, `${board}.png`)).size,
    );
  });

  it.each(BOARDS)('serves the %s board’s export scale as JSON', async (board) => {
    // Arrange
    const query = designBoardScaleUrl(board).slice('/api/designs'.length);

    // Act
    const response = await ask(query);

    // Assert
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/json');
    const { scale } = (await response.json()) as { scale: number };
    expect(scale).toBeGreaterThan(0);
  });

  it('answers a scale for a name off the allowlist with a 404', async () => {
    // Arrange
    const query = '?board=nope&format=json';

    // Act
    const response = await ask(query);

    // Assert
    expect(response.status).toBe(404);
  });

  it('lets the CDN keep a board, and a browser revalidate it on every open', async () => {
    // Arrange
    const query = '?board=05-pages';

    // Act
    const response = await ask(query);

    // Assert
    expect(response.headers.get('cache-control')).toBe(BOARD_CACHE_CONTROL);
    expect(BOARD_CACHE_CONTROL).toContain('max-age=0, must-revalidate');
    expect(response.headers.get('etag')).toMatch(/^W\/"/);
  });

  it.each(['', '&format=json', '&format=tiles'])(
    'answers a board file the browser already holds (%s) with a 304 and no body',
    async (format) => {
      // Arrange
      const first = await ask(`?board=01-atoms-1${format}`);
      const etag = first.headers.get('etag') ?? '';

      // Act
      const again = await GET(
        new Request(`http://localhost/api/designs?board=01-atoms-1${format}`, {
          headers: { 'If-None-Match': etag },
        }),
      );

      // Assert
      expect(again.status).toBe(304);
      expect(await again.text()).toBe('');
      expect(again.headers.get('etag')).toBe(etag);
    },
  );

  // The bug this guards: a board re-exported into a local console was laid under
  // a new tile's crop as the copy the browser had cached, an hour stale.
  it('answers a re-exported board in full, under a new validator', async () => {
    // Arrange
    const served = fs.mkdtempSync(path.join(os.tmpdir(), 'vd-served-'));
    temporaryDirs.push(served);
    fs.writeFileSync(path.join(served, 'pnpm-workspace.yaml'), 'packages: []\n');
    const png = path.join(served, 'designs', 'exports', '01-atoms-1.png');
    fs.mkdirSync(path.dirname(png), { recursive: true });
    fs.writeFileSync(png, 'abc');
    fs.utimesSync(png, 1, 1);
    vi.stubEnv('VISUAL_DIFF_SERVED_ROOT', served);

    try {
      const etag = (await ask('?board=01-atoms-1')).headers.get('etag') ?? '';
      fs.writeFileSync(png, 'abcdef');

      // Act
      const response = await GET(
        new Request('http://localhost/api/designs?board=01-atoms-1', {
          headers: { 'If-None-Match': etag },
        }),
      );

      // Assert
      expect(response.status).toBe(200);
      expect(new Uint8Array(await response.arrayBuffer()).byteLength).toBe(6);
      expect(response.headers.get('etag')).not.toBe(etag);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('answers a name off the allowlist with a 404', async () => {
    // Arrange
    const query = '?board=acceptance-gate';

    // Act
    const response = await ask(query);

    // Assert
    expect(response.status).toBe(404);
  });

  // The allowlist is the confinement: a climb is never turned into a path.
  it('answers a climb with a 404, without touching the disk', async () => {
    // Arrange
    const query = `?board=${encodeURIComponent('../../package')}`;

    // Act
    const response = await ask(query);

    // Assert
    expect(response.status).toBe(404);
  });

  // The allowlist IS the confinement (D11): a stem the served repository's
  // config does not list never becomes a path. Each of these is refused before
  // the disk is touched — not even a read that would fail — including boards that
  // really are exported but are not listed.
  describe('confinement', () => {
    const offTheList = [
      ['a climb', '../../package'],
      ['a climb into a listed board', '../exports/01-atoms-1'],
      ['an encoded climb', '%2e%2e/%2e%2e/package'],
      ['an absolute path', '/etc/passwd'],
      ['a path with a separator', 'exports/01-atoms-1'],
      ['an exported board the config does not list', 'x-console-components'],
      ['another unlisted export', '00-foundations'],
      ['a listed stem with a suffix', '01-atoms-1.png'],
      ['an empty name', ''],
    ] as const;

    it.each(offTheList)('refuses %s without reading the disk', async (_, board) => {
      // Arrange
      const read = vi.spyOn(fs.promises, 'readFile');
      const stat = vi.spyOn(fs.promises, 'stat');

      try {
        // Act
        const statuses = [];
        for (const format of ['', '&format=json', '&format=tiles']) {
          const response = await ask(`?board=${encodeURIComponent(board)}${format}`);
          statuses.push(response.status);
        }

        // Assert
        expect(statuses).toEqual([404, 404, 404]);
        expect(read).not.toHaveBeenCalled();
        expect(stat).not.toHaveBeenCalled();
      } finally {
        read.mockRestore();
        stat.mockRestore();
      }
    });
  });

  it('answers a request with no board with a 404', async () => {
    // Arrange
    const query = '';

    // Act
    const response = await ask(query);

    // Assert
    expect(response.status).toBe(404);
  });

  // A named repository's boards are the ones served, never the console's own.
  it('serves the board from the served repository when one is named', async () => {
    // Arrange
    const served = fs.mkdtempSync(path.join(os.tmpdir(), 'vd-served-'));
    temporaryDirs.push(served);
    fs.writeFileSync(path.join(served, 'pnpm-workspace.yaml'), 'packages: []\n');
    fs.mkdirSync(path.join(served, 'designs', 'exports'), { recursive: true });
    fs.writeFileSync(path.join(served, 'designs', 'exports', '01-atoms-1.png'), 'abc');
    vi.stubEnv('VISUAL_DIFF_SERVED_ROOT', served);

    try {
      // Act
      const response = await ask('?board=01-atoms-1');

      // Assert
      expect(response.status).toBe(200);
      expect(new Uint8Array(await response.arrayBuffer()).byteLength).toBe(3);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  // A listed board the served checkout has not exported is the same 404 as a
  // name off the list, and one that cannot be read (a directory where the PNG
  // should be) is too: a broken image, never a 500.
  it.each([
    ['not exported', (_exports: string) => {}],
    [
      'a directory where the PNG should be',
      (exports: string) => fs.mkdirSync(path.join(exports, '01-atoms-1.png')),
    ],
  ])('answers a listed board that is %s with a 404', async (_, lay) => {
    // Arrange
    const served = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vd-served-')));
    temporaryDirs.push(served);
    fs.writeFileSync(path.join(served, 'pnpm-workspace.yaml'), 'packages: []\n');
    const exports = path.join(served, 'designs', 'exports');
    fs.mkdirSync(exports, { recursive: true });
    lay(exports);
    vi.stubEnv('VISUAL_DIFF_SERVED_ROOT', served);

    try {
      // Act
      const response = await ask('?board=01-atoms-1');

      // Assert
      expect(response.status).toBe(404);
      expect(response.headers.get('content-type')).not.toBe('image/png');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  // A variable that names no checkout serves nothing rather than the console's own.
  it('answers a 404 when the named repository is not a checkout', async () => {
    // Arrange
    const notACheckout = fs.mkdtempSync(path.join(os.tmpdir(), 'vd-served-'));
    temporaryDirs.push(notACheckout);
    vi.stubEnv('VISUAL_DIFF_SERVED_ROOT', notACheckout);

    try {
      // Act
      const response = await ask('?board=01-atoms-1');

      // Assert
      expect(response.status).toBe(404);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
