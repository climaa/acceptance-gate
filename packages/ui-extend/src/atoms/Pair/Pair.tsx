import { clsx } from 'clsx';
import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';

/** What a slot's `when` narrows to: the value, without what hides the slot. */
export type PairShown<T> = Exclude<T, null | undefined | false>;

/**
 * A slot's props. `when` shows the slot only when it is not `false`, `null` or
 * `undefined`; left out, the slot shows. A function child is called with `when`
 * narrowed, so a nullable value reaches the component inside as present, and so
 * a function child without `when` does not compile: it would be called with
 * nothing.
 */
export type PairSlotProps<T = true> =
  | { when?: T; children?: ReactNode }
  | { when: T; children: (value: PairShown<T>) => ReactNode };

export interface PairProps {
  /** Exactly a `Pair.Start` and a `Pair.End`, as direct children. */
  children: ReactNode;
  className?: string;
}

function slotNodes<T>(props: PairSlotProps<T>): ReactNode[] {
  if ('when' in props && (props.when === false || props.when == null)) return [];
  if (typeof props.children === 'function') {
    return Children.toArray(props.children(props.when as PairShown<T>));
  }
  return Children.toArray(props.children);
}

/** The left half from 1280 px; the first of the two below it. */
function Start<T>(props: PairSlotProps<T>) {
  return <>{slotNodes(props)}</>;
}

/** The right half from 1280 px; the second of the two below it. */
function End<T>(props: PairSlotProps<T>) {
  return <>{slotNodes(props)}</>;
}

function slotContent(children: ReactNode, slot: typeof Start | typeof End): ReactNode[] {
  const element = Children.toArray(children).find(
    (child): child is ReactElement<PairSlotProps<unknown>> =>
      isValidElement(child) && child.type === slot,
  );
  return element ? slotNodes(element.props) : [];
}

/**
 * Two components side by side from 1280 px, the second to the right of the first;
 * below that width they stack in their parent's own flow, as if the pair were not
 * there (`display: contents`), so the parent's gap still spaces them.
 *
 * Each half stretches to the taller one's height. When one slot shows nothing (its
 * `when` is `false`, `null` or `undefined`, or it has no children) the other renders
 * alone, with no wrapper, so a lone component never sits in half a row.
 *
 * ```tsx
 * <Pair>
 *   <Pair.Start>
 *     <Surface>Coverage</Surface>
 *   </Pair.Start>
 *   <Pair.End>
 *     <Surface>Metrics</Surface>
 *   </Pair.End>
 * </Pair>
 * ```
 *
 * To hide a half, give its slot `when={false}`; a function child receives a
 * nullable `when` narrowed (see `PairSlotProps`).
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
