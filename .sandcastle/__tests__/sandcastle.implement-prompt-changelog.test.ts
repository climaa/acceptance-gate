import { read } from './helpers';

// An implementer wrote a CHANGELOG line only when the issue's body asked for one,
// so #1267 landed without any and the release notes would have missed it. The
// instruction lives in the prompt, so this is a text assertion by necessity.
describe('implement-prompt.md: every change adds its CHANGELOG line', () => {
  const content = read('agent-docs/implement-prompt.md');
  const section = content.slice(
    content.indexOf('## CHANGELOG'),
    content.indexOf('## COMMIT'),
  );

  it('asks for a line under Unreleased whether or not the issue does', () => {
    // Arrange: the prompt's CHANGELOG section, which comes before COMMIT
    // Act
    const instruction = section;
    // Assert
    expect(instruction).toMatch(/`CHANGELOG\.md`, whether or not the issue asks/);
    expect(instruction).toMatch(/under `## Unreleased`/);
    expect(instruction).toMatch(/in the same commit as the work/);
  });

  it('only ever adds lines, the one conflict the host queue resolves', () => {
    // Arrange: the same section
    // Act
    const instruction = section;
    // Assert
    expect(instruction).toMatch(/never edit or reorder a line/);
  });
});
