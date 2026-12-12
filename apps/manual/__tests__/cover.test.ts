import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import IndexPage from '@/app/page';
import { IndexScreen, type IndexScreenProps } from '@/components/IndexScreen';
import { INDEX_LEAD, REFERENCE } from '@/content/intros';
import { TOUR_POSTER } from '@/content/screenshots';
import { TOUR, TOUR_SECONDS, TOUR_TITLE, tourTask } from '@/content/tour';
import { coverProps } from '@/lib/cover';
import { MANUAL_PAGES } from '@/lib/allowlist';
import { PRODUCT } from '@/lib/product';
import { SITE_TITLE } from '@/lib/site';

// The tour card's Play is a client component reaching for the app router, which
// a server render outside Next does not mount.
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

/** The visible text of some markup, tags dropped and whitespace collapsed. */
const textOf = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

const renderScreen = (props: IndexScreenProps) =>
  renderToStaticMarkup(createElement(IndexScreen, props));

/**
 * `/`, the cover: the manual's title and one sentence, one tour card, then the
 * reference pages with one line each and their scenario counts.
 */
describe('the cover, as its props', () => {
  it('names the product, promises its one line and offers its one tour', () => {
    // Arrange: the product, as lib/product.ts writes it.

    // Act
    const { title, promise, tour } = coverProps();

    // Assert
    expect(title).toBe(SITE_TITLE);
    expect(promise).toBe(INDEX_LEAD[0]);
    expect(tour).toEqual({
      poster: TOUR_POSTER,
      title: TOUR_TITLE,
      task: tourTask(TOUR),
      steps: TOUR.length,
      seconds: TOUR_SECONDS,
      href: '/start',
    });
  });

  it("counts each reference page's scenarios from the kit's pins", () => {
    // Arrange: the published pages and their pins.

    // Act
    const { reference } = coverProps();

    // Assert
    expect(reference).toEqual(
      MANUAL_PAGES.map((page) => ({
        href: `/${page.slug}`,
        name: REFERENCE[page.slug].name,
        line: REFERENCE[page.slug].line,
        scenarios: page.expectedScenarios,
      })),
    );
  });

  it('says the tour in one sentence, its steps in order', () => {
    // Arrange
    const steps = [{ title: 'Open it' }, { title: 'Read the Verdict' }];

    // Act
    const task = tourTask(steps);

    // Assert
    expect(task).toBe('Open it, read the Verdict.');
  });

  it("is the tour card's body on the product", () => {
    // Arrange: PRODUCT's one tour.

    // Act
    const [tour] = PRODUCT.tours;

    // Assert
    expect(tour?.task).toBe(
      'Open the console, ask for a comparison, read the verdict, look closely at one change, work through the rest.',
    );
  });
});

describe('the cover, rendered', () => {
  const props: IndexScreenProps = {
    title: 'A manual',
    promise: 'One line.',
    tour: {
      poster: { light: '/l.jpg', dark: '/d.jpg', width: 4, height: 3, alt: 'A poster.' },
      title: 'A tour',
      task: 'Do one thing.',
      steps: 3,
      seconds: 40,
      href: '/start',
    },
    reference: [
      { href: '/one', name: 'Page one', line: 'What one covers.', scenarios: 42 },
      { href: '/two', name: 'Page two', line: 'What two covers.', scenarios: 1 },
    ],
  };

  it('reads title, line, tour card, then the reference, in that order', () => {
    // Arrange: props above.

    // Act
    const text = textOf(renderScreen(props));

    // Assert
    const order = [
      'A manual',
      'One line.',
      'Tour · 3 steps · about 40 s',
      'A tour',
      'Do one thing.',
      'Play the tour',
      'Read it',
      'Reference',
      'Page one',
      'What one covers.',
      '42 scenarios',
      'Page two',
      'What two covers.',
      '1 scenario',
    ];
    const at = order.map((needle) => text.indexOf(needle));
    expect(at.every((index) => index >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(text).not.toContain('1 scenarios');
  });

  it('heads the page once, the tour under it, the reference by its own heading', () => {
    // Arrange: props above.

    // Act
    const html = renderScreen(props);

    // Assert
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toMatch(/<h2[^>]*>A tour<\/h2>/);
    expect(html).toMatch(/<h2[^>]*id="reference"[^>]*>Reference<\/h2>/);
    expect(html).toContain('aria-labelledby="reference"');
  });

  it('links the tour to read and each reference page by its address', () => {
    // Arrange: props above.

    // Act
    const html = renderScreen(props);

    // Assert
    const hrefs = [...html.matchAll(/<a[^>]*href="([^"]+)"/g)].map(([, href]) => href);
    expect(hrefs).toEqual(['/start', '/one', '/two']);
  });

  it('is what / renders', () => {
    // Arrange: the route.

    // Act
    const text = textOf(renderToStaticMarkup(IndexPage()));

    // Assert
    expect(text).toContain(INDEX_LEAD[0]);
    expect(text).toContain('Tour · 5 steps · about 90 s');
    for (const page of MANUAL_PAGES) {
      expect(text).toContain(REFERENCE[page.slug].name);
      expect(text).toContain(`${page.expectedScenarios} scenarios`);
    }
  });
});
