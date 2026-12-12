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
 * plain array, and a page that prints its first paragraph alone would render
 * an empty `<p>` for an empty array and say nothing about it.
 */
type Paragraphs = readonly [string, ...string[]];

/**
 * The cover's one line, under the manual's title: what the product is for, and
 * the order to read this manual in. It is also the product's `promise`
 * (`lib/product.ts`).
 *
 * A budget rather than a preference. Most arrivals come through the `Manual`
 * link in the console's own header — `apps/visual-diff-ui/lib/site.ts` — so the
 * reader is someone who just opened the console and wants to be shown it; the
 * tour card sits directly under this, and every word here pushes it down.
 */
export const INDEX_LEAD: Paragraphs = [
  'See what a change did to the interface before it merges. Start with the tour; the reference pages hold every scenario behind it.',
];

/**
 * How the cover lists each reference page: a short name and one line saying
 * what the page covers. The page's own title stays its heading; the cover lists
 * the three side by side, where "Visual-diff" three times over says nothing.
 */
export const REFERENCE: Record<ManualSlug, { name: string; line: string }> = {
  console: {
    name: 'The console',
    line: 'Sets, jobs and what a deployed instance refuses.',
  },
  report: { name: 'The report', line: 'Buckets, the comparison modal, review progress.' },
  sample: { name: 'The sample', line: 'What the committed sample data shows.' },
};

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
