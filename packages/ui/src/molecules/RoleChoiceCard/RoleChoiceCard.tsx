import { clsx } from 'clsx';
import type { ElementType, ReactNode } from 'react';

import { Link } from '../../atoms/Link/Link';
import { Text } from '../../atoms/Text/Text';
import { Card } from '../Card/Card';

export interface RoleChoiceTour {
  title: string;
  /** Where the tour is read. */
  href: string;
}

export interface RoleChoiceCardProps {
  /** The answer, in the reader's words: "I plan the week". */
  answer: string;
  /** Who gives that answer: the role the tours are written for. */
  role: string;
  /** The product those tours walk through. */
  product: string;
  /** The tours this answer leads to, in the order they are offered. */
  tours: readonly RoleChoiceTour[];
  /** A glyph for the answer, drawn above it. Decorative: it is hidden from assistive tech. */
  icon?: ReactNode;
  /**
   * A manual that asks the role question under an `<h1>` answers it with `'h2'`;
   * one that groups the answers under an `<h2>` needs `'h3'`. The look stays.
   */
  headingLevel?: 'h2' | 'h3';
  /** The element each tour link renders as: an app names its router link here. */
  as?: ElementType;
  className?: string;
}

/** lucide `play`, ISC License, Copyright (c) Lucide Contributors — https://lucide.dev */
function PlayGlyph() {
  return (
    <svg
      aria-hidden="true"
      className="ds-role-choice-card__play"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      viewBox="0 0 24 24"
    >
      <path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" />
    </svg>
  );
}

/**
 * One answer to the role question a manual with several products opens on: the
 * answer as a heading, the role and product it stands for, and the tours it leads
 * to as links. The role and product are in sentence case in the DOM; the capitals
 * are the stylesheet's.
 */
export function RoleChoiceCard({
  answer,
  role,
  product,
  tours,
  icon,
  headingLevel = 'h2',
  as,
  className,
}: RoleChoiceCardProps) {
  return (
    <Card className={clsx('ds-role-choice-card', className)}>
      {icon ? (
        <span aria-hidden="true" className="ds-role-choice-card__icon">
          {icon}
        </span>
      ) : null}
      <Text as={headingLevel} variant="heading-3">
        {answer}
      </Text>
      <Text as="p" className="ds-role-choice-card__role" variant="label">
        {`${role} · ${product}`}
      </Text>
      {/* `role="list"`: `list-style: none` drops the list's semantics in WebKit. */}
      <ul className="ds-role-choice-card__tours" role="list">
        {tours.map((tour) => (
          <li className="ds-role-choice-card__tour" key={tour.href}>
            <PlayGlyph />
            <Link as={as} href={tour.href}>
              {tour.title}
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
