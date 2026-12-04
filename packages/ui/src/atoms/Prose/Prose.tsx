import { clsx } from 'clsx';
import type { ReactNode } from 'react';

/** Typographic wrapper for long-form content (the blog’s MDX). */
export function Prose({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={clsx('ds-prose', className)}>{children}</div>;
}
