import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { deriveGaps, type StoryPart, type VisualSubjects } from '@/lib/gaps.ts';
import type { Gap, Measurement } from '@/lib/measurement.ts';
import { validateHistory, validateMeasurement } from '@/lib/validate.ts';

/**
 * The committed files are written only by `pnpm census:measure`, which validates
 * them first; this keeps a hand edit or a schema change from leaving them invalid.
 */
const ROOT = path.resolve(import.meta.dirname, '..');
const read = (file: string): unknown =>
  JSON.parse(readFileSync(path.join(ROOT, file), 'utf8'));

describe('the committed measurement', () => {
  it('validates', () => {
    const problems = validateMeasurement(read('measurement.json'));

    expect(problems).toEqual([]);
  });

  it('has a history that validates', () => {
    const problems = validateHistory(read('history.json'));

    expect(problems).toEqual([]);
  });
});

type Route = VisualSubjects['routes'][number];
const STATE_KEY = {
  loading: 'loading',
  error: 'error',
  'not-found': 'notFound',
} as const;

/**
 * The Visual subjects behind a workspace's committed Visual gaps, which the
 * measurement does not store: each incomplete story, unstoried component and
 * route state read back from the gap that names it, in the gaps' order.
 */
function subjectsOf(gaps: readonly Gap[]): VisualSubjects {
  const routes = new Map<string, Route>();
  for (const gap of gaps.filter((g) => g.kind === 'route-state-missing')) {
    const cut = gap.subject.lastIndexOf(':');
    const route = gap.subject.slice(0, cut);
    const state = gap.subject.slice(cut + 1) as keyof typeof STATE_KEY;
    const seen = routes.get(route) ?? {
      route,
      loading: 'own',
      error: 'own',
      notFound: 'own',
    };
    routes.set(route, { ...seen, [STATE_KEY[state]]: 'none' });
  }
  return {
    incomplete: gaps
      .filter((g) => g.kind === 'component-incomplete')
      .map((g) => ({
        storyId: g.subject,
        missing: [...g.title.matchAll(/\bno (story|tile|baseline)\b/g)].map(
          (m) => m[1] as StoryPart,
        ),
      })),
    unstoried: gaps.filter((g) => g.kind === 'story-missing').map((g) => g.subject),
    routes: [...routes.values()],
  };
}

/** fallow reports with one finding of every audit kind under each workspace. */
function everyFinding(m: Measurement) {
  const files = m.workspaces.map((ws) => `${ws.path}/lib/a.ts`);
  return {
    complexity: {
      findings: files.map((path) => ({ path, name: 'a', line: 1, cognitive: 40 })),
    },
    dead: {
      summary: {
        unused_files: files.length,
        unused_exports: 0,
        unused_types: 0,
        unlisted_dependencies: 0,
        circular_dependencies: files.length,
      },
      unused_files: files.map((path) => ({ path })),
      unused_exports: [],
      unused_dependencies: m.workspaces.map((ws) => ({
        package_name: 'lodash',
        path: `${ws.path}/package.json`,
      })),
      unused_dev_dependencies: [],
      unused_optional_dependencies: [],
      circular_dependencies: files.map((path) => ({ files: [path, `${path}x`] })),
    },
    dupesMild: {
      stats: { duplication_percentage: 1, duplicated_lines: 10, clone_groups: 1 },
      clone_groups: files.map((file) => ({
        line_count: 10,
        instances: [{ file, start_line: 1 }],
      })),
    },
  };
}

describe('the committed measurement, derived again without a level', () => {
  it('holds exactly the gaps it was written with, whatever fallow found', () => {
    const m = read('measurement.json') as Measurement;
    const subjects = Object.fromEntries(
      m.workspaces.map((ws) => [
        ws.path,
        subjectsOf(m.gaps.filter((g) => g.workspace === ws.name)),
      ]),
    );

    const gaps = deriveGaps(m.workspaces, subjects, undefined, {
      level: m.level,
      reports: everyFinding(m),
      suite: false,
    });

    expect(m.level).toBeUndefined();
    expect(gaps).toEqual(m.gaps);
  });
});
