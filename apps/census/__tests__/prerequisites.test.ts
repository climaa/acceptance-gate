import { describe, expect, it } from 'vitest';

import { testPrerequisites } from '@/lib/collect/prerequisites.ts';

/** One task as `turbo run test --dry=json` prints it: only these fields are read. */
const task = (taskId: string, command: string, dependencies: string[] = []) => ({
  taskId,
  task: taskId.slice(taskId.lastIndexOf('#') + 1),
  command,
  dependencies,
});
const NONE = '<NONEXISTENT>';

describe('testPrerequisites', () => {
  it('names the tasks with a script the workspace’s test depends on', () => {
    const dry = {
      tasks: [
        task('@torn/buildings#test', 'vitest run', [
          '@torn/buildings#build',
          '@torn/buildings#build:postgres',
        ]),
        task('@torn/buildings#build', 'next build'),
        task('@torn/buildings#build:postgres', 'next build --postgres'),
      ],
    };

    const prerequisites = testPrerequisites(dry, '@torn/buildings');

    expect(prerequisites).toEqual([
      '@torn/buildings#build',
      '@torn/buildings#build:postgres',
    ]);
  });

  it('follows a task with no script to the ones beneath it that have one', () => {
    const dry = {
      tasks: [
        task('@x/app#test', 'vitest run', ['@x/ui#build']),
        task('@x/ui#build', NONE, ['@x/tokens#build']),
        task('@x/tokens#build', 'node build.mjs'),
      ],
    };

    const prerequisites = testPrerequisites(dry, '@x/app');

    expect(prerequisites).toEqual(['@x/tokens#build']);
  });

  it('names a task reached twice once', () => {
    const dry = {
      tasks: [
        task('@x/app#test', 'vitest run', ['@x/a#build', '@x/b#build']),
        task('@x/a#build', NONE, ['@x/c#build']),
        task('@x/b#build', NONE, ['@x/c#build']),
        task('@x/c#build', 'tsc'),
      ],
    };

    const prerequisites = testPrerequisites(dry, '@x/app');

    expect(prerequisites).toEqual(['@x/c#build']);
  });

  it('leaves out another workspace’s test, and what only that test needs', () => {
    const dry = {
      tasks: [
        task('@x/app#test', 'vitest run', ['@x/lib#test']),
        task('@x/lib#test', 'vitest run', ['@x/lib#build']),
        task('@x/lib#build', 'tsc'),
      ],
    };

    const prerequisites = testPrerequisites(dry, '@x/app');

    expect(prerequisites).toEqual([]);
  });

  it('names nothing for a workspace with no test task', () => {
    const dry = { tasks: [task('@x/app#test', 'vitest run', ['@x/app#build'])] };

    const prerequisites = testPrerequisites(dry, 'scripts/');

    expect(prerequisites).toEqual([]);
  });

  it('names nothing when every prerequisite has no script, as in this repository', () => {
    const dry = {
      tasks: [
        task('@gate/census#test', 'vitest run', ['@gate/ui#build']),
        task('@gate/ui#build', NONE, ['@gate/tsconfig#build']),
        task('@gate/tsconfig#build', NONE),
      ],
    };

    const prerequisites = testPrerequisites(dry, '@gate/census');

    expect(prerequisites).toEqual([]);
  });
});
