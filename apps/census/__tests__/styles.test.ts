import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Census's stylesheet, checked structurally: never for how it looks.
 *
 * `app/globals.css` is a manifest of `app/styles/*.css`, and order in it is the
 * cascade. A section file it does not list is never loaded, and nothing breaks
 * loudly when a rule silently stops applying; a listed file that is gone fails
 * the build, but only the build. This keeps the two in step at test time.
 */

const APP = path.join(process.cwd(), 'app');
const STYLES = path.join(APP, 'styles');

function imported(): string[] {
  const manifest = fs.readFileSync(path.join(APP, 'globals.css'), 'utf8');
  return [...manifest.matchAll(/@import '\.\/styles\/([^']+)'/g)].map(
    (match) => match[1] ?? '',
  );
}

describe('app/globals.css', () => {
  it('imports every section in app/styles once, and nothing else', () => {
    // Arrange
    const sections = fs.readdirSync(STYLES).filter((name) => name.endsWith('.css'));

    // Act
    const listed = imported();

    // Assert
    expect([...listed].sort()).toEqual([...sections].sort());
    expect(new Set(listed).size).toBe(listed.length);
  });

  it('holds no rules of its own, only the design system and its sections', () => {
    // Arrange
    const manifest = fs.readFileSync(path.join(APP, 'globals.css'), 'utf8');

    // Act
    const rules = manifest
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('@import '));

    // Assert
    expect(rules).toEqual([]);
  });
});
