/** A rectangle on a still, in the still's own pixels. */
export interface StillBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A width and a height, in whatever unit the caller names. */
export interface StillSize {
  width: number;
  height: number;
}

/**
 * Where a still is cut for a window: `scale` CSS px per still px, and the still
 * pixel the window's top-left corner shows.
 */
export interface StillCrop {
  scale: number;
  x: number;
  y: number;
}

/** No crop shows a still larger than this, so its text never grows past legible. */
const MAX_SCALE = 0.8;

/** The smallest box that holds every box given, or `undefined` for none. */
export function unionBox(boxes: readonly StillBox[]): StillBox | undefined {
  if (boxes.length === 0) return undefined;
  const left = Math.min(...boxes.map((box) => box.x));
  const top = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * Where each callout's marker sits and the middle of what it names, as boxes
 * with no size: the marker on the box's top-left corner, the middle at its
 * centre. A crop round these holds every marker and enough of each element to
 * read, where a crop round the boxes themselves shrinks the still to fit the
 * widest of them and leaves a marker on the union's edge half outside it.
 */
export function calloutAnchors(boxes: readonly StillBox[]): StillBox[] {
  return boxes.flatMap((box) => [
    { x: box.x, y: box.y, width: 0, height: 0 },
    { x: box.x + box.width / 2, y: box.y + box.height / 2, width: 0, height: 0 },
  ]);
}

/** `start` kept inside `[0, extent - span]`, and 0 when the span is the wider. */
const clampStart = (start: number, span: number, extent: number) =>
  Math.max(0, Math.min(start, extent - span));

/** The scale that fits `extent` still px in `room` CSS px; no limit for a point. */
const fit = (room: number, extent: number) =>
  extent > 0 ? Math.max(room, 0) / extent : Number.POSITIVE_INFINITY;

/**
 * The cut of a still a `frame`-sized window shows round its callouts: scaled by
 * `min(0.8, (W - 2·inset) / boxW, (H - 2·inset) / boxH)` against the boxes'
 * union, centred on it and clamped to the image. `inset`, in CSS px, keeps what
 * sits on the union's edge that far inside the window, so a marker drawn on it
 * is whole. With no box the whole still is the box.
 */
export function stillCrop(
  image: StillSize,
  boxes: readonly StillBox[],
  frame: StillSize,
  inset = 0,
): StillCrop {
  const box = unionBox(boxes) ?? { x: 0, y: 0, ...image };
  const scale = Math.min(
    MAX_SCALE,
    fit(frame.width - 2 * inset, box.width),
    fit(frame.height - 2 * inset, box.height),
  );
  const span = { width: frame.width / scale, height: frame.height / scale };
  return {
    scale,
    x: clampStart(box.x + (box.width - span.width) / 2, span.width, image.width),
    y: clampStart(box.y + (box.height - span.height) / 2, span.height, image.height),
  };
}
