/**
 * The repository census belongs to, and how a repository is addressed on GitHub.
 * A module of its own so the share card and the version link can name it without
 * importing the home's view (`home.ts`).
 */

/** The repository census measures, for the GitHub link before any measurement. */
export const REPOSITORY = 'climaa/acceptance-gate';

/** A repository's address on GitHub, from its `owner/name`. */
export const githubOf = (repo: string) => `https://github.com/${repo}`;
