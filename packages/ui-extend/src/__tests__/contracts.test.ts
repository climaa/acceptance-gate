import { resolve } from 'node:path';

import {
  captureContract,
  stylesheetContract,
  viewportContract,
} from '@gate/ui/contracts';

const SRC = resolve(import.meta.dirname, '..');

captureContract(SRC);
viewportContract(SRC);
stylesheetContract({
  src: SRC,
  sourceOrderOverrides: [['.ds-post-card__link', '.ds-link--default']],
});
