/**
 * How long a tour plays, by §7.5's pacing: each callout is held for
 * `max(2.4 s, (label words + lede words / callouts) × 60 / 185)` — its label
 * and its share of the step's lede, read at 185 words a minute, and never less
 * than 2.4 s. A step is the sum of its callouts, a tour the sum of its steps.
 *
 * The figure `/start` shows is this, computed from the tour as written, so a
 * reworded lede or an added callout moves it in the same commit. Playback's
 * speed control scales it; that is the player's, not this.
 */

/** Words a minute the narration is paced at. */
const WORDS_PER_MINUTE = 185;

/** The least a callout is held, in seconds, however short its words. */
const MIN_CALLOUT_SECONDS = 2.4;

/** Runs of anything but whitespace: a dash set apart counts, as it is read as a pause. */
export function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

/** One callout's hold, in seconds: its label and its share of a lede of `ledeWords`. */
export function calloutSeconds(
  label: string,
  ledeWords: number,
  callouts: number,
): number {
  const words = wordCount(label) + ledeWords / callouts;

  return Math.max(MIN_CALLOUT_SECONDS, (words * 60) / WORDS_PER_MINUTE);
}

export interface PacedStep {
  lede: string;
  callouts: readonly { label: string }[];
}

/**
 * One tour step's time, in seconds. A step with no callout is held for its
 * lede alone, as one callout with no label would be.
 */
export function stepSeconds(step: PacedStep): number {
  const ledeWords = wordCount(step.lede);
  const labels =
    step.callouts.length > 0 ? step.callouts.map((callout) => callout.label) : [''];

  return labels.reduce(
    (sum, label) => sum + calloutSeconds(label, ledeWords, labels.length),
    0,
  );
}

/** A tour's time, in seconds: its steps', summed. */
export function tourSeconds(steps: readonly PacedStep[]): number {
  return steps.reduce((sum, step) => sum + stepSeconds(step), 0);
}
