/** The Layout shift card's data, as `layout-shift-view.ts` hands it to the component. */
import type { Band } from '../layout-shift.ts';
import type { Fold } from '../fold.ts';

export type ShiftTone = 'neutral' | 'success' | 'warning' | 'danger';

export interface ShiftBadge {
  label: string;
  tone: ShiftTone;
}

export interface ShiftFigures {
  /** What the bar draws: the worse viewport's. */
  value: number;
  band: Band | 'removed';
  text: string;
  viewport: 'mobile' | 'desktop';
  other: string;
  /** The better viewport is over the line too. */
  otherOver: boolean;
}

export interface ShiftRow {
  route: string;
  /** The address the figures are of, when it is not the route's own name. */
  url?: string;
  /** Absent: no side has a figure. */
  figures?: ShiftFigures;
  badges: ShiftBadge[];
  /** What the address reads as, and what the other side adds. */
  state: string;
  /** Its other addresses, counted. */
  more?: string;
  worked?: string;
  /** The element that moved, on a row with a gap: its selector's last two parts, and the whole to copy. */
  moved?: { short: string; full: string };
  /** Its row in the page's Gaps section. */
  gapHref?: string;
  /** Its largest paint, on a card that draws one: every row has it then. */
  paint?: PaintRow;
}

/** A route's largest paint beside its layout shift: the slower viewport's, and the other. */
export interface PaintRow {
  /** Absent: no clean load gave a figure. */
  figures?: PaintFigures;
  badge: ShiftBadge;
  /** What the figure does not say: why there is none, or that a fix waits for its release. */
  note?: string;
  /** The largest element: its selector's last two parts, and the whole to copy. */
  largest?: { short: string; full: string };
  /** Its slow-paint gap's row in the page's Gaps section. */
  gapHref?: string;
}

export interface PaintFigures {
  /** Milliseconds, what the bar draws. */
  value: number;
  band: Band;
  text: string;
  viewport: 'mobile' | 'desktop';
  other: string;
  /** The quicker viewport is past the first line too. */
  otherOver: boolean;
}

export interface MayShiftView {
  heading: string;
  caption: string;
  rows: MayShiftLine[];
  folded: Fold<MayShiftLine> | null;
}

export interface MayShiftLine {
  id: string;
  /** `file:line`, relative to the workspace. */
  place: string;
  cause: string;
  prompt: string;
  label: string;
}

export type ShiftReadings =
  | {
      state: 'measured';
      counts: ShiftBadge[];
      bands: string;
      /** The largest paint's lines, on a card that draws it: its presence is what says so. */
      paintBands?: string;
      source: string;
      rows: ShiftRow[];
      folded: Fold<ShiftRow> | null;
      /** The routes with no figure on any side, never folded. */
      notMeasured: { heading: string; rows: ShiftRow[] } | null;
      /** The addresses no route answers: a sentence, and a line each when there are more. */
      unmatched: { text: string; lines: string[] } | null;
    }
  | {
      state: 'unmeasured';
      title: string;
      reason: string;
      notConfirmed: { heading: string; rows: ShiftRow[] } | null;
    };

export interface LayoutShiftView {
  title: string;
  caption: string;
  /** `null` where nothing measures the workspace's routes: its files alone. */
  readings: ShiftReadings | null;
  mayShift: MayShiftView | null;
}
