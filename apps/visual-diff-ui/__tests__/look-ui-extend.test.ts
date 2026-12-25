import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { readLook } from '../lib/look';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vd-look-extend-'));

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function write(relative: string, content: string) {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

describe('readLook with a packages/ui-extend', () => {
  it("wears the repository's own look, not what is left in packages/ui", () => {
    // Arrange
    const own = 'packages/ui-extend/src';
    write(`${own}/fonts.css`, "@font-face { src: url('./fonts/plex.woff2'); }");
    write(`${own}/fonts/plex.woff2`, 'own face');
    write(`${own}/tokens.css`, ':root { --color-accent: teal; }');
    write('packages/ui/src/tokens.css', ':root { --color-accent: grey; }');

    // Act
    const look = readLook({ root, named: true });

    // Assert
    expect(look).toContain(Buffer.from('own face').toString('base64'));
    expect(look).toContain('teal');
    expect(look).not.toContain('grey');
  });
});
