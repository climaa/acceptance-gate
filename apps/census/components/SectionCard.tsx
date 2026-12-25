import clsx from 'clsx';
import NextLink from 'next/link';
import type { ReactNode } from 'react';

import { Link, Text } from '@gate/ui';
import { type Framework, FrameworkMark } from '@gate/ui-extend';

export interface SectionCardProps {
  title: string;
  /** The page the card opens, which its title links to. */
  titleHref?: string;
  /** The title's id, for a link to jump to it: focusable, so the jump lands on it. */
  titleId?: string;
  description?: ReactNode;
  /** Under the description, in the heading: what the card counts and was read from. */
  details?: ReactNode;
  /** Beside the heading, on its right: a range control. */
  aside?: ReactNode;
  /** The framework the card was measured in, drawn as a watermark at its top right. */
  mark?: Framework;
  className?: string;
  children: ReactNode;
}

/** One card of the home: a mono caps heading, its line, then the figure. */
export function SectionCard({
  title,
  titleHref,
  titleId,
  description,
  details,
  aside,
  mark,
  className,
  children,
}: SectionCardProps) {
  return (
    <section className={clsx('census-card', className)}>
      <div className="census-card__head">
        <header className="census-card__heading">
          <Text
            as="h2"
            variant="label"
            className="census-card__title"
            {...(titleId === undefined ? {} : { id: titleId, tabIndex: -1 })}
          >
            {titleHref === undefined ? (
              title
            ) : (
              <Link as={NextLink} href={titleHref}>
                {title}
              </Link>
            )}
          </Text>
          {description !== undefined && (
            <Text variant="body-sm" className="census-card__description">
              {description}
            </Text>
          )}
          {details}
        </header>
        {aside}
        {mark !== undefined && (
          <FrameworkMark framework={mark} className="census-card__mark" />
        )}
      </div>
      {children}
    </section>
  );
}
