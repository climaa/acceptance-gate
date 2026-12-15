'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type ReactNode,
} from 'react';
import {
  Button,
  Link,
  Player,
  Prose,
  Stack,
  Transcript,
  type PlayerCallout,
  type Still,
} from '@gate/ui';
import { takePlaybackRequest } from '@/lib/play-request';
import {
  isRunning,
  openAt,
  parseStep,
  reduce,
  view,
  withStep,
  type Holds,
  type PlaybackAction,
  type PlaybackState,
} from '@/lib/playback';

/** One tour step as playback shows it. */
export interface PlayStep {
  title: string;
  lede: string;
  still: Still;
  callouts: readonly PlayerCallout[];
}

export interface StartTourProps {
  title: string;
  lead: string;
  /** What a press of Play starts, said beside it. */
  playLine: string;
  steps: readonly PlayStep[];
  /** Each step's callouts' holds at 1×, in seconds (`lib/playback.ts` `timeline`). */
  holds: Holds;
  /** The tour's export on YouTube, offered beside Play: the narrated alternative. */
  video?: { href: string; label: string };
  /** The tour read as a page: shown whenever it is not playing over it. */
  children: ReactNode;
}

/**
 * The player's window on a phone, in CSS px: the 358 px column at 390 px less
 * the panel's hairlines and the stage's 8 px each side, as the tile draws.
 */
const PLAYER_CROP = { width: 340, height: 218 } as const;

/** How often the clock reads the time while playback runs, in ms. */
const TICK_MS = 100;

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

/** lucide `play`, ISC License, Copyright (c) Lucide Contributors — https://lucide.dev */
function PlayGlyph() {
  return (
    <svg
      aria-hidden="true"
      className="manual-start__glyph"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      viewBox="0 0 24 24"
    >
      <path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" />
    </svg>
  );
}

const prefersReducedMotion = () =>
  typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_MOTION).matches;

/** The address as it stands, path onwards. */
const here = () => `${location.pathname}${location.search}${location.hash}`;

/** Replaces the address with `step` in it, or without it: never a new history entry. */
const writeStep = (step: number | undefined) =>
  history.replaceState(history.state, '', withStep(here(), step));

/** Whether focus on `target` holds playback: anywhere in the player but play/pause. */
const focusHolds = (target: EventTarget | null) =>
  !(target instanceof Element && target.closest('.ds-player__control--primary'));

/**
 * The opening state, read once on mount: playing if Play was pressed on the
 * way here, paused at `?step=n` if the address carries one, otherwise none:
 * the page is read, and nothing plays on load.
 */
function opening(steps: number): PlaybackState | undefined {
  const reduced = prefersReducedMotion();

  if (takePlaybackRequest()) return openAt(1, true, reduced);

  const step = parseStep(location.search, steps);

  return step === undefined ? undefined : openAt(step, false, reduced);
}

/** Playback's state, its clock, and what the address and the system say to it. */
function usePlayback(holds: StartTourProps['holds']) {
  const [state, setState] = useState<PlaybackState | undefined>();
  const dispatch = useCallback(
    (action: PlaybackAction) =>
      setState((current) => current && reduce(current, holds, action)),
    [holds],
  );

  // Read after the first paint, never during render: the server has no address,
  // and the page it sent is the tour read. A timer rather than the effect's body,
  // and the ask taken inside it, so a cleared first run leaves it for the next.
  useEffect(() => {
    const timer = setTimeout(() => {
      const opened = opening(holds.length);

      if (opened) setState(opened);
    });

    return () => clearTimeout(timer);
  }, [holds.length]);

  const running = state !== undefined && isRunning(state);

  useEffect(() => {
    if (!running) return;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();

      dispatch({ type: 'tick', seconds: (now - last) / 1000 });
      last = now;
    }, TICK_MS);

    return () => clearInterval(timer);
  }, [running, dispatch]);

  const active = state !== undefined;

  useEffect(() => {
    if (!active || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(REDUCED_MOTION);
    const onChange = () => dispatch({ type: 'reducedMotion', reduce: query.matches });

    query.addEventListener('change', onChange);

    return () => query.removeEventListener('change', onChange);
  }, [active, dispatch]);

  const step = state?.step;

  useEffect(() => {
    if (step !== undefined) writeStep(step);
  }, [step]);

  return { state, setState, dispatch };
}

/**
 * `/start`'s two modes: the tour read as a page, with Play; and, on a press,
 * the tour played over it, the transcript under the player.
 *
 * Play is a press, never a mount: the page plays only when Play is pressed
 * here or on the cover (`lib/play-request.ts`). `?step=n` opens the player at
 * step `n`, paused. While it plays the address carries the step, replaced
 * rather than pushed; Exit playback takes the parameter away and returns to
 * the page, focus on Play.
 *
 * Focus anywhere in the player but on play/pause holds it still, so a reader
 * on a control or in the caption is never moved on from under.
 */
export function StartTour({
  title,
  lead,
  playLine,
  steps,
  holds,
  video,
  children,
}: StartTourProps) {
  const { state, setState, dispatch } = usePlayback(holds);
  const playerRef = useRef<HTMLDivElement>(null);
  const playRef = useRef<HTMLDivElement>(null);
  const pressed = useRef<'play' | 'exit' | undefined>(undefined);

  const open = state !== undefined;

  useEffect(() => {
    if (pressed.current === 'play') {
      playerRef.current
        ?.querySelector<HTMLElement>('.ds-player__control--primary')
        ?.focus();
    }
    if (pressed.current === 'exit') playRef.current?.querySelector('button')?.focus();
    pressed.current = undefined;
  }, [open]);

  const play = () => {
    pressed.current = 'play';
    setState(openAt(1, true, prefersReducedMotion()));
  };

  const exit = () => {
    pressed.current = 'exit';
    setState(undefined);
    writeStep(undefined);
  };

  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      dispatch({ type: 'focus', holds: false });
    }
  };

  if (!state) {
    return (
      <Stack gap={8}>
        <Stack gap={4}>
          <h1 className="manual-title">{title}</h1>
          <Prose>
            <p>{lead}</p>
          </Prose>
          <div className="manual-start__play" ref={playRef}>
            <Button onClick={play} type="button">
              <PlayGlyph />
              Play the tour
            </Button>
            <span className="manual-start__play-line">{playLine}</span>
            {video && (
              <Link className="manual-start__video" href={video.href}>
                {video.label}
              </Link>
            )}
          </div>
        </Stack>
        {children}
      </Stack>
    );
  }

  const step = steps[state.step - 1]!;
  const shown = view(state, holds);

  return (
    <Stack gap={8}>
      <h1 className="manual-title">{title}</h1>
      <div
        className="manual-start__player"
        onBlur={onBlur}
        onFocus={(event) => dispatch({ type: 'focus', holds: focusHolds(event.target) })}
        ref={playerRef}
      >
        <Player
          {...shown}
          callouts={step.callouts}
          captions={state.captions}
          crop={PLAYER_CROP}
          lede={step.lede}
          onCaptions={() => dispatch({ type: 'captions' })}
          onExit={exit}
          onNext={() => dispatch({ type: 'next' })}
          onPlayPause={() => dispatch({ type: 'playPause' })}
          onPrevious={() => dispatch({ type: 'previous' })}
          onSound={() => dispatch({ type: 'sound' })}
          onSpeed={() => dispatch({ type: 'speed' })}
          playing={state.playing}
          sound={state.sound}
          speed={state.speed}
          step={state.step}
          steps={steps.length}
          still={step.still}
          title={step.title}
        />
      </div>
      <Transcript current={state.step} steps={steps} />
    </Stack>
  );
}
