import { tagOutbound } from '@gate/links';

import manifest from '../package.json';

/**
 * The release this build was cut from: census's own manifest version, which
 * RELEASING.md bumps in lockstep with every other manifest at a release cut. A
 * console serving another repository still runs this census, so the version and
 * its notes are always this repository's.
 *
 * Its own module, imported by the server layout alone, for the reason
 * `apps/blog/lib/version.ts` gives: a JSON import in a module client components
 * reach would ship the whole manifest to the browser. Only the strings travel.
 */
export const CENSUS_VERSION: string = manifest.version;

/** The changelog's entry for `version`: each release there is an article whose id is its tag. */
export function changelogHref(version: string): string {
  return tagOutbound(`https://carloslima.dev/changelog#v${version}`, 'census');
}
