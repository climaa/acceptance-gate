import { clsx } from 'clsx';
import { type ReactNode, useId } from 'react';

import { Badge } from '@gate/ui/atoms';
import { ChevronGlyph } from '@gate/ui/atoms';
import { IconButton } from '@gate/ui/atoms';
import { Text } from '@gate/ui/atoms';
import { type CoverageDimension, dimensionHue } from '../CoverageList/CoverageList';

export interface Highlight {
  /** `alert` leads with the alert badge; a dimension, with its key colour. */
  tone: 'alert' | CoverageDimension;
  text: string;
  /** The page that shows what the finding counts: its words become the link. */
  href?: string;
}

export interface HighlightsProps {
  title: string;
  /** The line under the title. Shown open; a collapsed card leaves it out. */
  description?: ReactNode;
  highlights: Highlight[];
  /** One line per highlight, its words cut short, and no description. */
  collapsed?: boolean;
  /** Draws the chevron that asks for the other state. None, no chevron. */
  onToggle?: () => void;
  /** The title's level in the page's outline: structure, not size, as PostCard's. */
  headingLevel?: 'h2' | 'h3';
  className?: string;
}

/**
 * A card of short findings, each led by the alert badge or a dimension's key.
 * Collapsed it is one line per finding under its title (02-molecules,
 * molecules-highlights--collapsed); open it adds its description and lets each
 * finding wrap (--open). A finding with an `href` is a link in the words' own
 * colour, underlined only when pointed at or focused. Presentational: the caller holds the state and passes
 * `onToggle`, and the chevron's `aria-expanded` says which state is shown.
 */
export function Highlights({
  title,
  description,
  highlights,
  collapsed = false,
  onToggle,
  headingLevel: Heading = 'h2',
  className,
}: HighlightsProps) {
  const listId = useId();
  return (
    <section
      className={clsx(
        'ds-highlights',
        collapsed && 'ds-highlights--collapsed',
        className,
      )}
    >
      <div className="ds-highlights__head">
        <header className="ds-highlights__heading">
          <Heading className="ds-highlights__title">{title}</Heading>
          {description !== undefined && (
            <p className="ds-highlights__description">{description}</p>
          )}
        </header>
        {onToggle && (
          <IconButton
            variant="ghost"
            size="sm"
            label={collapsed ? `Expand ${title}` : `Collapse ${title}`}
            className="ds-highlights__toggle"
            aria-expanded={!collapsed}
            aria-controls={listId}
            onClick={onToggle}
          >
            <ChevronGlyph up={!collapsed} />
          </IconButton>
        )}
      </div>
      <ul id={listId} className="ds-highlights__list">
        {highlights.map((h) => (
          <li key={h.text} className="ds-highlights__item">
            {h.tone === 'alert' ? (
              <Badge tone="danger">alert</Badge>
            ) : (
              <span
                aria-hidden="true"
                className={`ds-highlights__key ds-highlights__key--${dimensionHue(h.tone)}`}
              />
            )}
            <span className="ds-highlights__text">
              {h.href === undefined ? (
                h.text
              ) : (
                <Text
                  as="a"
                  variant="body-sm"
                  className="ds-highlights__link"
                  href={h.href}
                >
                  {h.text}
                </Text>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
