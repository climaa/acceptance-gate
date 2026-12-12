'use client';

import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { TourCard, type TourCardProps } from '@gate/ui';

export type CoverTourCardProps = Omit<TourCardProps, 'onPlay' | 'readHref' | 'as'> & {
  /** The tour's page: where it is read, and where playback starts. */
  href: string;
};

/**
 * The tour card on the cover, with its two ways in wired to this app's router.
 * A client component because Play is a press: it navigates to the tour's page,
 * and playback is started there by in-app state, never by a parameter.
 */
export function CoverTourCard({ href, ...card }: CoverTourCardProps) {
  const router = useRouter();

  return (
    <TourCard
      {...card}
      as={NextLink}
      className="manual-cover__tour"
      onPlay={() => router.push(href)}
      readHref={href}
    />
  );
}
