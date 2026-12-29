import { clsx } from 'clsx';
import type { CSSProperties } from 'react';

import { CalloutMarker } from '../../atoms/CalloutMarker/CalloutMarker';
import { calloutAnchors, stillCrop, type StillBox, type StillSize } from './crop';

/**
 * One state of a product's screen, photographed once per theme from the same
 * viewport, so the pair differs in colour alone and one alt describes both.
 */
export interface Still extends StillSize {
  light: string;
  dark: string;
  alt: string;
}

export interface StillFigureProps {
  still: Still;
  /**
   * The measured box of each element a callout names, in the still's own
   * pixels. A callout's number is its place in this list, from 1.
   */
  callouts: readonly StillBox[];
  /** The number of the callout being read: its marker is ringed and its box outlined. */
  current?: number;
  /**
   * A window, in CSS px, to cut the still to round its callouts rather than
   * shrink it whole, as a phone's width asks. Omitted, the still is as wide as
   * its container.
   */
  crop?: StillSize;
  /**
   * What a crop is cut round: every callout's marker and the middle of what it
   * names (the default), or the current callout's box alone, as playback cuts a
   * phone's still to the callout being read. The others keep their numbers
   * wherever they fall.
   */
  cropAround?: 'callouts' | 'current';
  className?: string;
}

const share = (part: number, whole: number) => `${(part / whole) * 100}%`;

/** A box placed on the still in shares of it, so it scales with the image. */
const boxStyle = (box: StillBox, still: StillSize): CSSProperties => ({
  left: share(box.x, still.width),
  top: share(box.y, still.height),
  width: share(box.width, still.width),
  height: share(box.height, still.height),
});

/**
 * A marker's centre, the box's corner, in shares of the still. Passed as custom
 * properties rather than `left`/`top`: the stylesheet clamps them so a marker on
 * a box flush with an edge is pulled inside and not cut in half by the frame.
 */
const calloutStyle = (box: StillBox, still: StillSize) =>
  ({
    '--ds-callout-x': share(box.x, still.width),
    '--ds-callout-y': share(box.y, still.height),
  }) as CSSProperties;

/**
 * How far inside the window a crop keeps the markers on its edge, in CSS px:
 * the stylesheet's `--ds-callout-inset`, half the widest marker plus its ring.
 */
const MARKER_INSET = 28 / 2 + 3;

function stillStyle(
  still: StillSize,
  framed: readonly StillBox[],
  crop: StillSize | undefined,
): CSSProperties {
  if (!crop) return { aspectRatio: `${still.width} / ${still.height}` };
  const { scale, x, y } = stillCrop(still, framed, crop, MARKER_INSET);
  return {
    width: `${still.width * scale}px`,
    height: `${still.height * scale}px`,
    left: `${-x * scale}px`,
    top: `${-y * scale}px`,
  };
}

/**
 * A still with its numbered callouts, each marker set on the corner of the box
 * it names. The theme picks the still: both are in the DOM and the stylesheet
 * removes the other, keyed on `[data-theme]`. The current callout gets a ring on
 * its marker and an outline round its box; nothing else changes.
 */
export function StillFigure({
  still,
  callouts,
  current,
  crop,
  cropAround = 'callouts',
  className,
}: StillFigureProps) {
  const currentBox = current === undefined ? undefined : callouts[current - 1];
  const framed =
    cropAround === 'current' && currentBox ? [currentBox] : calloutAnchors(callouts);

  return (
    <figure
      className={clsx('ds-still-figure', crop && 'ds-still-figure--cropped', className)}
      style={crop && { width: `${crop.width}px`, height: `${crop.height}px` }}
    >
      <div className="ds-still-figure__still" style={stillStyle(still, framed, crop)}>
        <img
          alt={still.alt}
          className="ds-still-figure__image ds-still-figure__image--light"
          height={still.height}
          src={still.light}
          width={still.width}
        />
        <img
          alt={still.alt}
          className="ds-still-figure__image ds-still-figure__image--dark"
          height={still.height}
          src={still.dark}
          width={still.width}
        />
        {currentBox && (
          <span
            className="ds-still-figure__outline"
            style={boxStyle(currentBox, still)}
          />
        )}
        {callouts.map((box, index) => (
          <span
            className="ds-still-figure__callout"
            key={index}
            style={calloutStyle(box, still)}
          >
            <CalloutMarker current={index + 1 === current} number={index + 1} />
          </span>
        ))}
      </div>
    </figure>
  );
}
