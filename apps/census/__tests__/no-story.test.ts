import { describe, expect, it } from 'vitest';

import { FEATURE_MAP, noStoryField } from '@/lib/features.ts';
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

  it('files none for a component declared with its reason', () => {
    // Arrange
    const blog = app('@gate/blog', 'apps/blog');
    const subjects = { 'apps/blog': unstoried('SiteAnalytics', 'MermaidDiagram') };
    const map = {
      ...FEATURE_MAP,
      noStory: { 'apps/blog': { SiteAnalytics: 'Draws nothing.' } },
    };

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

  it("exempts next-kit's SiteAnalytics under this repository's map", () => {
    // Arrange
    const kit = app('@gate/next-kit', 'packages/next-kit');
    const subjects = { 'packages/next-kit': unstoried('SiteAnalytics') };

    // Act
    const gaps = deriveGaps([kit], subjects);

    // Assert
    expect(gaps).toEqual([]);
  });

  it("exempts storybook-kit's docs container under this repository's map, and keeps its other gaps", () => {
    // Arrange
    const kit = app('@gate/storybook-kit', 'packages/storybook-kit');
    const subjects = {
      'packages/storybook-kit': unstoried('Mermaid', 'ThemedDocsContainer'),
    };

    // Act
    const gaps = deriveGaps([kit], subjects);

    // Assert
    expect(gaps.map((g) => g.id)).toEqual([
      'story-missing:packages/storybook-kit:Mermaid',
    ]);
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
        'ConsoleContents',
        'SetContents',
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

/** What the measurement records, so a page can say what it left out and why. */
describe('noStoryField', () => {
  const map = { noStory: { 'apps/blog': { Beacon: 'Draws nothing.', Card: 'Moved.' } } };

  it('records the exempt components that lack a story, each with its reason', () => {
    // Act
    const field = noStoryField(map, 'apps/blog', ['Beacon', 'Post']);

    // Assert
    expect(field).toEqual({
      noStory: [{ component: 'Beacon', reason: 'Draws nothing.' }],
    });
  });

  it('records a component declared in a bare list without a reason', () => {
    // Act
    const field = noStoryField({ noStory: { 'apps/blog': ['Beacon'] } }, 'apps/blog', [
      'Beacon',
    ]);

    // Assert
    expect(field).toEqual({ noStory: [{ component: 'Beacon' }] });
  });

  it('writes no field when none is exempt, or the workspace declares none', () => {
    // Act & Assert
    expect(noStoryField(map, 'apps/blog', ['Post'])).toEqual({});
    expect(noStoryField(map, 'apps/web', ['Beacon'])).toEqual({});
    expect(noStoryField({}, 'apps/blog', ['Beacon'])).toEqual({});
  });
});
