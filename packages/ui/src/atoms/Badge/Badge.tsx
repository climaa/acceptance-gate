import { clsx } from 'clsx';
import type { ReactNode } from 'react';

export type BadgeTone =
  'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'dashed';

export interface BadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}

export function Badge({ tone = 'neutral', children, className }: BadgeProps) {
  return (
    <span className={clsx('ds-badge', `ds-badge--${tone}`, className)}>{children}</span>
  );
}
