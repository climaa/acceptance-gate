import type { ReactNode } from 'react';
import NextLink from 'next/link';

/**
 * A row that opens a page: the link is on its name, so that is what it is called,
 * and its hit area is the whole row (`.census-row-link`, app/styles/dead-code.css).
 */
export function RowName({
  href,
  children,
}: {
  href: string | undefined;
  children: ReactNode;
}) {
  return href === undefined ? (
    children
  ) : (
    <NextLink className="census-row-link__name" href={href}>
      {children}
    </NextLink>
  );
}

/** The chevron closing such a row; its place, empty, on a row that opens nothing. */
export function RowChevron({ href }: { href: string | undefined }) {
  return (
    <span className="census-row-link__chevron" aria-hidden="true">
      {href !== undefined && (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m9 18 6-6-6-6" />
        </svg>
      )}
    </span>
  );
}
