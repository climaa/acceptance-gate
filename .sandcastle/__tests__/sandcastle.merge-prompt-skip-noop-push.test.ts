import { read } from './helpers';

// The host pushes every completed branch to origin before the merger runs, and
// that push is the one whose gate can pass: the merger's container has no
// browser. A merger that pushed again gated `gh pr create` on a redundant push
// once, and retried a refused one eight times another night. So it checks that
// the host published the branch and never pushes it itself.
describe('sandcastle merge-prompt: the host publishes, the merger never pushes', () => {
  const content = read('agent-docs/merge-prompt.md');
  const step1c = content.slice(
    content.indexOf('## Step 1c'),
    content.indexOf('## Step 2'),
  );

  it('checks divergence via git rev-list --left-right --count', () => {
    // Assert
    expect(step1c).toMatch(/git rev-list --left-right --count/);
  });

  it('compares the local branch against its origin tracking ref', () => {
    // Assert
    expect(step1c).toMatch(/\.\.\.origin\//);
  });

  it('goes on to open the PR when the branch is already published (0\\t0)', () => {
    // Assert
    expect(step1c).toMatch(/0\\t0/);
    expect(step1c).toMatch(/already published/i);
  });

  it('never instructs a push of the issue branch', () => {
    // Assert
    expect(step1c).not.toMatch(/^\s*git push origin <branch>\s*$/m);
    expect(step1c).toMatch(/never run `git push` for an issue branch/i);
    expect(step1c).toMatch(/\*\*Do not push\.\*\*/);
  });

  it('takes the keep-open path once when the host did not publish the branch', () => {
    // Assert
    expect(step1c).toMatch(/gh issue comment <ID>/);
    expect(step1c).toMatch(/host did not publish/);
  });

  it('requires checking out the branch before the PR-body steps', () => {
    // Assert
    expect(content).toMatch(/git checkout <branch>/);
  });

  it('still fetches origin so the tracking ref is current before comparing', () => {
    // Assert
    expect(step1c).toMatch(/git fetch origin/);
  });

  it('retains the no --no-verify prohibition and gh pr create path', () => {
    // Assert
    expect(content).toMatch(/--no-verify/);
    expect(content).toMatch(/gh pr create/);
  });
});
