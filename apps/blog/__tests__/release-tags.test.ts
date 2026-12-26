import { checkReleaseTags } from '@gate/next-kit/checks';

import manifest from '../package.json';

checkReleaseTags({
  version: manifest.version,
  tags: async () => (await import('@/app/layout')).metadata.other,
  config: async () => (await import('../next.config.mjs')).default,
});
