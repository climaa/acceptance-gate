/**
 * What a workspace's suite needs on disk before it runs, in a checkout whose
 * turbo `test` task depends on more than `^build`: a test that reads `.next/`
 * needs its workspace's `build` run first. `census:measure --root` runs vitest
 * directly, so it asks turbo instead of guessing: `turbo run test --dry=json`
 * prints every task with its direct dependencies, and the checkout's own task
 * graph decides what comes before which suite.
 *
 * A task with no script (`<NONEXISTENT>`) runs nothing, so it is followed to
 * the tasks beneath it. Another workspace's `test` is not a prerequisite, and
 * neither is what only that test needs: it is measured as its own suite.
 */

/** One task of a dry run, cut down to what is read here. */
type DryTask = { taskId: string; task: string; command: string; dependencies: string[] };

const NO_SCRIPT = '<NONEXISTENT>';

/**
 * The ids (`<package>#<task>`) of the tasks with a script that `<name>#test`
 * depends on, directly or through tasks with none, first reached first.
 */
export function testPrerequisites(dry: { tasks: DryTask[] }, name: string): string[] {
  const byId = new Map(dry.tasks.map((t) => [t.taskId, t]));
  const found: string[] = [];
  const seen = new Set<string>();
  const queue = [...(byId.get(`${name}#test`)?.dependencies ?? [])];
  while (queue.length > 0) {
    const id = queue.shift()!;
    const task = byId.get(id);
    if (seen.has(id) || !task || task.task === 'test') continue;
    seen.add(id);
    if (task.command === NO_SCRIPT) queue.push(...task.dependencies);
    else found.push(id);
  }
  return found;
}
