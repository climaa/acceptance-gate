import { describe, expect, it } from 'vitest';

import { FEATURE_MAP } from '@/lib/features.ts';
import { searchIndex } from '@/lib/search.ts';
import { sample } from './sample';

const COMMIT = '0514dc9a3f6e2b7c8d1e4f5a6b7c8d9e0f1a2b3c';
const BLOB = `https://github.com/climaa/acceptance-gate/blob/${COMMIT}`;

describe('searchIndex', () => {
  const index = searchIndex(sample().measurement);
  const of = (kind: string) => index.entries.filter((e) => e.kind === kind);

  it('holds every workspace, linked to its directory at the commit', () => {
    // Assert
    expect(of('workspace')).toHaveLength(12);
    const ui = of('workspace').find((e) => e.title === '@gate/ui');
    expect(ui?.meta).toBe('packages');
    expect(index.hrefs[ui!.id]).toBe('/ui');
  });

  it('holds every measured file under its repository path', () => {
    // Act
    const files = of('file');

    // Assert
    expect(files).toHaveLength(36);
    const badge = files.find((e) => e.title === 'packages/ui/src/atoms/Badge/Badge.tsx');
    expect(badge?.meta).toBe('@gate/ui');
    expect(index.hrefs[badge!.id]).toBe(`${BLOB}/packages/ui/src/atoms/Badge/Badge.tsx`);
  });

  it('holds a component for each PascalCase file, with its group', () => {
    // Act
    const components = of('component').map((e) => [e.title, e.meta]);

    // Assert
    expect(components).toHaveLength(32);
    expect(components).toContainEqual(['PanZoom', 'organisms · @gate/ui']);
    expect(components).toContainEqual(['Badge', 'atoms · @gate/ui']);
    expect(components).toContainEqual(['RunPanel', 'components · @gate/visual-diff-ui']);
    expect(components.map(([title]) => title)).not.toContain('below-floor');
  });

  it('holds every gap, leading to its row on its dimension’s page', () => {
    // Act
    const gaps = of('gap');

    // Assert
    expect(gaps).toHaveLength(57);
    expect(gaps[0]).toMatchObject({
      title: '@gate/links: measure coverage',
      meta: 'unmeasured-workspace',
    });
    expect(index.hrefs[gaps[0]!.id]).toBe(
      '/dimension/code#gap-unmeasured-workspace%3Apackages%2Flinks',
    );
  });

  it('holds each feature an app is visited by, linked to its file', () => {
    // Act
    const scenarios = of('scenario');

    // Assert
    expect(scenarios.map((e) => e.title)).toContain('visual-diff-shot');
    expect(scenarios).toHaveLength(9);
    expect(index.hrefs[scenarios[0]!.id]).toBe(
      `${BLOB}/apps/e2e/features/acceptance/visual-diff-console.feature`,
    );
  });

  it('gives every entry a unique id and an address', () => {
    // Act
    const ids = index.entries.map((e) => e.id);

    // Assert
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => index.hrefs[id] !== undefined)).toBe(true);
  });
});

describe("searchIndex with another repository's feature map", () => {
  it('files a feature the map calls local under features/local', () => {
    // Arrange
    const map = { ...FEATURE_MAP, localFeatures: ['visual-diff-console'] };

    // Act
    const index = searchIndex(sample().measurement, map);

    // Assert
    expect(index.hrefs['scenario:visual-diff-console']).toBe(
      `${BLOB}/apps/e2e/features/local/visual-diff-console.feature`,
    );
  });
});
