import { checkReleaseTags } from '@gate/next-kit/checks';
import { vi } from 'vitest';

import manifest from '../package.json';

vi.mock('@/components/Filtered', () => ({ FilteredFrame: () => null }));
vi.mock('@/app/home-view', () => ({
  loadHomeView: async () => ({ repoName: 'portafolio' }),
}));

checkReleaseTags({
  version: manifest.version,
  tags: async () => {
    const { generateMetadata } = await import('@/app/layout');

    return (await generateMetadata()).other;
  },
  config: async () => (await import('../next.config.mjs')).default,
});
