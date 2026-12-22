/** The styling health pages' addresses and names, `/dimension/health/styling` and down. */
import { kindPages } from './kind-pages.ts';

export const STYLING_PAGES = kindPages('styling', 'Styling health', {
  'token-drift': { title: 'Token drift', crumb: 'Tokens' },
  'duplicate-blocks': { title: 'Duplicate blocks', crumb: 'Duplicates' },
  'complex-selectors': { title: 'Complex selectors', crumb: 'Selectors' },
  important: { title: '!important', crumb: '!important' },
  'unused-classes': { title: 'Unused classes', crumb: 'Classes' },
});

export type StylingKind = (typeof STYLING_PAGES.kinds)[number];
