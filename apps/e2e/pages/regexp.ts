/**
 * Text safe to drop inside a regular expression: a release tag's dots, a workspace's
 * slash, matched as themselves rather than as "any character".
 */
export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
