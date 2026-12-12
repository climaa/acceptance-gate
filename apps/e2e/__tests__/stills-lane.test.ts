import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import type { Product, Still, StillsManifest, Tour } from '@gate/manual-kit';

import {
  LaneError,
  fitScroll,
  laneRefusals,
  mergeStills,
  readLaneRequest,
  readManifest,
  roundBox,
  selectTours,
  settledProblems,
  stillFile,
  stillLine,
  targetLabel,
  targetProblem,
  totalLine,
  unionBox,
  writeLane,
  type Taken,
} from '../support/stills-lane';

const STEP = {
  title: 'Open the console',
  lede: 'It opens on the sets.',
  anchor: {
    feature: 'visual-diff-console',
    scenario: 'The console lists the screenshot sets',
  },
  path: '/',
  callouts: [{ label: 'The sets', target: { role: 'table', name: 'Screenshot sets' } }],
  alt: 'The sets.',
  narration: 'It opens on the sets.',
};

const TOUR: Tour = { slug: 'start', title: 'Start', task: 'Look.', steps: [STEP] };

const PRODUCT: Product = {
  slug: 'visual-diff',
  title: 'Console',
  promise: 'See what moved.',
  locales: ['en'],
  stillViewport: { width: 1280, height: 820 },
  asks: [],
  pages: [],
  tours: [TOUR, { ...TOUR, slug: 'review' }],
};

const BOX = { x: 45, y: 425, width: 712, height: 300 };

function still(overrides: Partial<Still> = {}): Still {
  return {
    id: 'start/1',
    locale: 'en',
    path: '/',
    viewport: { width: 1280, height: 820 },
    files: {
      light: '/stills/visual-diff/start/1-light.webp',
      dark: '/stills/visual-diff/start/1-dark.webp',
    },
    bytes: { light: 1000, dark: 1200 },
    callouts: [{ n: 1, box: BOX }],
    ...overrides,
  };
}

function manifest(stills: Still[]): StillsManifest {
  return {
    schema: 1,
    product: 'visual-diff',
    takenAt: '2026-12-12T12:00:00.000Z',
    commit: 'a'.repeat(40),
    world: 'sample',
    tools: { playwright: '1.62.1', sharp: '0.35.6' },
    stills,
  };
}

function taken(one: Still): Taken {
  return {
    still: one,
    dark: one.callouts,
    images: { light: Buffer.from('light'), dark: Buffer.from('dark') },
  };
}

const dirs: string[] = [];

function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), 'stills-lane-'));
  dirs.push(dir);

  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('the request stills.mjs hands the lane', () => {
  it('reads the product, tour, output and commit', () => {
    // Arrange
    const env = {
      STILLS_PRODUCT: 'visual-diff',
      STILLS_TOUR: 'start',
      STILLS_OUT: '/tmp/out',
      STILLS_COMMIT: 'abc',
    };

    // Act
    const request = readLaneRequest(env);

    // Assert
    expect(request).toEqual({
      product: 'visual-diff',
      tour: 'start',
      outRoot: '/tmp/out',
      commit: 'abc',
    });
  });

  it('leaves the tour out when none is asked for', () => {
    // Arrange
    const env = { STILLS_PRODUCT: 'visual-diff', STILLS_OUT: '/o', STILLS_COMMIT: 'c' };

    // Act
    const request = readLaneRequest(env);

    // Assert
    expect(request).not.toHaveProperty('tour');
  });

  it('refuses a run started without the command, naming what is missing', () => {
    // Arrange
    const env = { STILLS_PRODUCT: 'visual-diff' };

    // Act
    const read = () => readLaneRequest(env);

    // Assert
    expect(read).toThrow(/sets STILLS_OUT, STILLS_COMMIT\./);
  });
});

describe('the tours a run takes', () => {
  it('takes every tour of the product when none is named', () => {
    // Arrange
    const request = { product: 'visual-diff' };

    // Act
    const { tours } = selectTours([PRODUCT], request);

    // Assert
    expect(tours.map((tour) => tour.slug)).toEqual(['start', 'review']);
  });

  it('takes only the tour named', () => {
    // Arrange
    const request = { product: 'visual-diff', tour: 'review' };

    // Act
    const { tours } = selectTours([PRODUCT], request);

    // Assert
    expect(tours.map((tour) => tour.slug)).toEqual(['review']);
  });

  it('refuses an unknown product, listing the known ones', () => {
    // Arrange
    const request = { product: 'torn' };

    // Act
    const select = () => selectTours([PRODUCT], request);

    // Assert
    expect(select).toThrow('No product "torn". Known: visual-diff.');
  });

  it('refuses an unknown tour, listing the product’s tours', () => {
    // Arrange
    const request = { product: 'visual-diff', tour: 'nope' };

    // Act
    const select = () => selectTours([PRODUCT], request);

    // Assert
    expect(select).toThrow('No tour "nope" in "visual-diff". Known: start, review.');
  });
});

