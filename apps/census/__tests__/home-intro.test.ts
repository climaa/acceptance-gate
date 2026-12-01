import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { HomeScreen } from '@/components/HomeScreen';
import { homeView } from '@/lib/home.ts';
import { sample, SAMPLE_DAY } from './sample.ts';

const DAY = 86_400_000;

const home = (now: number) =>
  renderToStaticMarkup(
    createElement(HomeScreen, {
      view: homeView(sample(), now),
    }),
  );

describe('the home intro', () => {
  it('puts the stale notice after the intro and before the Summary, so the header row can span it', () => {
    // Arrange
    const now = SAMPLE_DAY + 21 * DAY;

    // Act
    const html = home(now);

    // Assert
    expect(html).toMatch(
      /class="census-tools"[^]*?<\/div><p class="census-stale"[^]*?class="ds-highlights ds-highlights--collapsed census-summary"/,
    );
  });

  it('ends at the tools line when the measurement is fresh', () => {
    // Arrange
    const now = SAMPLE_DAY;

    // Act
    const html = home(now);

    // Assert
    expect(html).not.toContain('census-stale');
  });
});
