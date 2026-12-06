import { clsx } from 'clsx';
import type { HTMLAttributes, ReactNode } from 'react';

export interface SurfaceProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
}

/**
 * A plain panel a step apart from the page: subtle background, hairline border,
 * large radius and room inside. It carries no header, title or hover; a card with
 * those is the `Card` molecule.
 */
export function Surface({ className, children, ...rest }: SurfaceProps) {
  return (
    <div className={clsx('ds-surface', className)} {...rest}>
      {children}
    </div>
  );
}
