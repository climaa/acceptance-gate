'use client';

import { Badge } from '@gate/ui';
import type { ComponentProps } from 'react';

import { CheckGlyph } from './CopyGlyphs';
import { copyStatus, useCopyOutcome } from './useCopyOutcome';

export interface CopyBadgeProps {
  /** The pill's tone, as the table would give a plain Badge. */
  tone: ComponentProps<typeof Badge>['tone'];
  /** The command the pill copies. */
  command: string;
  /** The file the row names; it goes into the button's accessible name after the value. */
  file: string;
  /** What the pill says: the file's figure. It leads the accessible name, so a
      screen reader still reads the figure and speech input can say it. */
  value: string;
}

/**
 * A file's pill in the Files table that copies its SuperClaude command: Coverage's
 * `/sc:test`, Maintainability's `/sc:analyze`, CRAP's `/sc:improve`. At rest it draws
 * exactly the Badge it replaces, so no screenshot moves; a copy adds the check
 * glyph for COPIED_MS and says so through a visually hidden status. Status,
 * never alert: a census page keeps one alert rule.
 */
export function CopyBadge({ tone, command, file, value }: CopyBadgeProps) {
  const { outcome, copy } = useCopyOutcome(command);
  const copied = outcome === 'copied';

  return (
    <>
      <button
        type="button"
        className="census-copy-badge"
        aria-label={`${value}, copy ${command.split(' ')[0]} command for ${file}`}
        title={command}
        onClick={copy}
      >
        <Badge tone={tone} className={copied ? 'census-copy-prompt--copied' : undefined}>
          {value}
          {copied && (
            <span className="census-copy-badge__check" aria-hidden="true">
              <CheckGlyph />
            </span>
          )}
        </Badge>
      </button>
      <span role="status" className="ds-visually-hidden">
        {copyStatus(outcome, 'command')}
      </span>
    </>
  );
}
