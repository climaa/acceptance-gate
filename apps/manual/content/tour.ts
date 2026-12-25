import type { TourStep as KitTourStep } from '@gate/manual-kit';

import type { ManualSlug } from '@/lib/allowlist';

/**
 * The on-boarding lane: five things to do, in the order a newcomer does them.
 *
 * Two lanes meet in every step, and the split is the whole design.
 *
 * `title` and `lede` are authored. Gherkin is written for the gate, and "Then
 * the job form is set to compare those two sets" is not a sentence anybody
 * learns from — so the task is said in the reader's words, and is free to be
 * reworded whenever it reads badly.
 *
 * `anchor` is what stops the authored half from lying. Each step names one
 * scenario of a feature, by the feature file's name and the page that
 * publishes it, `lib/tour.ts`
 * renders that scenario's real steps beneath the authored sentence, and a
 * scenario renamed or deleted fails the build rather than leaving a tour step
 * promising behaviour nothing checks.
 *
 * `path` is where in the deployed console the step happens, relative to
 * `CONSOLE_URL`. Every one of them is a position rather than an ask — `mode`,
 * `bucket`, `story` — because the console mirrors those into the address on
 * purpose, and two scenarios say so: "The selected job tab is a link" and "A
 * shared link restores the modal state". Never `cn`: that is the compare ask's
 * nonce, and a link carrying one is a press that already happened in somebody
 * else's tab.
 *
 * `alt` describes the step's still, one text for both themes; `narration` is
 * what playback says over it. `callouts` name, in order, what the still's
 * numbered circles point at: `pnpm manual:stills` measures each one's box into
 * `content/stills/visual-diff.json`, and `/start` joins the two by place.
 *
 * Data, not JSX, for the reason `content/intros.ts` gives: a component defined
 * in this app is photographed by nothing, and this module has to stay readable
 * from a node-environment test.
 */
export type TourStep = KitTourStep<ManualSlug> & {
  /** Console-relative. Resolved against `CONSOLE_URL`. Every step of this tour
   *  links into the live console, so here it is required. */
  path: string;
  /** What the link says. Written per step rather than a shared "Open in the
   *  console", because five identical links are five links a screen-reader
   *  user cannot tell apart in a list. */
  action: string;
};

/**
 * The report every step from `/report` points into is
 * `apps/visual-diff-ui/fixtures/reports/main-2026-08-17__main-2026-08-13` — a
 * real regression this repository shipped and caught (PR #242, the owl-selector
 * prose rhythm), six changed variants. Committed, so the reader following these
 * links sees what this page describes rather than whatever a live instance
 * happened to hold.
 */
const REPORT = '/report/main-2026-08-17__main-2026-08-13';

/** One of that report's six changed variants, by the key that is also the stem
 *  of its shot filenames. `story` opens the modal on it; `mode` picks the
 *  presentation, and slider is the one that shows both shots at once. */
const CHANGED_VARIANT = 'atoms__desktop__light__atoms-prose--default';

/** The page's own title and heading. */
export const TOUR_TITLE = 'Start here';

/** One paragraph, for the same reason the index has one: the reader came to be
 *  shown something, and an essay is not that. */
export const TOUR_LEAD =
  'Five steps through the deployed console, which runs on committed sample data — nothing you click can start a job or delete anything. Each step links you into the real thing, and names the acceptance scenario that makes the step true.';

/**
 * About how long the tour's playback runs, in seconds: the cover's tour card
 * says it. An estimate, as "about" admits; `/start` shows the figure §7.5's
 * pacing computes (`lib/duration.ts`), which the cover has not taken up yet.
 */
export const TOUR_SECONDS = 90;

/**
 * The tour's export on YouTube: the master `pnpm manual:export` wrote, uploaded
 * as it is, with its captions track. `seconds` is that master's length, which
 * `/start` says beside the link; it is the narration's, not the playback's
 * `TOUR_SECONDS`, because the export is paced by the voice.
 */
export const TOUR_VIDEO = {
  youtube: 'https://youtu.be/SB3ZhJDeoLw',
  /**
   * The player `/start` swaps in on a press: the cookieless host, playing at
   * once with its captions on and no related videos after.
   */
  embed:
    'https://www.youtube-nocookie.com/embed/SB3ZhJDeoLw?autoplay=1&cc_load_policy=1&rel=0',
  seconds: 28,
  /**
   * The master's frame at 1 s, scaled to 1280 × 720: the playback's first step,
   * shown until a press. Committed, so nothing is asked of YouTube before one;
   * its copy in `designs/assets/` fills 05-screens-manual's tile.
   */
  poster: { src: '/images/tour-video-poster.jpg', width: 1280, height: 720 },
} as const;

/**
 * The tour in one sentence, the tour card's body on the cover: its steps'
 * titles, in order, as one list. Derived rather than written, so a step
 * renamed or added says so on the cover in the same commit.
 */
export function tourTask(steps: readonly { title: string }[]): string {
  const lowerFirst = (title: string) => title.charAt(0).toLowerCase() + title.slice(1);
  const clauses = steps.map((step, index) =>
    index === 0 ? step.title : lowerFirst(step.title),
  );

  return `${clauses.join(', ')}.`;
}

