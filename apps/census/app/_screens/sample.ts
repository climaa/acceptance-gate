import { parseCommitted, type Committed } from '@/lib/committed.ts';

type Measured = Extract<Committed, { state: 'measured' }>;

/**
 * `fixtures/sample/` read as the build reads a committed pair, through the
 * validators, under the feature map it was measured with.
 *
 * The sample is this repository on 20 Nov 2026, and its feature map is today's
 * for want of one of its own. That holds for the apps and the features, which
 * the validator checks against the sample; it does not hold for the routes
 * declared without a loading state since, which are matched by name alone. An
 * exemption declared today for `/changelog` would take the sample's route of
 * that name out of every screen that draws it, so none applies here.
 */
export function sampleOf(text: { measurement: string; history: string }): Measured {
  const committed = parseCommitted(text);
  if (committed.state !== 'measured') throw new Error('the sample is measured');
  const { noLoading: _since, ...map } = committed.map;
  return { ...committed, map };
}
