import { clsx } from 'clsx';
import { type ReactNode, useId } from 'react';

import { Badge } from '../../atoms/Badge/Badge';
import { IconButton } from '../../atoms/IconButton/IconButton';
import { type CoverageDimension, dimensionHue } from '../CoverageList/CoverageList';

export interface Highlight {
  /** `alert` leads with the alert badge; a dimension, with its key colour. */
  tone: 'alert' | CoverageDimension;
  text: string;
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

function ChevronGlyph({ up }: { up: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={up ? 'm18 15-6-6-6 6' : 'm6 9 6 6 6-6'} />
    </svg>
  );
}

/**
 * A card of short findings, each led by the alert badge or a dimension's key.
 * Collapsed it is one line per finding under its title (02-molecules,
 * molecules-highlights--collapsed); open it adds its description and lets each
 * finding wrap (--open). Presentational: the caller holds the state and passes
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
            <span className="ds-highlights__text">{h.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
