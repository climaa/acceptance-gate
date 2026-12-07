import { tagOutbound } from '@gate/links';

import manifest from '../package.json';
import { githubOf, REPOSITORY } from './repository.ts';

/**
 * The release this build was cut from: census's own manifest version, which
 * RELEASING.md bumps in lockstep with every other manifest at a release cut. A
 * console serving another repository still runs this census, so the number is
 * always this repository's.
 *
 * Its own module, imported by the server layout alone, for the reason
 * `apps/blog/lib/version.ts` gives: a JSON import in a module client components
 * reach would ship the whole manifest to the browser. Only the strings travel.
 */
export const CENSUS_VERSION: string = manifest.version;

/** The blog's changelog: each release there is an article whose id is its tag. */
const CHANGELOG = 'https://blog.carloslima.dev/changelog';

/** What the sidebar's foot shows, where it leads, and what a screen reader hears it lead to. */
export interface VersionLink {
  version: string;
  href: string;
  /** Read after the version, in the link's name: what the link opens. */
  notes: string;
}

/**
 * Census's release as the console serving `repoHref` shows it. This repository
 * publishes its releases on the blog, so the link lands on the running release's
 * article there. Any other repository is the served one only on a console of its
 * own: the link opens its GitHub releases, untagged since GitHub shows its owner
 * no `utm_source`, and says so, because the number beside it is census's and
 * none of those releases carries it.
 *
 * `repoHref` is the served repository's GitHub address, as the view names it.
 */
export function releaseOf(
  repoHref: string,
  version: string = CENSUS_VERSION,
): VersionLink {
  return repoHref === githubOf(REPOSITORY)
    ? {
        version,
        href: tagOutbound(`${CHANGELOG}#v${version}`, 'census'),
        notes: 'release notes',
      }
    : { version, href: `${repoHref}/releases`, notes: 'this repository’s releases' };
}
