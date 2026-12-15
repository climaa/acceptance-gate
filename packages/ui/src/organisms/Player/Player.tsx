import { clsx } from 'clsx';
import type { ReactNode } from 'react';

import { Button } from '../../atoms/Button/Button';
import { IconButton } from '../../atoms/IconButton/IconButton';
import { Scrubber } from '../../atoms/Scrubber/Scrubber';
import { Caption } from '../../molecules/Caption/Caption';
import type { StillBox, StillSize } from '../../molecules/StillFigure/crop';
import { type Still, StillFigure } from '../../molecules/StillFigure/StillFigure';

/** One place a still points at: what it is called, and where it sits on the still. */
export interface PlayerCallout {
  /** Said by the caption while this callout is current. */
  label: ReactNode;
  /** The measured box of the element it names, in the still's own pixels. */
  box: StillBox;
}

/**
 * The sound control, as a pair: a Player either offers it, on or off, with its
 * callback, or does not draw it at all. A tour with no voice gives neither, so it
 * never offers a control that changes nothing.
 */
export type PlayerSound =
  | {
      /** Whether narration is heard. */
      sound: boolean;
      onSound: () => void;
    }
  | { sound?: undefined; onSound?: undefined };

interface PlayerBaseProps {
  /** The tour step playing, from 1. */
  step: number;
  /** How many tour steps the tour has. */
  steps: number;
  /** The tour step's title. */
  title: string;
  /** The tour step's lede, under the current callout's label in the caption. */
  lede: ReactNode;
  still: Still;
  /** In the still's order: a callout's number is its place here, from 1. */
  callouts: readonly PlayerCallout[];
  /** The number of the callout being read: ringed, outlined and captioned. */
  current: number;
  /** How far through the current tour step playback is, 0–1. */
  progress: number;
  /** Whether playback is running: the middle control pauses it, or plays it. */
  playing: boolean;
  /** Seconds played of the whole tour. */
  elapsed: number;
  /** Seconds the whole tour plays for. */
  total: number;
  /** The playback rate, drawn as `1×`. */
  speed: number;
  /** Whether the caption shows. */
  captions: boolean;
  onExit: () => void;
  onPrevious: () => void;
  onPlayPause: () => void;
  onNext: () => void;
  /** Asks for the next speed; which one is the caller's. */
  onSpeed: () => void;
  onCaptions: () => void;
  /**
   * A phone's window, in CSS px. Given, the still is also cut to it round the
   * current callout, and the stylesheet shows that cut below the phone breakpoint.
   */
  crop?: StillSize;
  /** The step title's level: structure only, the look stays. */
  headingLevel?: 'h2' | 'h3';
  className?: string;
}

export type PlayerProps = PlayerBaseProps & PlayerSound;

/** Whole seconds as `m:ss`. */
function clock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/** A lucide glyph's 24-unit stroke frame; the paths are each glyph's own. */
function Glyph({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      className={clsx('ds-player__glyph', className)}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      viewBox="0 0 24 24"
    >
      {children}
    </svg>
  );
}

/*
 * The glyphs below are lucide's `x`, `skip-back`, `pause`, `play`,
 * `skip-forward`, `captions`, `volume-x` and `volume-2`.
 * ISC License, Copyright (c) Lucide Contributors — https://lucide.dev
 */
const ICONS = {
  exit: (
    <>
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </>
  ),
  previous: (
    <>
      <polygon points="19 20 9 12 19 4 19 20" />
      <line x1="5" x2="5" y1="19" y2="5" />
    </>
  ),
  pause: (
    <>
      <rect height="16" rx="1" width="4" x="14" y="4" />
      <rect height="16" rx="1" width="4" x="6" y="4" />
    </>
  ),
  play: (
    <path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" />
  ),
  next: (
    <>
      <polygon points="5 4 15 12 5 20 5 4" />
      <line x1="19" x2="19" y1="5" y2="19" />
    </>
  ),
  captions: (
    <>
      <rect height="14" rx="2" ry="2" width="18" x="3" y="5" />
      <path d="M7 15h4M15 15h2M7 11h2M13 11h4" />
    </>
  ),
  soundOff: (
    <>
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <line x1="22" x2="16" y1="9" y2="15" />
      <line x1="16" x2="22" y1="9" y2="15" />
    </>
  ),
  soundOn: (
    <>
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
    </>
  ),
} as const;

interface ControlProps {
  label: string;
  onClick: () => void;
  /** A toggle's state. Absent for a plain action. */
  pressed?: boolean;
  /** Drawn in the accent, whatever its state: the play/pause control. */
  primary?: boolean;
  children: ReactNode;
}

/** One square transport or option control, its glyph its whole face. */
function Control({ label, onClick, pressed, primary, children }: ControlProps) {
  return (
    <IconButton
      aria-pressed={pressed}
      className={clsx('ds-player__control', primary && 'ds-player__control--primary')}
      label={label}
      onClick={onClick}
    >
      <Glyph>{children}</Glyph>
    </IconButton>
  );
}

