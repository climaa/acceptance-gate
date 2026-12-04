import { clsx } from 'clsx';
import type { CSSProperties, ElementType, ReactNode } from 'react';

type Space = 1 | 2 | 3 | 4 | 5 | 6 | 8 | 10 | 12 | 16;

export interface StackProps {
  direction?: 'row' | 'column';
  gap?: Space;
  align?: CSSProperties['alignItems'];
  justify?: CSSProperties['justifyContent'];
  wrap?: boolean;
  as?: ElementType;
  className?: string;
  children: ReactNode;
}

/** Layout primitive: the only sanctioned way to create space between elements. */
export function Stack({
  direction = 'column',
  gap = 4,
  align,
  justify,
  wrap = false,
  as: Tag = 'div',
  className,
  children,
}: StackProps) {
  return (
    <Tag
      className={clsx('ds-stack', className)}
      style={{
        flexDirection: direction,
        gap: `var(--space-${gap})`,
        alignItems: align,
        justifyContent: justify,
        flexWrap: wrap ? 'wrap' : 'nowrap',
      }}
    >
      {children}
    </Tag>
  );
}
