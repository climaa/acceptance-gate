import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { tokenValue } from './token-sheet';

/**
 * The site icons' colours against `tokens.css`. A browser draws an icon outside the
 * page, where no custom property reaches, so the file repeats them. The four apps
 * share one drawing, held here because this app is the one their domain opens on.
 *
 * `apple-icon.png` and `favicon.ico`, rasters made from it by hand, are not covered.
 */
const APPS = path.resolve(import.meta.dirname, '../..');
const iconOf = (app: string) =>
  fs.readFileSync(path.join(APPS, app, 'app/icon.svg'), 'utf8');

/** What `.ground` and `.mark` are filled with, in the file's order: light, then dark. */
const FILL = /\.(ground|mark)\s*{\s*fill:\s*([^;\s]+)/g;

const fillsOf = (icon: string) =>
  [...icon.matchAll(FILL)].map(([, name, colour]) => [name, colour]);

describe('the site icon', () => {
  it('is one drawing in every app that has one', () => {
    // Arrange
    const apps = fs
      .readdirSync(APPS)
      .filter((app) => fs.existsSync(path.join(APPS, app, 'app/icon.svg')));

    // Act
    const drawings = new Set(apps.map(iconOf));

    // Assert
    expect(apps).toEqual(['blog', 'census', 'manual', 'visual-diff-ui']);
    expect(drawings.size).toBe(1);
  });

  it('fills the ground and the mark with their token, light then dark', () => {
    // Arrange
    const icon = iconOf('blog');

    // Act
    const fills = fillsOf(icon);

    // Assert
    expect(fills).toEqual([
      ['ground', tokenValue('--color-accent')],
      ['mark', tokenValue('--color-text-inverted')],
      ['ground', tokenValue('--color-accent', 'dark')],
      ['mark', tokenValue('--color-text-inverted', 'dark')],
    ]);
  });

  it('writes no colour but those fills', () => {
    // Arrange
    const icon = iconOf('blog');

    // Act
    const written = icon.match(
      /#[\da-f]{3,8}\b|\b(?:fill|stroke)=|\b(?:rgb|hsl|oklch)\(/gi,
    );

    // Assert
    expect(written).toEqual(fillsOf(icon).map(([, colour]) => colour));
  });
});
