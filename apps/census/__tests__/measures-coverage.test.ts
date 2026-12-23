import { describe, expect, it } from 'vitest';

import { measuresCoverage } from '@/lib/collect/code.ts';
import { testsAt } from '@/lib/discover.ts';

const CONFIG = 'packages/logger/vitest.config.ts';
const EXTENDS = `import { defineConfig, mergeConfig } from 'vitest/config';
import { preset } from '../../vitest.shared.mjs';
export default mergeConfig(preset, defineConfig({ test: { environment: 'node' } }));`;
const preset = (coverage: string) =>
  `export const preset = defineConfig({ test: { ${coverage} } });`;

const reader = (files: Record<string, string>) => (path: string) => files[path];

describe('measuresCoverage', () => {
  it('is true for a config with its own block', () => {
    // Arrange
    const read = reader({ [CONFIG]: 'test: { coverage: { enabled: true } }' });

    // Act
    const measures = measuresCoverage(CONFIG, read);

    // Assert
    expect(measures).toBe(true);
  });

  it('is true for a config whose shared preset turns coverage on', () => {
    // Arrange
    const read = reader({
      [CONFIG]: EXTENDS,
      'vitest.shared.mjs': preset("coverage: { enabled: true, reporter: ['json'] }"),
    });

    // Act
    const measures = measuresCoverage(CONFIG, read);

    // Assert
    expect(measures).toBe(true);
  });

  // The other presets only add a reporter: the suite still leaves no coverage.
  it.each([
    {
      shared: 'only sets a reporter',
      source: preset("coverage: { reporter: ['json'] }"),
    },
    { shared: 'turns it off', source: preset('coverage: { enabled: false }') },
    {
      shared: 'enables something else',
      source: preset("typecheck: { enabled: true }, coverage: { reporter: ['json'] }"),
    },
    { shared: 'names none', source: preset('testTimeout: 1') },
    {
      shared: 'only comments it',
      source: '// coverage: { enabled: true }\nexport const preset = {};',
    },
  ])('is false for a config whose shared preset $shared', ({ source }) => {
    // Arrange
    const read = reader({ [CONFIG]: EXTENDS, 'vitest.shared.mjs': source });

    // Act
    const measures = measuresCoverage(CONFIG, read);

    // Assert
    expect(measures).toBe(false);
  });

  it('is false when the preset, or the config itself, is not there', () => {
    // Arrange
    const noPreset = reader({ [CONFIG]: EXTENDS });
    const nothing = reader({});

    // Act
    const measures = [noPreset, nothing].map((read) => measuresCoverage(CONFIG, read));

    // Assert
    expect(measures).toEqual([false, false]);
  });
});

describe('testsAt', () => {
  it('discovers the coverage a shared preset turns on', () => {
    // Arrange
    const files: Record<string, string> = {
      'packages/logger/package.json': '{ "devDependencies": { "vitest": "5" } }',
      [CONFIG]: EXTENDS,
      'vitest.shared.mjs': preset('coverage: { enabled: true }'),
    };
    const input = {
      files: Object.keys(files),
      read: (path: string) => files[path] ?? null,
    };

    // Act
    const tests = testsAt(input, 'packages/logger');

    // Assert
    expect(tests.coverage).toBe(true);
  });
});
