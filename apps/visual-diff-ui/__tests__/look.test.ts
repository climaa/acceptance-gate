import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.ts` include means tsc typechecks this file.
import { afterAll, describe, expect, it } from 'vitest';
import { readLook } from '../lib/look';

/**
 * The served repository's look (PLAN D21): its `fonts.css` and `tokens.css`,
 * read from the served checkout and worn over the console's own.
 */

const temporaryDirs: string[] = [];

afterAll(() => {
  for (const dir of temporaryDirs) fs.rmSync(dir, { recursive: true, force: true });
});

/** A checkout (the workspace marker) holding `files`, paths relative to its root. */
function checkout(files: Record<string, string | Buffer>): string {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vd-look-')));
  temporaryDirs.push(root);
  fs.writeFileSync(path.join(root, 'pnpm-workspace.yaml'), 'packages: []\n');
  for (const [relative, content] of Object.entries(files)) {
    const file = path.join(root, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  return root;
}

const FACE = Buffer.from('wOF2 face bytes');
const UI = 'packages/ui/src';

describe('readLook', () => {
  it('serves the fonts, then the tokens, with each face inlined', () => {
    // Arrange
    const root = checkout({
      [`${UI}/fonts.css`]:
        "@font-face { font-family: Plex; src: url('./fonts/plex.woff2'); }",
      [`${UI}/fonts/plex.woff2`]: FACE,
      [`${UI}/tokens.css`]: ':root { --color-accent: teal; }',
    });

    // Act
    const look = readLook({ root, named: true });

    // Assert
    expect(look).toContain(`url('data:font/woff2;base64,${FACE.toString('base64')}')`);
    expect(look).toContain('--color-accent: teal');
    expect(look!.indexOf('@font-face')).toBeLessThan(look!.indexOf('--color-accent'));
  });

  it('reads the tokens from packages/tokens when the design system keeps them there', () => {
    // Arrange
    const root = checkout({
      'packages/tokens/tokens.css': ':root { --color-accent: coral; }',
    });

    // Act
    const look = readLook({ root, named: true });

    // Assert
    expect(look).toBe(':root { --color-accent: coral; }');
  });

  // NFR2: a console serving itself wears nothing on top of its own sheets.
  it('wears nothing when no repository is named', () => {
    // Arrange
    const root = checkout({ [`${UI}/tokens.css`]: ':root { --color-accent: teal; }' });

    // Act
    const look = readLook({ root, named: false });

    // Assert
    expect(look).toBeNull();
  });

  it('wears nothing for a named directory that is not a checkout', () => {
    // Act
    const look = readLook({ root: null, named: true });

    // Assert
    expect(look).toBeNull();
  });

  it('wears nothing for a checkout with neither sheet', () => {
    // Arrange
    const root = checkout({});

    // Act
    const look = readLook({ root, named: true });

    // Assert
    expect(look).toBeNull();
  });

  it('refuses a face served from anywhere but beside the sheet', () => {
    // Arrange
    const root = checkout({
      [`${UI}/fonts.css`]: "@font-face { src: url('https://cdn.example/plex.woff2'); }",
    });

    // Act
    const read = () => readLook({ root, named: true });

    // Assert
    expect(read).toThrow(/names https:\/\/cdn\.example\/plex\.woff2/);
  });

  it('refuses a face outside the sheet directory', () => {
    // Arrange
    const root = checkout({
      [`${UI}/fonts.css`]: "@font-face { src: url('../../../secret.woff2'); }",
      'secret.woff2': FACE,
    });

    // Act
    const read = () => readLook({ root, named: true });

    // Assert
    expect(read).toThrow(/names \.\.\/\.\.\/\.\.\/secret\.woff2/);
  });

  // Missing is a sheet the repository does not keep; there and unreadable is not
  // a look to quietly go without, and the reason reaches the caller as it was.
  it('throws the reason a sheet that is there could not be read', () => {
    // Arrange
    const root = checkout({});
    fs.mkdirSync(path.join(root, UI, 'fonts.css'), { recursive: true });

    // Act
    const read = () => readLook({ root, named: true });

    // Assert
    expect(read).toThrow(expect.objectContaining({ code: 'EISDIR' }));
  });
});
