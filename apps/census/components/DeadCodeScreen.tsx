import { DEAD_PAGES, type DeadKind } from '@/lib/dead-code-pages.ts';
import type { HomeView } from '@/lib/home.ts';
import { type FindingsLook, FindingsScreen, KindScreen } from './FindingsScreen';

const LOOK: FindingsLook<DeadKind> = {
  pages: DEAD_PAGES,
  tones: {
    exports: 'chart',
    files: 'chart-2',
    types: 'chart-3',
    'unlisted-dependencies': 'chart-4',
    cycles: 'rest',
  },
  meanings: {
    high: 'Can break an install, a build or a run.',
    medium: 'Dead code: nothing uses it, its own file included.',
    low: 'The code stays. Only its export is surplus.',
    verify: 'Probably loaded by name, by a glob or by a framework.',
  },
  wide: ['files'],
};

/** The dead code of a measured repository, or `null` with nothing committed. */
const pagesOf = (view: HomeView) =>
  view.state === 'empty' ? null : (view.overview.dead?.pages ?? null);

/** `/dimension/health/dead-code`: every kind of dead code, by priority and by kind. */
export function DeadCodeScreen({ view }: { view: HomeView }) {
  return <FindingsScreen view={pagesOf(view)} look={LOOK} />;
}

/** `/dimension/health/dead-code/<kind>`: the findings of one kind. */
export function DeadKindScreen({ view, kind }: { view: HomeView; kind: DeadKind }) {
  return <KindScreen view={pagesOf(view)} kind={kind} look={LOOK} />;
}
