import * as fs from 'fs';
import { SANDCASTLE, mergePrompt, read } from './helpers';

describe('sandcastle PR-based merge flow', () => {
  describe('merge-prompt.md', () => {
    const content = mergePrompt();

    it('does not directly push to main', () => {
      // Arrange & Act & Assert
      expect(content).not.toMatch(/git push origin main/);
    });

    it('opens a PR with gh pr create', () => {
      // Arrange & Act & Assert
      expect(content).toMatch(/gh pr create/);
    });

    it('enables squash auto-merge', () => {
      // Arrange & Act & Assert
      expect(content).toMatch(
        /gh pr merge.*--squash.*--auto|gh pr merge.*--auto.*--squash/,
      );
    });

    // 5 Oct 2026, in a child project: two PRs stayed CLEAN
    // and unmerged for the whole poll. `--auto` straight after `gh pr create` met an UNKNOWN merge state,
    // tried to arm auto-merge in a repo that does not allow it, and the loop
    // then treated CLEAN as "keep polling".
    it('lets GitHub compute mergeability before the first --auto', () => {
      // Arrange & Act
      const step3 = content.slice(
        content.indexOf('## Step 3'),
        content.indexOf('## Step 4'),
      );
      const wait = step3.indexOf('"UNKNOWN"');
      const merge = step3.indexOf('gh pr merge <PR_NUMBER> --squash --auto');

      // Assert
      expect(wait).toBeGreaterThan(-1);
      expect(merge).toBeGreaterThan(wait);
    });

    it('re-merges a CLEAN PR whose auto-merge is not armed, inside the poll', () => {
      // Arrange & Act
      const step4 = content.slice(
        content.indexOf('## Step 4'),
        content.indexOf('## Step 5'),
      );

      // Assert
      expect(step4).toMatch(/autoMergeRequest/);
      expect(step4).toMatch(
        /CLEAN[^)]*\)\s*\n\s*if \[ "\$ARMED" = "false" \]; then\s*\n\s*gh pr merge <PR_NUMBER> --squash --auto/,
      );
    });

    it('no longer lists CLEAN among the states that only wait', () => {
      // Arrange & Act
      const step4 = content.slice(
        content.indexOf('## Step 4'),
        content.indexOf('## Step 5'),
      );
      const waitLine = step4
        .split('\n')
        .find((line) => line.startsWith('- Anything else'));

      // Assert
      expect(waitLine).toBeDefined();
      expect(waitLine).not.toMatch(/CLEAN/);
    });

    it('waits for PR state via gh pr view', () => {
      // Arrange & Act & Assert
      expect(content).toMatch(/gh pr view/);
    });

    it('closes issue with PR URL on MERGED state', () => {
      // Arrange & Act & Assert
      expect(content).toMatch(/MERGED/);
      expect(content).toMatch(/gh issue close/);
    });

    it('handles CLOSED/timeout without closing issue', () => {
      // Arrange & Act & Assert
      expect(content).toMatch(/CLOSED/);
      expect(content).toMatch(/gh issue comment/);
    });

    it('PR body includes Closes #<ID>', () => {
      // Arrange & Act & Assert
      expect(content).toMatch(/Closes #/);
    });

    it('closes an issue from exactly one command, and only on the MERGED path', () => {
      // Arrange & Act
      // `Closes #<ID>` in a PR body is a second, implicit closing mechanism —
      // GitHub fires it on merge — and a PR that changes no files still merges.
      // Step 1b keeps such a branch out of a PR entirely; this guards the
      // explicit half: no other command in the prompt may close an issue.
      const closing = [...content.matchAll(/```bash\n([\s\S]*?)```/g)]
        .map((m) => m[1]!)
        .filter((block) => block.includes('gh issue close'));

      // Assert
      expect(closing).toHaveLength(1);
      expect(closing[0]).toMatch(/Merged via PR/);
    });

    it('ticks issue checkboxes through the host script, in the closing block', () => {
      // Arrange & Act
      // #672: a sed over the issue body ticked a box the PR left for a human.
      const closing = [...content.matchAll(/```bash\n([\s\S]*?)```/g)]
        .map((m) => m[1]!)
        .find((block) => block.includes('gh issue close'));

      // Assert
      expect(closing).toMatch(
        /node \.sandcastle\/sandcastle-tick-criteria\.mts <ID> <PR_NUMBER>/,
      );
      expect(content).not.toMatch(/sed[^\n]*\[x\]/);
    });

    it('posts the closing comment on its own, so an issue the PR already closed still gets it', () => {
      // #683: `Closes #<ID>` closes the issue on merge, and `gh issue close
      // --comment` on a closed issue skips the comment along with the close.
      // Arrange
      const closing = [...content.matchAll(/```bash\n([\s\S]*?)```/g)]
        .map((m) => m[1]!)
        .find((block) => block.includes('gh issue close'))!;

      // Act
      const commentAt = closing.search(/gh issue comment <ID> --body "\$CLOSE_COMMENT"/);
      const closeLine = closing
        .split('\n')
        .find((line) => line.includes('gh issue close'))!;

      // Assert
      expect(commentAt).toBeGreaterThan(-1);
      expect(commentAt).toBeLessThan(closing.indexOf('gh issue close'));
      expect(closeLine).not.toMatch(/--comment/);
      expect(closeLine).toMatch(/gh issue close <ID>\s*\|\|/);
    });

    it('deletes the issue branch through gh, and only on MERGED state', () => {
      // Arrange & Act
      const deleteBlock = content.match(
        /if \[ "\$PR_STATE" = "MERGED" \][\s\S]*?gh api -X DELETE[\s\S]*?\nfi/,
      );

      // Assert
      expect(deleteBlock).not.toBeNull();
      expect(content.match(/gh api -X DELETE/g)).toHaveLength(1);
    });
  });

  describe('merge-prompt.md, where a repository merges directly', () => {
    const steps = read('agent-docs/land-direct.md');
    const commands = [...steps.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1]!);

    it('merges once GitHub has computed mergeability, and never on a conflict', () => {
      // Act
      const wait = commands[0]!.indexOf('"UNKNOWN"');
      const conflict = commands[0]!.indexOf('DIRTY)');
      const merge = commands[0]!.indexOf('gh pr merge <PR_NUMBER> <MERGE_FLAG>');

      // Assert
      expect(wait).toBeGreaterThan(-1);
      expect(conflict).toBeGreaterThan(wait);
      expect(merge).toBeGreaterThan(conflict);
    });

    it('arms nothing and updates no branch', () => {
      // Act
      const run = commands.join('\n');

      // Assert
      expect(run).not.toMatch(/--auto|update-branch/);
    });

    it('confirms the merge in a bounded loop that echoes each read', () => {
      // Assert
      expect(commands[1]).toMatch(/seq 1 10[\s\S]*echo "poll \$i: state=\$PR_STATE"/);
    });
  });

  describe('main.mts', () => {
    const content = read('main.mts');

    it('does not contain git push origin main', () => {
      // Arrange & Act & Assert
      expect(content).not.toMatch(/git push origin main/);
    });

    it('does not local-merge branches into main', () => {
      // Arrange & Act & Assert
      expect(content).not.toMatch(/git merge.*--no-edit/);
    });
  });

  describe('no file in .sandcastle/ pushes directly to main', () => {
    it('grep returns no matches across all prompt files', () => {
      // Arrange & Act
      const files = fs
        .readdirSync(SANDCASTLE)
        .filter((f) => f.endsWith('.md') || f.endsWith('.mts'));

      // Assert
      for (const file of files) {
        expect(read(file)).not.toMatch(/git push origin main/);
      }
    });
  });
});
