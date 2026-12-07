import { tagOutbound } from '@gate/links';

import manifest from '../package.json';
import { REPOSITORY } from './home.ts';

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

/**
 * Where the sidebar's version leads, which depends on the repository the console
 * serves. This one publishes its releases on the blog, so the link lands on the
 * running release's article there. Any other repository is the served one only
 * on a console of its own; its notes are its GitHub releases, untagged, since
 * GitHub shows its owner no `utm_source`.
 *
 * `repoHref` is the served repository's GitHub address, as the view names it.
 */
export function changelogHref(version: string, repoHref: string): string {
  return repoHref === `https://github.com/${REPOSITORY}`
    ? tagOutbound(`${CHANGELOG}#v${version}`, 'census')
    : `${repoHref}/releases`;
}
