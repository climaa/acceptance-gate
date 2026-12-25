import NextLink from 'next/link';
import { Link, Stack } from '@gate/ui';
import { Prose } from '@gate/ui-extend';
import { CoverTourCard, type CoverTourCardProps } from '@/components/CoverTourCard';

/** One reference page as the cover lists it. */
export interface ReferenceRow {
  href: string;
  name: string;
  /** What the page covers, in one line. */
  line: string;
  /** How many scenarios it publishes. */
  scenarios: number;
}

export interface IndexScreenProps {
  title: string;
  /** The product's one line. */
  promise: string;
  tour: Omit<CoverTourCardProps, 'headingLevel' | 'className'>;
  reference: readonly ReferenceRow[];
}

/**
 * `/`, the cover of a manual with one product: its title and one sentence, its
 * one tour as a card, then the reference pages, one line each with their
 * scenario counts. Everything it says arrives as props (`lib/cover.ts`), so its
 * story draws it from a fixture.
 */
export function IndexScreen({ title, promise, tour, reference }: IndexScreenProps) {
  return (
    <Stack gap={8}>
      <Stack gap={4}>
        <h1 className="manual-title">{title}</h1>
        <Prose>
          <p>{promise}</p>
        </Prose>
      </Stack>

      <CoverTourCard {...tour} headingLevel="h2" />

      <section aria-labelledby="reference" className="manual-reference">
        <h2 className="manual-reference__title" id="reference">
          Reference
        </h2>
        <ul className="manual-reference__list" role="list">
          {reference.map((page) => (
            <li key={page.href} className="manual-reference__row">
              <Link as={NextLink} className="manual-reference__name" href={page.href}>
                {page.name}
              </Link>
              <span>{page.line}</span>
              <span className="manual-reference__count">
                {page.scenarios} {page.scenarios === 1 ? 'scenario' : 'scenarios'}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </Stack>
  );
}
