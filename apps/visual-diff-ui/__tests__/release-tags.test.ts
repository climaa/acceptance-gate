import { checkReleaseTags } from '@gate/next-kit/checks';
import { vi } from 'vitest';

import manifest from '../package.json';

checkReleaseTags({
  version: manifest.version,
  tags: async () => (await import('@/app/layout')).metadata.other,
  config: async () =>
    (
      await vi.importActual<{ default: { env?: Record<string, string> } }>(
        '../next.config.mjs',
      )
    ).default,
});
