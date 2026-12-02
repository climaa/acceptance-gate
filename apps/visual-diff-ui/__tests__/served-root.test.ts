import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.ts` include means tsc typechecks this file.
import { afterAll, describe, expect, it } from 'vitest';
import { servedRepo } from '../lib/served-repo';
import { servedRoot } from '../scripts/served-root.mjs';

/**
 * The build-time root next.config.mjs inlines the project name and the corpus
 * stamp from. It has to agree with the server's `servedRepo()`, or the header
 * would name one repository over another's boards.
 */

const REPO_ROOT = path.resolve(process.cwd(), '..', '..');
const temporaryDirs: string[] = [];

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vd-served-root-'));
  temporaryDirs.push(dir);

  return dir;
}

afterAll(() => {
  for (const dir of temporaryDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe('servedRoot', () => {
  it('is the console’s own root when nothing is named', () => {
    expect(servedRoot({}, REPO_ROOT)).toBe(REPO_ROOT);
  });

  it('is the named checkout, the same root the server resolves', () => {
    const served = tempDir();
    fs.writeFileSync(path.join(served, 'pnpm-workspace.yaml'), 'packages: []\n');
    const env = { VISUAL_DIFF_SERVED_ROOT: served };

    expect(servedRoot(env, REPO_ROOT)).toBe(served);
    expect(servedRepo(env, process.cwd()).root).toBe(served);
  });

  // The build fails by name rather than inlining the console's own name.
  it('refuses a named directory that is not a checkout', () => {
    const notACheckout = tempDir();

    expect(() =>
      servedRoot({ VISUAL_DIFF_SERVED_ROOT: notACheckout }, REPO_ROOT),
    ).toThrow(/is not a checkout/);
  });
});
