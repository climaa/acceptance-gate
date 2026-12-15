// @vitest-environment jsdom
import axe from 'axe-core';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import type { StillsManifest } from '@gate/manual-kit';
import StartPage from '@/app/start/page';
import { playLine, videoCaption, videoLine } from '@/components/StartScreen';
import { TOUR, TOUR_LEAD, TOUR_TITLE, TOUR_VIDEO } from '@/content/tour';
import { PRODUCT } from '@/lib/product';
import { tourSeconds } from '@/lib/duration';
import { startProps } from '@/lib/start';
import { STILLS } from '@/lib/stills';

/** The visible text of some markup, tags dropped and whitespace collapsed. */
const textOf = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

const render = () => renderToStaticMarkup(StartPage());

/**
 * `/start` reads each tour step with its still and numbered callouts: the
 * still's files and boxes from the committed manifest, the words from the tour.
 */
describe('/start, as its props', () => {
  it('leads with the tour title, its lead and its computed length', () => {
    // Arrange: the tour and its stills, as committed.

    // Act
    const { title, lead, seconds } = startProps();

    // Assert
    expect(title).toBe(TOUR_TITLE);
    expect(lead).toBe(TOUR_LEAD);
    expect(seconds).toBe(Math.round(tourSeconds(TOUR)));
  });

  it("gives every step its own still from the manifest, at the manifest's viewport", () => {
    // Arrange
    const stills = STILLS.stills;

    // Act
    const { steps } = startProps();

    // Assert
    expect(
      steps.map(({ still }) => [still.light, still.dark, still.width, still.height]),
    ).toEqual(
      stills.map((still) => [
        still.files.light,
        still.files.dark,
        still.viewport.width,
        still.viewport.height,
      ]),
    );
    expect(steps.map(({ still }) => still.alt)).toEqual(TOUR.map((step) => step.alt));
  });

  it("labels each callout as the tour does and places it on the manifest's box", () => {
    // Arrange
    const expected = TOUR.map((step, index) =>
      step.callouts.map((callout, at) => ({
        label: callout.label,
        box: STILLS.stills[index]!.callouts.find((one) => one.n === at + 1)!.box,
      })),
    );

    // Act
    const { steps } = startProps();

    // Assert
    expect(steps.map((step) => step.callouts)).toEqual(expected);
  });

  it('refuses a tour step the manifest has no still for, and says which', () => {
    // Arrange: the manifest without step 3's still.
    const manifest: StillsManifest = {
      ...STILLS,
      stills: STILLS.stills.filter((still) => still.id !== 'start/3'),
    };

    // Act
    const build = () => startProps(manifest);

    // Assert
    expect(build).toThrowError(/No still "start\/3"/);
  });

  it('refuses a still with no box for one of its callouts, and says which', () => {
    // Arrange: step 2's still without its third callout.
    const manifest: StillsManifest = {
      ...STILLS,
      stills: STILLS.stills.map((still) =>
        still.id === 'start/2'
          ? { ...still, callouts: still.callouts.filter((one) => one.n !== 3) }
          : still,
      ),
    };

    // Act
    const build = () => startProps(manifest);

    // Assert
    expect(build).toThrowError(/"start\/2" has no box for callout 3/);
  });
});

