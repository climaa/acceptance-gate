// @vitest-environment jsdom
//
// jsdom because the subject writes `lang` on a real element. preview.test.ts
// reaches applyLocale through the decorator; this file reaches the one thing the
// decorator cannot: `initialLang`, which is read when the module loads. Each case
// sets up the document first and imports a fresh copy of the module after it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const loadLocale = async () => {
  vi.resetModules();
  return import('../.storybook/locale');
};

beforeEach(() => {
  document.documentElement.removeAttribute('lang');
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('lang');
});

describe('applyLocale', () => {
  it('writes the locale it is given as lang', async () => {
    // Arrange
    const { applyLocale } = await loadLocale();

    // Act
    applyLocale('es');

    // Assert
    expect(document.documentElement.getAttribute('lang')).toBe('es');
  });

  it('puts back the lang the page loaded with, not an empty one', async () => {
    // Arrange
    document.documentElement.setAttribute('lang', 'en');
    const { applyLocale } = await loadLocale();
    applyLocale('es');

    // Act
    applyLocale(undefined);

    // Assert
    expect(document.documentElement.getAttribute('lang')).toBe('en');
  });

  it('removes lang when the module loaded with no document to read', async () => {
    // Arrange
    const root = document.createElement('html');
    root.setAttribute('lang', 'es');
    vi.stubGlobal('document', undefined);
    const { applyLocale } = await loadLocale();

    // Act
    applyLocale(undefined, root);

    // Assert
    expect(root.hasAttribute('lang')).toBe(false);
  });
});
