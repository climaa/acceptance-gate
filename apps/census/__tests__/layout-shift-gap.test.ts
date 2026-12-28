import { describe, expect, it } from 'vitest';

import { visualHeadline } from '@/lib/assemble.ts';
import { gapRows } from '@/lib/filter.ts';
import { gapPrompt } from '@/lib/gap-prompt.ts';
import { deriveGaps } from '@/lib/gaps.ts';
import { openUrls } from '@/lib/layout-shift.ts';
import type { LayoutShift, Measurement } from '@/lib/measurement.ts';
import { workspaceView } from '@/lib/workspace.ts';
import { sample } from './sample';
import { shiftOf, SLUG, slugShift } from './shift-samples';

/** The sample with a layout shift on the blog, and the gaps it opens. */
function shifted(layoutShift: LayoutShift): Measurement {
  const { measurement } = structuredClone(sample());
  const blog = measurement.workspaces.find((ws) => ws.path === 'apps/blog')!;
  Object.assign(blog.dimensions.visual, { layoutShift });
  const gaps = deriveGaps([blog], {}).filter((gap) => gap.kind === 'layout-shift');
  return { ...measurement, gaps: [...measurement.gaps, ...gaps] };
}

const TWO_OPEN = slugShift({
  '/blog/a': [0.12, 0.12],
  '/blog/b': [0, [0.1, 0.242]],
  '/blog/c': [0.2, 0],
});
const shiftGapsOf = (m: Measurement) => m.gaps.filter((g) => g.kind === 'layout-shift');

describe('the layout-shift gap', () => {
  it('is one per route, whatever the number of its open addresses, titled by the worst', () => {
    // Act
    const gaps = shiftGapsOf(shifted(TWO_OPEN));

    // Assert
    expect(gaps).toEqual([
      {
        id: 'layout-shift:apps/blog:/blog/[slug]',
        dimension: 'visual',
        workspace: '@gate/blog',
        kind: 'layout-shift',
        subject: SLUG,
        title: '@gate/blog: /blog/[slug] shifts 0.242 when responses arrive late',
      },
    ]);
  });

  it('is none for a route fixed here and not released', () => {
    // Act
    const gaps = shiftGapsOf(shifted(slugShift({ '/blog/a': [0.173, 0.02] })));

    // Assert
    expect(gaps).toEqual([]);
  });

  it('lowers the Visual headline: a dimension with a gap is not whole', () => {
    // Arrange
    const { measurement } = sample();

    // Act
    const headline = visualHeadline(shifted(TWO_OPEN));

    // Assert
    expect(headline).not.toBeNull();
    expect(headline).toBeLessThan(visualHeadline(measurement)!);
  });
});

describe('the command a layout-shift gap copies', () => {
  const urls = [
    { url: '/blog/b', value: 0.242, viewport: 'desktop' as const, moved: 'main > p' },
    { url: '/blog/a', value: 0.12, viewport: 'mobile' as const },
  ];
  const gap = { kind: 'layout-shift', subject: SLUG, title: 'x' };

  it('names the route, each open address, what moved, and how to check it again', () => {
    // Act
    const prompt = gapPrompt({ ...gap, urls }, 'apps/blog');

    // Assert
    expect(prompt).toBe(
      '/sc:implement keep /blog/[slug] in apps/blog still while its responses arrive late, at a layout shift of 0.1 or less (/blog/b reads 0.242 on desktop, where main > p moved; /blog/a reads 0.12 on mobile): an element named here is what moved, not what pushed it, so look for what arrives late before it with no space reserved, and reserve it. Re-check it locally from an acceptance-gate checkout: node apps/census/scripts/layout-shift.mjs --app apps/blog --source local --root <this checkout> --in <in.json> --out <out.json>, where in.json holds {"serve": <the serve entry of the app>, "routes": {"local":["/blog/[slug]"]}, "asked": ["/blog/b","/blog/a"]} and the serve entry is in apps/census/serve.json or this checkout\'s census.config.json',
    );
  });

  it('still names the route when no address is given', () => {
    // Act
    const prompt = gapPrompt(gap, 'apps/blog');

    // Assert
    expect(prompt).toContain('keep /blog/[slug] in apps/blog still');
    expect(prompt).toContain('0.1 or less: an element');
  });

  it('is the same, with the addresses, on the gap list and on the workspace page', () => {
    // Arrange
    const measurement = shifted(TWO_OPEN);
    const id = 'layout-shift:apps/blog:/blog/[slug]';

    // Act
    const listed = gapRows(measurement).find((row) => row.id === id)?.prompt;
    const view = workspaceView(measurement, 'blog');
    const onPage = view?.gaps.groups
      .flatMap((group) => group.rows)
      .find((row) => row.id === id)?.prompt;

    // Assert
    expect(listed).toContain('/blog/b reads 0.242 on desktop; /blog/a reads 0.12');
    expect(listed).not.toContain('/blog/c reads');
    expect(onPage).toBe(listed);
  });
});

describe('openUrls', () => {
  it('gives the element that moved, and nothing for a gap of another kind', () => {
    // Arrange
    const measurement = shifted(
      shiftOf(
        {
          state: 'measured',
          routes: [
            {
              state: 'asked',
              route: '/',
              urls: [
                { state: 'measured', url: '/', mobile: 0.2, desktop: 0.2, moved: 'main' },
              ],
            },
          ],
          unmatched: [],
        },
        undefined,
      ),
    );
    const blog = measurement.workspaces.find((ws) => ws.path === 'apps/blog')!;

    // Act
    const own = openUrls(blog, { kind: 'layout-shift', subject: '/' });
    const other = openUrls(blog, { kind: 'story-missing', subject: '/' });

    // Assert
    expect(own).toEqual([{ url: '/', value: 0.2, viewport: 'mobile', moved: 'main' }]);
    expect(other).toEqual([]);
  });
});
