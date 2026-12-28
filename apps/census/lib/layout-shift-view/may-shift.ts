/** The lines of code that may shift the page, read in the source and never measured. */
import { fold, SHOWN } from '../fold.ts';
import { mayShiftPrompt } from '../gap-prompt.ts';
import type { MayShiftRow, Workspace } from '../measurement.ts';
import { counted } from '../words.ts';
import type { MayShiftView } from './types.ts';

const CAUSE: Record<MayShiftRow['cause'], string> = {
  'image-without-size': '<img> without width and height',
  'suspense-without-fallback': '<Suspense> without a fallback',
};

export function mayShiftOf(ws: Workspace): MayShiftView | null {
  const visual = ws.dimensions.visual;
  if (visual.state !== 'measured' || !visual.mayShift?.length) return null;
  // Two tags of one cause on one line are one place to look at, and one command.
  const places = new Map(
    visual.mayShift.map((row) => [`${row.file}:${row.line} ${row.cause}`, row]),
  );
  const rows = [...places].map(([id, row]) => {
    const place = `${row.file}:${row.line}`;
    return {
      id,
      place,
      cause: CAUSE[row.cause],
      prompt: mayShiftPrompt(ws.path, row),
      label: `Copy /sc:improve prompt for ${place}, ${CAUSE[row.cause]}`,
    };
  });
  return {
    heading: `${counted(rows.length, 'place')} in the code may shift`,
    caption:
      'Read in the source, not measured. A risk, not a shift that was seen; it opens no gap.',
    ...fold(rows, SHOWN, 'place'),
  };
}