describe('the settled condition', () => {
  it('holds when the address is reached and nothing is pending', () => {
    // Arrange
    const state = {
      reached: true,
      inFlight: [],
      skeletons: 0,
      busy: 0,
      fontsReady: true,
      focused: false,
    };

    // Act
    const problems = settledProblems(state);

    // Assert
    expect(problems).toEqual([]);
  });

  it('names every check that fails', () => {
    // Arrange
    const state = {
      reached: false,
      inFlight: ['/api/stories'],
      skeletons: 2,
      busy: 1,
      fontsReady: false,
      focused: true,
    };

    // Act
    const problems = settledProblems(state);

    // Assert
    expect(problems).toEqual([
      'the address was not reached',
      '1 request(s) still in flight: /api/stories',
      '2 skeleton(s) still drawn',
      '1 element(s) still aria-busy="true"',
      'the fonts are not loaded',
      'an element still holds focus',
    ]);
  });

  it('waits while an element holds focus, so no focus ring is photographed', () => {
    // Arrange: a dialog that focused its close button on open.
    const state = {
      reached: true,
      inFlight: [],
      skeletons: 0,
      busy: 0,
      fontsReady: true,
      focused: true,
    };

    // Act
    const problems = settledProblems(state);

    // Assert
    expect(problems).toEqual(['an element still holds focus']);
  });

  it('waits on a single busy element alone', () => {
    // Arrange
    const state = {
      reached: true,
      inFlight: [],
      skeletons: 0,
      busy: 1,
      fontsReady: true,
      focused: false,
    };

    // Act
    const problems = settledProblems(state);

    // Assert
    expect(problems).toEqual(['1 element(s) still aria-busy="true"']);
  });
});

describe("a callout's target", () => {
  it('is measured when it is found exactly once', () => {
    // Arrange
    const target = { role: 'table', name: 'Screenshot sets' };

    // Act
    const problem = targetProblem('Step 1', 1, target, 1);

    // Assert
    expect(problem).toBeUndefined();
  });

  it('fails the lane when it is not on the page', () => {
    // Arrange
    const target = { testId: 'review-progress' };

    // Act
    const problem = targetProblem('Tour "start", step 5', 1, target, 0);

    // Assert
    expect(problem).toBe(
      'Tour "start", step 5, callout 1: test id "review-progress" is not on the page.',
    );
  });

  it('fails the lane when it is found twice', () => {
    // Arrange
    const target = { role: 'combobox', name: 'A', exact: true };

    // Act
    const problem = targetProblem('Tour "start", step 2', 1, target, 2);

    // Assert
    expect(problem).toBe(
      'Tour "start", step 2, callout 1: combobox "A" (exact) is on the page 2 times.',
    );
  });

  it('is read without "(exact)" when the name may match in part', () => {
    // Arrange
    const target = { role: 'button', name: 'next unreviewed' };

    // Act
    const label = targetLabel(target);

    // Assert
    expect(label).toBe('button "next unreviewed"');
  });
});

describe('scrolling a step’s callouts into the still', () => {
  it('bounds every callout box', () => {
    // Arrange
    const boxes = [
      { x: 60, y: 964, width: 164, height: 32 },
      { x: 673, y: 407, width: 562, height: 63 },
    ];

    // Act
    const union = unionBox(boxes);

    // Assert
    expect(union).toEqual({ x: 60, y: 407, width: 1175, height: 589 });
  });

  it('refuses a step with no callout to bound', () => {
    // Arrange
    const boxes: never[] = [];

    // Act
    const bound = () => unionBox(boxes);

    // Assert
    expect(bound).toThrow(LaneError);
  });

  it('does not scroll when the callouts are already in view', () => {
    // Arrange
    const union = { x: 0, y: 100, width: 10, height: 720 };

    // Act
    const top = fitScroll(union, 820);

    // Assert
    expect(top).toBe(0);
  });

  it('scrolls just far enough to bring the lowest callout in', () => {
    // Arrange
    const union = { x: 60, y: 407, width: 1175, height: 589 };

    // Act
    const top = fitScroll(union, 820);

    // Assert
    expect(top).toBe(176);
  });

  it('cannot fit callouts taller together than the viewport', () => {
    // Arrange
    const union = { x: 0, y: 0, width: 10, height: 821 };

    // Act
    const top = fitScroll(union, 820);

    // Assert
    expect(top).toBeUndefined();
  });

  it('keeps boxes to hundredths of a pixel', () => {
    // Arrange
    const box = { x: 10.123, y: 20.456, width: 30.005, height: 40 };

    // Act
    const rounded = roundBox(box);

    // Assert
    expect(rounded).toEqual({ x: 10.12, y: 20.46, width: 30.01, height: 40 });
  });
});

