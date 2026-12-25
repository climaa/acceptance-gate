import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TestPyramid, type PyramidBand } from '@gate/ui-extend';
import { describe, expect, it } from 'vitest';
import { PyramidFigure } from '../.storybook/census-pyramid';

/**
 * Storybook swaps census's `@/app/_components/PyramidScene` for this file, so a
 * screen story draws the flat pyramid and never the WebGL scene: a capture must
 * not depend on the GPU of the machine that takes it. The swap only holds if the
 * stand-in answers the same export and draws exactly the figure the scene sits
 * on — the bands it was handed, nothing added, nothing dropped. Server-rendered:
 * the figure has no effects, so the markup is everything a capture sees.
 */

const BANDS: PyramidBand[] = [
  { dimension: 'code', label: 'Code · vitest cases', count: 3550 },
  { dimension: 'visual', label: 'Visual · screenshots', count: 286 },
  { dimension: 'acceptance', label: 'Acceptance · scenarios', count: 88 },
];

const figure = (bands: PyramidBand[]) =>
  renderToStaticMarkup(createElement(PyramidFigure, { bands }));

describe('the pyramid a census screen story draws', () => {
  it('is the flat figure for the same bands, in the same order, with no scene laid over it', () => {
    // Arrange & Act
    const html = figure(BANDS);

    // Assert
    expect(html).toBe(renderToStaticMarkup(createElement(TestPyramid, { bands: BANDS })));
  });

  it('draws one band per level', () => {
    // Arrange & Act
    const html = figure(BANDS);

    // Assert
    expect(html.match(/<polygon /g)).toHaveLength(BANDS.length);
  });

  it('draws an empty figure, not an error, when census has no bands yet', () => {
    // Arrange & Act
    const html = figure([]);

    // Assert
    expect({ bands: html.match(/<polygon /g), counts: html.match(/<li /g) }).toEqual({
      bands: null,
      counts: null,
    });
  });
});
