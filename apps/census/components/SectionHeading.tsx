import type { ReactNode } from 'react';

import { Text } from '@gate/ui';

import { type SectionKey, WORKSPACE_SECTION } from '@/lib/workspace-sections.ts';

/**
 * A page section's title: an h2 carrying its section's id, focusable so a jump
 * from the sidebar (or a gap's link) lands on it. The class lays it out; the
 * Gaps title keeps its own, which the phone sizes apart.
 */
export function SectionHeading({
  section,
  className = 'census-section__title',
  children,
}: {
  section: SectionKey;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Text
      variant="heading-2"
      id={WORKSPACE_SECTION[section].id}
      tabIndex={-1}
      className={className}
    >
      {children}
    </Text>
  );
}