describe("a still's files", () => {
  it('are named by step and theme where the product has one locale', () => {
    // Arrange: PRODUCT publishes English only.

    // Act
    const file = stillFile(PRODUCT, TOUR, 0, 'en', 'dark');

    // Assert
    expect(file).toBe('/stills/visual-diff/start/1-dark.webp');
  });

  it('carry the locale before the theme where it has several', () => {
    // Arrange
    const torn = { slug: 'torn', locales: ['en', 'es'] as const };

    // Act
    const file = stillFile(torn, TOUR, 2, 'es', 'light');

    // Assert
    expect(file).toBe('/stills/torn/start/3-es-light.webp');
  });
});

describe('a run of one tour', () => {
  it('replaces that tour’s stills and keeps the other tours’', () => {
    // Arrange
    const existing = manifest([still({ id: 'start/1' }), still({ id: 'review/1' })]);
    const fresh = [still({ id: 'start/1', bytes: { light: 5, dark: 6 } })];

    // Act
    const stills = mergeStills(existing, fresh, [{ slug: 'start' }]);

    // Assert
    expect(stills.map((one) => [one.id, one.bytes.light])).toEqual([
      ['review/1', 1000],
      ['start/1', 5],
    ]);
  });

  it('starts from nothing when there is no manifest yet', () => {
    // Arrange
    const fresh = [still()];

    // Act
    const stills = mergeStills(undefined, fresh, [TOUR]);

    // Assert
    expect(stills).toEqual(fresh);
  });
});

describe('what the lane refuses', () => {
  const ONE_TOUR: Product = { ...PRODUCT, tours: [TOUR] };

  it('nothing, for a still that matches its step', () => {
    // Arrange
    const one = still();

    // Act
    const refusals = laneRefusals(ONE_TOUR, manifest([one]), [taken(one)], 200_000);

    // Assert
    expect(refusals).toEqual([]);
  });

  it('a dark box that moved from the light one', () => {
    // Arrange
    const one = still();
    const moved: Taken = {
      ...taken(one),
      dark: [{ n: 1, box: { ...BOX, y: BOX.y + 4 } }],
    };

    // Act
    const refusals = laneRefusals(ONE_TOUR, manifest([one]), [moved], 200_000);

    // Assert
    expect(refusals.map((refusal) => refusal.rule)).toEqual(['dark-box']);
  });

  it('a file over the budget', () => {
    // Arrange
    const one = still({ bytes: { light: 300_000, dark: 1 } });

    // Act
    const refusals = laneRefusals(ONE_TOUR, manifest([one]), [taken(one)], 200_000);

    // Assert
    expect(refusals.map((refusal) => refusal.field)).toEqual(['bytes.light']);
  });
});

describe('writing the stills', () => {
  it('writes both images and the manifest under the output root', () => {
    // Arrange
    const out = scratch();
    const one = still();

    // Act
    const written = writeLane(out, manifest([one]), [taken(one)], []);

    // Assert
    expect(written).toEqual([
      join(out, 'public/stills/visual-diff/start/1-light.webp'),
      join(out, 'public/stills/visual-diff/start/1-dark.webp'),
      join(out, 'content/stills/visual-diff.json'),
    ]);
    expect(readFileSync(written[0] as string, 'utf8')).toBe('light');
    expect(readManifest(out, 'visual-diff')).toEqual(manifest([one]));
  });

  it('writes nothing at all when anything is refused, and names it', () => {
    // Arrange
    const out = scratch();
    const one = still();
    const refusal = { rule: 'box' as const, message: 'Still "start/1" (en): 0 wide.' };

    // Act
    const write = () => writeLane(out, manifest([one]), [taken(one)], [refusal]);

    // Assert
    expect(write).toThrow('Refused, nothing written:\n  Still "start/1" (en): 0 wide.');
    expect(readdirSync(out)).toEqual([]);
  });

  it('reads no manifest where none was written', () => {
    // Arrange
    const out = scratch();

    // Act
    const read = readManifest(out, 'visual-diff');

    // Assert
    expect(read).toBeUndefined();
    expect(existsSync(join(out, 'content'))).toBe(false);
  });
});

describe('what the lane prints', () => {
  it('one line per still: id, bytes in each theme, callouts found', () => {
    // Arrange
    const one = still();

    // Act
    const line = stillLine(one);

    // Assert
    expect(line).toBe('start/1 (en)  light 1000 B  dark 1200 B  callouts 1');
  });

  it('the total, and the largest file against the budget', () => {
    // Arrange
    const stills = [still(), still({ id: 'start/2', bytes: { light: 3000, dark: 10 } })];

    // Act
    const line = totalLine(stills, 200_000);

    // Assert
    expect(line).toBe(
      '2 still(s), 4 files, 5210 B in all; largest 3000 B against a budget of 200000 B per file',
    );
  });

  it('a total of nothing for a run that took nothing', () => {
    // Arrange
    const stills: Still[] = [];

    // Act
    const line = totalLine(stills, 200_000);

    // Assert
    expect(line).toBe(
      '0 still(s), 0 files, 0 B in all; largest 0 B against a budget of 200000 B per file',
    );
  });
});
