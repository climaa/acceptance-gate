import { clsx } from 'clsx';
import type { HTMLAttributes, ReactNode } from 'react';

/** `subtle` sits a step apart from the page; `base` is the page's own background. */
export type SurfaceTone = 'subtle' | 'base';

/** Inside room, as a step of the spacing scale, or none. */
export type SurfacePadding = 'none' | 5 | 6;

export interface SurfaceProps extends HTMLAttributes<HTMLDivElement> {
  /** Background. Defaults to `subtle`. */
  tone?: SurfaceTone;
  /** Room inside. Defaults to `6`. */
  padding?: SurfacePadding;
  children: ReactNode;
}

/**
 * A plain panel: hairline border, large radius, a background and room inside. It
 * carries no header, title or hover; the `Card` molecule adds those on top of it.
 */
export function Surface({
  tone = 'subtle',
  padding = 6,
  className,
  children,
  ...rest
}: SurfaceProps) {
  return (
    <div
      className={clsx(
        'ds-surface',
        `ds-surface--${tone}`,
        padding !== 'none' && `ds-surface--pad-${padding}`,
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}
