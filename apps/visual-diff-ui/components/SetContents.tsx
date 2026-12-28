import { notFound } from 'next/navigation';
import { EmptyState } from '@gate/ui';
import { CANONICAL_LABEL, readCanonicalSet } from '@/lib/baselines';
import { readSets, resolveDataDir } from '@/lib/data';
import { servedRepo } from '@/lib/served-repo';
import { readSetShots } from '@/lib/set-shots';
import { setFilterFrom } from '@/lib/set-view';
import { SetTemplate } from './SetTemplate';

/**
 * One screenshot set, read and handed to the template — what the set route
 * draws inside its `<Suspense>`. Its own file because Next refuses an export of
 * its own from a `page.tsx`, and a test has to import it.
 */
export async function SetContents({
  params,
  searchParams,
}: Pick<PageProps<'/set/[label]'>, 'params' | 'searchParams'>) {
  const { label } = await params;
  const filter = setFilterFrom(await searchParams);
  const { dir } = await resolveDataDir();
  const { root } = servedRepo();

  const [shots, registry, corpus] = await Promise.all([
    readSetShots(dir, root, label),
    readSets(dir),
    readCanonicalSet(root),
  ]);

  // The one miss that is not a 404. An instance with no checkout behind it has
  // no committed corpus to offer — lib/baselines.ts is explicit that it "says
  // nothing rather than inventing one" — and answering 404 would claim the
  // corpus never existed rather than that it is not reachable from here.
  if (!shots && label === CANONICAL_LABEL) {
    return (
      <EmptyState message="This instance has no checkout behind it, so there is no committed corpus to browse. The corpus lives in the repository, not in this console's data directory." />
    );
  }

  // Everything else lands the same way: a label that is not one, a set this
  // instance does not hold, and a set holding no shots. lib/paths.ts says why
  // they are not told apart.
  if (!shots) notFound();

  return (
    <SetTemplate
      corpus={shots.isCanonical ? corpus : null}
      set={registry.sets.find((entry) => entry.label === label) ?? null}
      shots={shots}
      filter={filter}
    />
  );
}
