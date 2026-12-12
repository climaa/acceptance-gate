import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { parseFeatureSource } from '@gate/manual-kit';
import { StepList } from '@gate/ui';
import { toStepItems } from '@/components/steps';

/**
 * A fixture, never a published feature: none of the three holds a DataTable, so
 * the reference pages do not change, and this is the one place a step with a
 * table is rendered through the app's own mapping.
 */
const FIXTURE = [
  'Feature: Fixture',
  '  Scenario: A step that carries data',
  '    Given these screenshot sets',
  '      | label           | branch     |',
  '      | main-2026-08-24 | feat/links |',
  '      | main-2026-08-17 | main       |',
  '    When I visit the console',
].join('\n');

function renderFixture() {
  const steps = parseFeatureSource(FIXTURE, 'fixture.feature').scenarios[0]?.steps ?? [];
  return renderToStaticMarkup(createElement(StepList, { steps: toStepItems(steps) }));
}

describe('toStepItems', () => {
  it('renders a step’s DataTable as a Table in that step’s slot', () => {
    // Arrange
    const html = renderFixture();

    // Act
    const [given, when] = html.split('<li').slice(1);

    // Assert
    expect(given).toContain('class="ds-step-list__slot"');
    expect(given).toMatch(/<table role="table" aria-label="Given these screenshot sets"/);
    expect(when).not.toContain('<table');
  });

  it('draws the first row as the header and the rest as body rows', () => {
    // Arrange
    const html = renderFixture();

    // Act
    const head = html.match(/<thead[^]*?<\/thead>/)?.[0] ?? '';
    const body = html.match(/<tbody[^]*?<\/tbody>/)?.[0] ?? '';

    // Assert
    expect(
      head
        .match(/<th [^>]*>([^<]*)</g)
        ?.map((th) => th.replace(/.*>/, '').replace('<', '')),
    ).toEqual(['label', 'branch']);
    expect(body.match(/<tr /g)).toHaveLength(2);
    expect(body).toContain('main-2026-08-17');
  });

  it('gives a step with no table no slot, so its markup is as before', () => {
    // Arrange
    const steps =
      parseFeatureSource(FIXTURE, 'fixture.feature').scenarios[0]?.steps ?? [];

    // Act
    const [, when] = toStepItems(steps);

    // Assert
    expect(when).toEqual({
      keyword: 'When',
      meaning: 'Action',
      text: 'I visit the console',
    });
    expect(when && 'slot' in when).toBe(false);
  });
});
