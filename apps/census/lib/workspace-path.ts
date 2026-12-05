/**
 * Whether a repository path sits in the workspace at `workspacePath`. The root
 * workspace, `.`, is a whole single-package repository, so it holds every path;
 * no path starts with `./`, which is why a plain prefix test never matches it.
 */
export function holds(workspacePath: string, path: string): boolean {
  return workspacePath === '.' || path.startsWith(`${workspacePath}/`);
}