/** Where to go after the last step. Split so the link sits inside the sentence
 *  rather than trailing it, which is what makes it read as prose. */
export const TOUR_TRAILER = {
  before: 'That is the loop. The',
  link: 'three reference pages',
  after: ' carry every scenario behind it, including the ones no tour step needed.',
} as const;

export const TOUR: readonly TourStep[] = [
  {
    title: 'Open the console',
    lede: 'It opens on what has been photographed so far: a row per screenshot set, carrying the commit and branch behind it and how many stories it holds. This instance is deployed, so every set is a committed sample and nothing you do can change one.',
    anchor: {
      feature: 'visual-diff-console',
      page: 'console',
      scenario: 'The console lists the screenshot sets',
    },
    path: '/',
    callouts: [
      {
        label: 'Every screenshot set, one row each',
        // The panel, not its table: the table has no left padding, so an
        // outline on it would sit on the first letters of every row.
        target: { role: 'region', name: 'screenshot sets' },
      },
    ],
    action: 'See the sets',
    alt: "The console's list of screenshot sets, a row per set with its commit, branch and story count.",
    narration:
      'The console opens on every screenshot set taken so far, each with the commit and branch behind it.',
  },
  {
    title: 'Ask for a comparison',
    lede: 'Pick a before and an after, and the job form fills itself from the choice. Its start button stays off here: this console serves a committed sample, with no checkout to photograph, and the note above the button says so. This is the shape of the ask, not the running of it.',
    anchor: {
      feature: 'visual-diff-console',
      page: 'console',
      scenario: 'Comparing two sets pre-fills the job form',
    },
    path: '/?mode=compare',
    callouts: [
      { label: 'The before set', target: { role: 'combobox', name: 'A', exact: true } },
      { label: 'The after set', target: { role: 'combobox', name: 'B', exact: true } },
      {
        label: 'Off in a sample: nothing here can run it',
        // The button, not the note above it: the note has no padding, so the
        // callout's circle sat on its first letters.
        target: { role: 'button', name: 'start compare' },
      },
    ],
    action: 'Set up a comparison',
    alt: "The console's job form, filled with a before and an after set.",
    narration:
      'Pick a before and an after, and the job form fills itself from the choice.',
  },
  {
    title: 'Read the verdict',
    lede: 'A finished comparison opens on its counts — one per bucket, with both sets named above them. Six things moved in this run and a hundred did not, which is the ratio the whole tool exists to make readable.',
    anchor: {
      feature: 'visual-diff-report',
      page: 'report',
      scenario: 'The report summarizes the comparison by bucket',
    },
    path: REPORT,
    callouts: [
      { label: 'One count per bucket', target: { role: 'group', name: 'Buckets' } },
      {
        label: 'The two sets this report compares',
        target: { role: 'region', name: 'report' },
      },
    ],
    action: 'Open a finished report',
    alt: "A finished report's counts, one per bucket, with both sets named above them.",
    narration:
      'A finished comparison opens on its counts, one per bucket: six changed, a hundred unchanged.',
  },
  {
    title: 'Look closely at one change',
    lede: 'The comparison opens over the report: before, after, and the diff the run generated, with a slider to move the boundary between them. This link opens it for you — that a link can is a scenario of its own.',
    anchor: {
      feature: 'visual-diff-report',
      page: 'report',
      scenario: 'A shared link restores the modal state',
    },
    path: `${REPORT}?story=${CHANGED_VARIANT}&mode=slider`,
    callouts: [
      {
        label: 'Drag to move the boundary between before and after',
        target: { testId: 'slider-divider' },
      },
      {
        label: 'The other ways to look: side by side, blink, the diff',
        target: { role: 'toolbar', name: 'comparison modes' },
      },
    ],
    action: 'Open the comparison',
    alt: 'The comparison open over the report: before, after and the diff, with a slider between them.',
    narration:
      'The comparison shows before, after and the diff, with a slider to move the boundary between them.',
  },
  {
    title: 'Work through the rest',
    lede: 'Marking a variant reviewed advances a count, and the report will jump you to the next one it has not been told about. That loop, not the pixel threshold, is what decides whether a change lands.',
    anchor: {
      feature: 'visual-diff-report',
      page: 'report',
      scenario: 'Marking a variant reviewed advances the progress',
    },
    path: `${REPORT}?bucket=changed`,
    callouts: [
      {
        label: 'How many changes you have reviewed',
        target: { testId: 'review-progress' },
      },
      {
        label: 'Jump to the next one nobody has looked at',
        target: { role: 'button', name: 'next unreviewed' },
      },
      {
        label: 'Hide the ones you are done with',
        target: { role: 'checkbox', name: 'hide reviewed' },
      },
    ],
    action: 'Review the six changes',
    alt: "The report's changed bucket, with the count of variants marked reviewed.",
    narration:
      'Marking a variant reviewed advances the count, and the report jumps to the next one.',
  },
];
