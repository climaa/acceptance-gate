import type { HomeView } from '@/lib/home.ts';
import { STYLING_PAGES, type StylingKind } from '@/lib/styling-pages.ts';
import { type FindingsLook, FindingsScreen, KindScreen } from './FindingsScreen';

const LOOK: FindingsLook<StylingKind> = {
  pages: STYLING_PAGES,
  tones: {
    'complex-selectors': 'chart',
    'duplicate-blocks': 'chart-2',
    'token-drift': 'chart-3',
    important: 'chart-4',
    'unused-classes': 'rest',
  },
  // No high: nothing here breaks an install, a build or a run.
  meanings: {
    medium:
      'Worth fixing first: a block written 3 times or more, or a selector at 10 or more.',
    low: 'Works as it is. Tidy it when you next touch the file.',
    verify: 'Probably on purpose. Read it first.',
  },
  wide: ['token-drift', 'complex-selectors', 'important', 'unused-classes'],
};

/** The styling health of a measured repository, or `null` where none was measured. */
const pagesOf = (view: HomeView) =>
  view.state === 'empty' ? null : (view.overview.styling?.pages ?? null);

/** `/dimension/health/styling`: every styling finding, by priority and by kind. */
export function StylingScreen({ view }: { view: HomeView }) {
  return <FindingsScreen view={pagesOf(view)} look={LOOK} />;
}

/** `/dimension/health/styling/<kind>`: the findings of one kind. */
export function StylingKindScreen({ view, kind }: { view: HomeView; kind: StylingKind }) {
  return <KindScreen view={pagesOf(view)} kind={kind} look={LOOK} />;
}
