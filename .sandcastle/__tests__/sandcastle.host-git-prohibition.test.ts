import { read } from './helpers';

/**
 * Every sandbox works on the developer's real repository, and any of the four
 * agents can run a shell, so each prompt carries the prohibition itself: a rule
 * only the merger is told is one three agents have never read.
 */
describe.each(['implement', 'review', 'merge', 'plan'])('the %s prompt', (role) => {
  const prompt = read(`agent-docs/${role}-prompt.md`);

  it.each([
    ['says the workspace is the real repository', /bind-mount of the developer's/],
    ['forbids git init', /`git init`/],
    ['forbids writing a git identity', /`git config user\.name`/],
    ['says where a scratch repository may go', /under `\/tmp`/],
  ])('%s', (_rule, text) => {
    // Assert
    expect(prompt).toMatch(text);
  });
});
