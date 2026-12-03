import type { ManualSlug } from '@/lib/allowlist';

/**
 * The authored lane: paragraphs, as plain strings rather than JSX.
 *
 * Deliberately data. It keeps this module free of any component defined inside
 * this app — the capture pipeline photographs Storybook, so a bespoke component
 * here would be photographed by nothing — and it keeps the prose importable by a
 * node-environment test.
 *
 * Nothing here is sync-checked, and that is the division of labour: the rendered
 * scenarios cannot drift because they are read from the source at build time,
 * and this is where wording is free to be improved without touching a file that
 * is a product requirement.
 */
/**
 * At least one paragraph, stated in the type rather than only in a test.
 * `noUncheckedIndexedAccess` makes `paragraphs[0]` `string | undefined` on a
 * plain array, and the index page prints that first paragraph as each card's
 * lede — an empty array would render an empty `<p>` and say nothing about it.
 */
type Paragraphs = readonly [string, ...string[]];

/**
 * One sentence, and it is a budget rather than a preference.
 *
 * This was three paragraphs and about 170 words. Most arrivals come through the
 * `Manual` link in the console's own header — `apps/visual-diff-ui/lib/site.ts`
 * — so the reader is someone who just opened the console and wants to be shown
 * it. Three paragraphs of genre-setting pushed the first link below the fold on
 * a phone and spent the third one telling that reader the page was not for
 * them. The prose still exists; `ABOUT_MANUAL` says it, under the cards, to
 * whoever is still reading by then.
 */
export const INDEX_LEAD: Paragraphs = [
  'The visual-diff console captures a screenshot of every component in this repository, compares one capture against another, and shows what moved — this is its manual.',
];

/**
 * What this manual is, for the reader who wants to know before they click.
 *
 * Below the cards on purpose. It answers a question nobody has on arrival, and
 * the two paragraphs are the price of the honesty: the genre really is a
 * reference, and saying so early cost more readers than it saved.
 *
 * Positional words inside it — "above", "the top of this page" — are load-bearing
 * and were wrong before: the old third paragraph said "the instance linked
 * below" while the console was linked only from the footer. It is now linked
 * from the block directly under the lead.
 */
export const ABOUT_MANUAL: Paragraphs = [
  'Every page here is built from the acceptance scenarios that decide whether a change may merge. They are not a description of the console written alongside it — they are the requirements themselves, rendered. A scenario cannot change without this manual changing in the same commit.',
  'That fixes the genre, so it is worth stating plainly: the pages above are a behavioural reference with some task framing, not a promised how-to. The console is a local tool with one operator, and the instance linked at the top of this page runs on committed sample data. If you are here to judge the mechanism rather than to operate the tool, those pages are written for you.',
];

/**
 * The way in, directly under the lead.
 *
 * Two links rather than one, because the arriving reader splits two ways and
 * guessing wrong costs the visit: someone sent here by the console's header
 * wants to go back and touch it, someone sent here by a link wants to know what
 * it is first. Naming both is cheaper than ranking them.
 *
 * The console entry says the instance is safe to click before the reader has to
 * wonder. Nothing on a deployed console can start a job or delete anything —
 * `apps/visual-diff-ui/lib/guard.ts` refuses every mutation — and the reader who
 * does not know that hesitates over exactly the controls this manual wants them
 * to try.
 */
export const START_HERE = {
  title: 'Start here',
  lede: 'The console is deployed and runs on committed sample data — nothing you click there can start a job or delete anything.',
  tour: 'Take the five-step tour',
  console: 'Open the console',
} as const;

export const INTROS: Record<ManualSlug, Paragraphs> = {
  console: [
    'The console is the front door. It lists the screenshot sets captured so far — each with the branch it came from, how many stories it holds and how large it is — and it starts the jobs that produce and compare them.',
    'Any set opens on its own page, where its screenshots are grouped by tier and story, each one states its pixel size, and the view narrows to one theme or viewport with a count of what is left showing.',
    'The behaviour worth knowing is what happens at the edges. A set held by a registered worktree cannot be deleted, and the console says what holds it rather than failing quietly. Choosing two sets to compare fills the job form for you, and the tab you are on is part of the address, so a comparison you set up survives a reload and a link.',
  ],
  report: [
    'A report is the record of one comparison run: every variant judged against its counterpart, sorted into buckets, with the screenshots behind each verdict. It opens on a summary — a count for every bucket, and both capture sets named above the results.',
    'Most of a report is the review loop. Variants are marked reviewed one at a time, and the page tracks the progress, jumps to the next unreviewed card, hides what is done and filters down to a story by title. The loop is walkable by keyboard, which is a requirement rather than a nicety.',
    'When a difference needs a closer look, the comparison modal opens over it: before, after and the generated diff, a slider to move the boundary between the two, and a blink mode that alternates them. The modal state travels in the URL, so a link carries what you were looking at.',
  ],
  sample: [
    'A deployed console has no data directory to read, so it serves a committed set of fixtures instead, and says so. Every screen fed from those fixtures carries a badge.',
    'Two things change beyond the badge. Starting a job is disabled, with the reason given rather than left to be guessed at. Destructive controls are not disabled — they are absent, because nothing on a public instance should offer to delete files that belong to this repository. A control that cannot work is not drawn.',
  ],
};
