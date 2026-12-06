import { clsx } from 'clsx';
import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';

export interface PairSlotProps {
  children?: ReactNode;
}

export interface PairProps {
  /** Exactly a `Pair.Start` and a `Pair.End`, as direct children. */
  children: ReactNode;
  className?: string;
}

/** The left half from 1280 px; the first of the two below it. */
function Start({ children }: PairSlotProps) {
  return <>{children}</>;
}

/** The right half from 1280 px; the second of the two below it. */
function End({ children }: PairSlotProps) {
  return <>{children}</>;
}

function slotContent(children: ReactNode, slot: typeof Start | typeof End): ReactNode[] {
  const element = Children.toArray(children).find(
    (child): child is ReactElement<PairSlotProps> =>
      isValidElement(child) && child.type === slot,
  );
  return element ? Children.toArray(element.props.children) : [];
}

/**
 * Two components side by side from 1280 px, the second to the right of the first;
 * below that width they stack in their parent's own flow, as if the pair were not
 * there (`display: contents`), so the parent's gap still spaces them.
 *
 * Each half stretches to the taller one's height. When one slot renders nothing
 * (`null`, `false`, no children) the other renders alone, with no wrapper, so a lone
 * component never sits in half a row.
 *
 * Limits: `Pair.Start` and `Pair.End` must be direct children, not inside a fragment
 * or another component; a child that returns `null` from inside itself still counts
 * as content. The wrapper takes no `role` or `aria-*`: `display: contents` drops them
 * from the accessibility tree in some browsers.
 */
function PairRoot({ children, className }: PairProps) {
  const start = slotContent(children, Start);
  const end = slotContent(children, End);
  if (start.length === 0 || end.length === 0) {
    return (
      <>
        {start}
        {end}
      </>
    );
  }
  return (
    <div className={clsx('ds-pair', className)}>
      {start}
      {end}
    </div>
  );
}

Start.displayName = 'Pair.Start';
End.displayName = 'Pair.End';
PairRoot.displayName = 'Pair';

export const Pair = Object.assign(PairRoot, { Start, End });
