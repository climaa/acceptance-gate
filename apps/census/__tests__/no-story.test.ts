import { describe, expect, it } from 'vitest';

import { FEATURE_MAP, NO_STORY } from '@/lib/features.ts';
import { deriveGaps, type VisualSubjects } from '@/lib/gaps.ts';
import type { DimensionValue, Workspace } from '@/lib/measurement.ts';

/**
 * A component that draws no pixels a capture can hold is declared in `noStory`,
 * and census files no story-missing gap for it: a story would photograph an
 * empty frame, or pixels that depend on the capturing machine's GPU.
 */
const notApplicable = (dimension: DimensionValue['dimension']): DimensionValue =>
  ({ dimension, state: 'not-applicable', reason: 'n/a' }) as DimensionValue;

function app(name: string, path: string): Workspace {
  return {
    name,
    path,
    category: 'apps',
    dimensions: {
      code: notApplicable('code'),
      visual: notApplicable('visual'),
      acceptance: notApplicable('acceptance'),
      health: notApplicable('health'),
    },
  } as Workspace;
}

const unstoried = (...names: string[]): VisualSubjects => ({
  incomplete: [],
  unstoried: names,
  routes: [],
});

describe('deriveGaps with components exempt from a story', () => {
  it('files no story-missing gap for a declared component, and keeps the others', () => {
    // Arrange
    const blog = app('@gate/blog', 'apps/blog');
    const subjects = { 'apps/blog': unstoried('SiteAnalytics', 'MermaidDiagram') };
    const map = { ...FEATURE_MAP, noStory: { 'apps/blog': ['SiteAnalytics'] } };

    // Act
    const gaps = deriveGaps([blog], subjects, map);

    // Assert
    expect(gaps.map((g) => g.id)).toEqual(['story-missing:apps/blog:MermaidDiagram']);
  });

  it('still files the gap of a component another workspace exempts', () => {
    // Arrange
    const blog = app('@gate/blog', 'apps/blog');
    const subjects = { 'apps/blog': unstoried('SiteAnalytics') };
    const map = { ...FEATURE_MAP, noStory: { 'apps/census': ['SiteAnalytics'] } };

    // Act
    const gaps = deriveGaps([blog], subjects, map);

    // Assert
    expect(gaps.map((g) => g.id)).toEqual(['story-missing:apps/blog:SiteAnalytics']);
  });

  it("exempts every app's SiteAnalytics under this repository's map", () => {
    // Arrange
    const apps = Object.keys(NO_STORY).map((path) => app(`@gate/${path}`, path));
    const subjects = Object.fromEntries(
      apps.map((ws) => [ws.path, unstoried('SiteAnalytics')]),
    );

    // Act
    const gaps = deriveGaps(apps, subjects);

    // Assert
    expect(Object.keys(NO_STORY)).toEqual([
      'apps/blog',
      'apps/census',
      'apps/manual',
      'apps/visual-diff-ui',
    ]);
    expect(gaps).toEqual([]);
  });

  it("exempts census's WebGL Scene under this repository's map, and keeps its other gaps", () => {
    // Arrange
    const census = app('@gate/census', 'apps/census');
    const subjects = { 'apps/census': unstoried('Scene', 'FilteredFrame') };

    // Act
    const gaps = deriveGaps([census], subjects);

    // Assert
    expect(gaps.map((g) => g.id)).toEqual(['story-missing:apps/census:FilteredFrame']);
  });

  it("exempts visual-diff-ui's data readers under this repository's map, and keeps its other gaps", () => {
    // Arrange
    const consoleApp = app('@gate/visual-diff-ui', 'apps/visual-diff-ui');
    const subjects = {
      'apps/visual-diff-ui': unstoried(
        'ReportContents',
        'ComparisonContents',
        'ShotContents',
        'ReportTemplate',
      ),
    };

    // Act
    const gaps = deriveGaps([consoleApp], subjects);

    // Assert
    expect(gaps.map((g) => g.id)).toEqual([
      'story-missing:apps/visual-diff-ui:ReportTemplate',
    ]);
  });
});
