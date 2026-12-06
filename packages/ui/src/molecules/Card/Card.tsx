import { clsx } from 'clsx';
import type { HTMLAttributes, ReactNode } from 'react';

import { Surface } from '../../atoms/Surface/Surface';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** Adds the standard inner padding. */
  padded?: boolean;
  /** Lifts with a shadow on hover, for a card that is clickable. */
  interactive?: boolean;
  children: ReactNode;
}

/** A Surface on the page's own background, with Card's hover and header parts. */
export function Card({
  padded = true,
  interactive = false,
  className,
  children,
  ...rest
}: CardProps) {
  return (
    <Surface
      tone="base"
      padding={padded ? 5 : 'none'}
      className={clsx('ds-card', interactive && 'ds-card--interactive', className)}
      {...rest}
    >
      {children}
    </Surface>
  );
}

export function CardHeader({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={clsx('ds-card__header', className)}>{children}</div>;
}

export function CardTitle({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <h3 className={clsx('ds-card__title', className)}>{children}</h3>;
}