/** Where the tour is, the step's title, and the way out. */
function Bar({
  step,
  steps,
  title,
  onExit,
  Heading,
}: Pick<PlayerProps, 'step' | 'steps' | 'title' | 'onExit'> & { Heading: 'h2' | 'h3' }) {
  return (
    <div className="ds-player__bar">
      {/* Sentence case in the DOM; the capitals are the stylesheet's. */}
      <p className="ds-player__position">
        Step {step} of {steps}
      </p>
      <Heading className="ds-player__title">{title}</Heading>
      <Button
        className="ds-player__exit"
        onClick={onExit}
        size="sm"
        type="button"
        variant="secondary"
      >
        <Glyph className="ds-player__exit-glyph">{ICONS.exit}</Glyph>
        {/* A phone draws "Exit"; the name stays "Exit playback". */}
        <span>
          Exit <span className="ds-player__exit-more">playback</span>
        </span>
      </Button>
    </div>
  );
}

/** The still, and below the phone breakpoint its cut round the current callout. */
function Stage({
  still,
  boxes,
  current,
  crop,
}: Pick<PlayerProps, 'still' | 'current' | 'crop'> & { boxes: readonly StillBox[] }) {
  return (
    <div className="ds-player__stage">
      <StillFigure
        callouts={boxes}
        className="ds-player__still--wide"
        current={current}
        still={still}
      />
      {crop && (
        <StillFigure
          callouts={boxes}
          className="ds-player__still--phone"
          crop={crop}
          cropAround="current"
          current={current}
          still={still}
        />
      )}
    </div>
  );
}

/** Previous, play or pause, next. */
function Transport({
  playing,
  onPrevious,
  onPlayPause,
  onNext,
}: Pick<PlayerProps, 'playing' | 'onPrevious' | 'onPlayPause' | 'onNext'>) {
  return (
    <div className="ds-player__transport">
      <Control label="Previous step" onClick={onPrevious}>
        {ICONS.previous}
      </Control>
      <Control label={playing ? 'Pause' : 'Play'} onClick={onPlayPause} primary>
        {playing ? ICONS.pause : ICONS.play}
      </Control>
      <Control label="Next step" onClick={onNext}>
        {ICONS.next}
      </Control>
    </div>
  );
}

/** The time, then speed, captions and, where the tour has a voice, sound. */
function Options({
  elapsed,
  total,
  speed,
  captions,
  sound,
  onSpeed,
  onCaptions,
  onSound,
}: Pick<
  PlayerProps,
  | 'elapsed'
  | 'total'
  | 'speed'
  | 'captions'
  | 'sound'
  | 'onSpeed'
  | 'onCaptions'
  | 'onSound'
>) {
  return (
    <div className="ds-player__options">
      <span className="ds-player__time">
        {clock(elapsed)} / {clock(total)}
      </span>
      <Button
        aria-label={`Playback speed ${speed}×`}
        className="ds-player__speed"
        onClick={onSpeed}
        size="sm"
        type="button"
        variant="secondary"
      >
        {speed}×
      </Button>
      <Control label="Captions" onClick={onCaptions} pressed={captions}>
        {ICONS.captions}
      </Control>
      {onSound && (
        <Control label="Sound" onClick={onSound} pressed={sound}>
          {sound ? ICONS.soundOn : ICONS.soundOff}
        </Control>
      )}
    </div>
  );
}

/**
 * A tour played over the page: where it is and how to leave, the still with
 * the current callout ringed and its element outlined, the caption under it,
 * then the transport, the scrubber, the time and the options.
 *
 * Presentational: the position, the playing state and the time are props and
 * every control is a callback, so the clock and the keys live with the caller
 * and nothing here moves on its own. Every control is a native button in the
 * order it is drawn, so Tab walks them in that order and out again.
 *
 * The caption stays mounted with captions off, only hidden, so the live region
 * it carries is in place before its words change.
 */
export function Player({
  step,
  steps,
  title,
  lede,
  still,
  callouts,
  current,
  progress,
  captions,
  onExit,
  crop,
  headingLevel = 'h2',
  className,
  ...controls
}: PlayerProps) {
  const boxes = callouts.map((callout) => callout.box);

  return (
    <section aria-label="Tour playback" className={clsx('ds-player', className)}>
      <Bar
        Heading={headingLevel}
        onExit={onExit}
        step={step}
        steps={steps}
        title={title}
      />
      <Stage boxes={boxes} crop={crop} current={current} still={still} />

      <div className="ds-player__caption" hidden={!captions}>
        <Caption label={callouts[current - 1]?.label} lede={lede} number={current} />
      </div>

      <div className="ds-player__controls">
        <Transport {...controls} />
        <Scrubber
          className="ds-player__scrubber"
          current={step}
          progress={progress}
          steps={steps}
        />
        <Options captions={captions} {...controls} />
      </div>
    </section>
  );
}