describe('/start, rendered', () => {
  it('shows both themes of every still, wide and cut for a phone', () => {
    // Arrange
    const html = render();

    // Act
    const sources = [...html.matchAll(/<img[^>]*src="([^"]+)"/g)].map(([, src]) => src);

    // Assert: each still twice, wide and the phone's cut.
    for (const still of STILLS.stills) {
      expect(sources.filter((src) => src === still.files.light)).toHaveLength(2);
      expect(sources.filter((src) => src === still.files.dark)).toHaveLength(2);
    }
  });

  it("lists every step's callouts, in order, under its still", () => {
    // Arrange
    const text = textOf(render());

    // Act
    const labels = TOUR.flatMap((step) => step.callouts.map((callout) => callout.label));
    const positions = labels.map((label) => text.indexOf(label));

    // Assert
    expect(positions.every((at) => at >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it('offers Play with how many steps, how long, and that it plays no sound', () => {
    // Arrange
    const text = textOf(render());

    // Act
    const line = playLine(TOUR.length, startProps().seconds);

    // Assert
    expect(line).toBe('5 steps · about 92 s · captions on, no sound');
    expect(text).toContain(`Play the tour ${line}`);
  });

  it('offers the narrated export beside Play as its poster, a link to YouTube', () => {
    // Arrange
    const html = render();

    // Act
    const link = html.match(/<a[^>]*class="[^"]*ds-video-facade__link[^"]*"[^>]*>/);

    // Assert
    expect(link?.[0]).toContain(`href="${TOUR_VIDEO.youtube}"`);
    expect(link?.[0]).toContain('aria-label="Watch it narrated on YouTube (0:28)"');
    expect(html).toContain(`src="${TOUR_VIDEO.poster.src}"`);
    expect(textOf(html)).toContain('Narrated · 0:28 · on YouTube');
    expect(PRODUCT.tours[0]?.video).toEqual({ youtube: TOUR_VIDEO.youtube });
  });

  it('asks nothing of the video host until a press', () => {
    // Arrange
    const html = render();

    // Act
    const hosts = html.match(/youtube-nocookie|<iframe/g);

    // Assert
    expect(hosts).toBeNull();
  });

  it('plays the cookieless embed of the same video, captions on', () => {
    // Arrange
    const id = new URL(TOUR_VIDEO.youtube).pathname.slice(1);

    // Act
    const embed = new URL(TOUR_VIDEO.embed);

    // Assert
    expect(embed.host).toBe('www.youtube-nocookie.com');
    expect(embed.pathname).toBe(`/embed/${id}`);
    expect(embed.searchParams.get('cc_load_policy')).toBe('1');
  });

  it('writes the export length as minutes and seconds', () => {
    // Arrange: a video past a minute.

    // Act
    const line = videoLine(75);

    // Assert
    expect(line).toBe('Watch it narrated on YouTube (1:15)');
    expect(videoCaption(75)).toBe('Narrated · 1:15 · on YouTube');
  });

  it('says one step in the singular', () => {
    // Arrange: a tour of one step.

    // Act
    const line = playLine(1, 12);

    // Assert
    expect(line).toBe('1 step · about 12 s · captions on, no sound');
  });

  it('serves Play enabled and the page read: nothing plays before a press', () => {
    // Arrange
    const html = render();

    // Act
    const button = html.match(/<button[^>]*>(?:(?!<\/button>).)*Play the tour/s)?.[0];

    // Assert
    expect(button).not.toMatch(/disabled=""/);
    expect(html).not.toContain('aria-label="Tour playback"');
  });

  it("carries each step's callout holds at 1×, the tour's length summed", () => {
    // Arrange
    const { holds, seconds } = startProps();

    // Act
    const total = holds.flat().reduce((a, b) => a + b, 0);

    // Assert
    expect(holds.map((step) => step.length)).toEqual(
      TOUR.map((step) => step.callouts.length),
    );
    expect(Math.round(total)).toBe(seconds);
  });
});

describe('/start, read', () => {
  let container: HTMLDivElement | undefined;

  afterEach(() => {
    container?.remove();
    container = undefined;
    document.documentElement.removeAttribute('data-theme');
  });

  it.each(['light', 'dark'])(
    'has no axe violations as served, before any press, %s theme',
    async (theme) => {
      // Arrange: the page's markup as the server sends it, in the theme asked.
      document.documentElement.setAttribute('data-theme', theme);
      container = document.createElement('div');
      container.innerHTML = render();
      document.body.append(container);

      // Act
      const results = await axe.run(container, {
        runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
      });

      // Assert
      const summary = results.violations
        .map((v) => `${v.id} (${v.nodes.length})`)
        .join(', ');
      expect(results.violations, `accessibility violations: ${summary}`).toEqual([]);
    },
  );
});
