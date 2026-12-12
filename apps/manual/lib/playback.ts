/**
 * Playback's clock and state, pure: §7.5's "Play is a press, never a mount".
 *
 * A tour plays one callout at a time, each held for its pacing
 * (`lib/duration.ts`) divided by the speed. Nothing here reads a timer, the
 * address or the document: the player feeds it presses, the seconds a frame
 * took and where focus went, and draws what comes back.
 *
 * - It moves only while it is playing, focus is not held inside the player
 *   (its content, or a control other than play/pause), and motion is allowed.
 *   Under reduced motion nothing advances on its own and nothing transitions:
 *   the step's numbered callouts are all on its still, and the reader steps.
 * - `?step=n` opens it paused at `n`; a number out of the tour, or no number at
 *   all, is refused to step 1. As it advances the address carries the step;
 *   leaving playback takes the parameter away.
 */
import { calloutSeconds, wordCount, type PacedStep } from '@/lib/duration';

/** The speeds the speed control walks through, in order, then round again. */
export const SPEEDS = [1, 1.5, 2] as const;

export type Speed = (typeof SPEEDS)[number];

/** The address parameter that carries the tour step. */
export const STEP_PARAM = 'step';

/**
 * Each step's callouts' holds at 1×, in seconds, in order: what one tour plays.
 * A step with no callout is held for its lede alone, as `stepSeconds` paces it.
 */
export function timeline(steps: readonly PacedStep[]): number[][] {
  return steps.map((step) => {
    const ledeWords = wordCount(step.lede);
    const labels =
      step.callouts.length > 0 ? step.callouts.map((callout) => callout.label) : [''];

    return labels.map((label) => calloutSeconds(label, ledeWords, labels.length));
  });
}

/** How long a hold of `seconds` at 1× lasts at `speed`: speed scales the pacing. */
export function atSpeed(seconds: number, speed: number): number {
  return seconds / speed;
}

export interface PlaybackState {
  /** The tour step on show, from 1. */
  step: number;
  /** The callout being read on it, from 1. */
  callout: number;
  /** Seconds, at 1×, already spent on the current callout. */
  into: number;
  /** Whether the reader asked it to play. */
  playing: boolean;
  /** Whether focus sits where it holds playback still. */
  held: boolean;
  /** Whether the reader's system asks for reduced motion. */
  reducedMotion: boolean;
  speed: Speed;
  captions: boolean;
  sound: boolean;
}

/** Playback opened at `step`, paused unless `playing`: captions on, no sound, 1×. */
export function openAt(
  step: number,
  playing: boolean,
  reducedMotion = false,
): PlaybackState {
  return {
    step,
    callout: 1,
    into: 0,
    playing,
    held: false,
    reducedMotion,
    speed: 1,
    captions: true,
    sound: false,
  };
}

/** Whether time moves: playing, focus not holding it, and motion allowed. */
export function isRunning(state: PlaybackState): boolean {
  return state.playing && !state.held && !state.reducedMotion;
}

export type PlaybackAction =
  | { type: 'tick'; seconds: number }
  | { type: 'playPause' }
  | { type: 'next' }
  | { type: 'previous' }
  | { type: 'speed' }
  | { type: 'captions' }
  | { type: 'sound' }
  | { type: 'focus'; holds: boolean }
  | { type: 'reducedMotion'; reduce: boolean };

/** The place one callout further on, or `undefined` past the tour's last. */
function advance(
  holds: readonly (readonly number[])[],
  step: number,
  callout: number,
): { step: number; callout: number } | undefined {
  if (callout < holds[step - 1]!.length) return { step, callout: callout + 1 };
  if (step < holds.length) return { step: step + 1, callout: 1 };

  return undefined;
}

/**
 * `seconds` of the reader's time played on from `state`. Past a callout's hold
 * it moves to the next, a step's last callout into the next step's first; past
 * the tour's last it stops there, paused at the end.
 */
export function tick(
  state: PlaybackState,
  holds: readonly (readonly number[])[],
  seconds: number,
): PlaybackState {
  if (!isRunning(state)) return state;

  let { step, callout } = state;
  let into = state.into + seconds * state.speed;

  for (let hold = holds[step - 1]![callout - 1]!; into >= hold;) {
    const next = advance(holds, step, callout);

    if (!next) return { ...state, step, callout, into: hold, playing: false };
    into -= hold;
    ({ step, callout } = next);
    hold = holds[step - 1]![callout - 1]!;
  }

  return { ...state, step, callout, into };
}

