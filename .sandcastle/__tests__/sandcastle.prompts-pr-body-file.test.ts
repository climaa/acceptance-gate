import * as fs from 'node:fs';
import * as path from 'node:path';
import { SANDCASTLE, read } from './helpers';

/**
 * Source-text guard: PR bodies go in through `--body-file`.
 *
 * A body passed as `gh pr create --body "…"` sits inside double quotes, so an
 * agent filling the template escapes every backtick to keep the shell happy,
 * and the `\`` lands in the PR as text: code spans show up as escaped
 * backticks. A quoted heredoc on stdin (`--body-file - <<'EOF'`) takes the
 * body verbatim. The instruction lives in the prompts, so this is a text
 * assertion by necessity.
 */

const DOCS = path.join(SANDCASTLE, 'agent-docs');
const prompts = fs
  .readdirSync(DOCS)
  .filter((f) => f.endsWith('.md'))
  .map((f) => ({ file: f, content: read(`agent-docs/${f}`) }));

/** Join `\`-continued shell lines so a multi-line command reads as one. */
function joinContinuations(text: string): string {
  return text.replace(/\\\n/g, ' ');
}

const INLINE_PR_BODY = /gh pr (?:create|edit)\b[^\n]*--body\s+"/;

describe('prompts — PR bodies go through --body-file', () => {
  it('reads every prompt in agent-docs', () => {
    expect(prompts.map((p) => p.file)).toContain('merge-prompt.md');
  });

  it.each(prompts)(
    '$file never passes a PR body as an inline --body "…"',
    ({ content }) => {
      expect(joinContinuations(content)).not.toMatch(INLINE_PR_BODY);
    },
  );

  it('the guard catches a multi-line gh pr create with an inline body', () => {
    const offending =
      'gh pr create \\\n  --base main \\\n  --body "$(cat <<\'EOF\'\nx\nEOF\n)"';
    expect(joinContinuations(offending)).toMatch(INLINE_PR_BODY);
  });

  it('the guard catches an inline gh pr edit body', () => {
    expect('gh pr edit 12 --body "fixed"').toMatch(INLINE_PR_BODY);
  });

  it('merge-prompt opens the PR with --body-file and a quoted heredoc', () => {
    // The invocation, not the prose mention of `gh pr create --head` in Step 1.
    const create = joinContinuations(read('agent-docs/merge-prompt.md')).match(
      /gh pr create\s+--base[^\n]*/,
    );
    expect(create).not.toBeNull();
    expect(create![0]).toMatch(/--body-file - <<'EOF'/);
  });
});