/** The tour step `to`, kept inside the tour, from its first callout. */
function goTo(state: PlaybackState, steps: number, to: number): PlaybackState {
  return { ...state, step: Math.min(steps, Math.max(1, to)), callout: 1, into: 0 };
}

/** Whether the tour has played to its very end. */
function atEnd(state: PlaybackState, holds: readonly (readonly number[])[]): boolean {
  const last = holds[holds.length - 1]!;

  return (
    state.step === holds.length &&
    state.callout === last.length &&
    state.into >= last[last.length - 1]!
  );
}

/** Play or pause. Played at the end, it starts over from the first step. */
function playPause(
  state: PlaybackState,
  holds: readonly (readonly number[])[],
): PlaybackState {
  if (state.playing) return { ...state, playing: false };
  if (atEnd(state, holds)) return { ...goTo(state, holds.length, 1), playing: true };

  return { ...state, playing: true };
}

/** The speed after `speed`, round to the first after the last. */
export function nextSpeed(speed: Speed): Speed {
  return SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!;
}

/** What one press, tick or change of focus or motion does to playback. */
export function reduce(
  state: PlaybackState,
  holds: readonly (readonly number[])[],
  action: PlaybackAction,
): PlaybackState {
  switch (action.type) {
    case 'tick':
      return tick(state, holds, action.seconds);
    case 'playPause':
      return playPause(state, holds);
    case 'next':
      return goTo(state, holds.length, state.step + 1);
    case 'previous':
      return goTo(state, holds.length, state.step - 1);
    case 'speed':
      return { ...state, speed: nextSpeed(state.speed) };
    case 'captions':
      return { ...state, captions: !state.captions };
    case 'sound':
      // v1 plays no voice: the control is drawn, and stays off.
      return state;
    case 'focus':
      return { ...state, held: action.holds };
    case 'reducedMotion':
      return { ...state, reducedMotion: action.reduce };
  }
}

/** Where playback is, as the player draws it. */
export interface PlaybackView {
  /** The callout ringed and captioned. */
  current: number;
  /** How far through the current step, 0–1. */
  progress: number;
  /** Seconds played of the tour, at the speed. */
  elapsed: number;
  /** Seconds the tour plays for, at the speed. */
  total: number;
}

const sum = (values: readonly number[]) => values.reduce((all, one) => all + one, 0);

/** What the player shows for `state`: which callout, how far, and the time. */
export function view(
  state: PlaybackState,
  holds: readonly (readonly number[])[],
): PlaybackView {
  const step = holds[state.step - 1]!;
  const inStep = sum(step.slice(0, state.callout - 1)) + state.into;
  const before = sum(holds.slice(0, state.step - 1).map(sum));

  return {
    current: state.callout,
    progress: Math.min(1, inStep / sum(step)),
    elapsed: atSpeed(before + inStep, state.speed),
    total: atSpeed(sum(holds.map(sum)), state.speed),
  };
}

/**
 * The tour step `?step=` asks for: `undefined` when the address has none, the
 * number when it is one of the tour's, and step 1 for anything else.
 */
export function parseStep(search: string, steps: number): number | undefined {
  const raw = new URLSearchParams(search).get(STEP_PARAM);

  if (raw === null) return undefined;
  if (!/^\d+$/.test(raw)) return 1;

  const step = Number(raw);

  return step >= 1 && step <= steps ? step : 1;
}

/**
 * The address with its `step` parameter set to `step`, or taken away when
 * `step` is `undefined`, every other parameter kept as written: rebuilt as
 * text, never through `URLSearchParams`, which would re-encode them.
 */
export function withStep(href: string, step: number | undefined): string {
  const hashAt = href.indexOf('#');
  const hash = hashAt < 0 ? '' : href.slice(hashAt);
  const bare = hashAt < 0 ? href : href.slice(0, hashAt);
  const queryAt = bare.indexOf('?');
  const path = queryAt < 0 ? bare : bare.slice(0, queryAt);
  const kept = (queryAt < 0 ? '' : bare.slice(queryAt + 1))
    .split('&')
    .filter((pair) => pair !== '' && pair.split('=')[0] !== STEP_PARAM);
  const pairs = step === undefined ? kept : [...kept, `${STEP_PARAM}=${step}`];

  return `${path}${pairs.length > 0 ? `?${pairs.join('&')}` : ''}${hash}`;
}
