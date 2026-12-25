import * as fs from 'node:fs';
import * as path from 'node:path';
import { ROOT } from './helpers';

const README = path.join(ROOT, '.sandcastle/README.md');

describe('.sandcastle/README.md', () => {
  let content: string;

  beforeAll(() => {
    content = fs.readFileSync(README, 'utf8');
  });

  it('exists', () => {
    // Arrange & Act & Assert
    expect(fs.existsSync(README)).toBe(true);
  });

  it('documents how to run sandcastle (pnpm sandcastle / npx tsx)', () => {
    // Arrange & Act & Assert
    expect(content).toMatch(/pnpm sandcastle/);
    expect(content).toMatch(/npx tsx .sandcastle\/main\.mts/);
  });

  it('documents the completion-signal convention', () => {
    // Arrange & Act & Assert
    expect(content).toMatch(/<promise>COMPLETE<\/promise>/);
  });

  it('documents the run_in_background prohibition', () => {
    // Arrange & Act & Assert
    expect(content).toMatch(/run_in_background/);
  });

  it('documents the branch-name format', () => {
    // Arrange & Act & Assert
    expect(content).toMatch(/sandcastle\/issue-\{id\}/i);
  });

  it('documents required env vars (CLAUDE_CODE_OAUTH_TOKEN and GH_TOKEN)', () => {
    // Arrange & Act & Assert
    expect(content).toMatch(/CLAUDE_CODE_OAUTH_TOKEN/);
    expect(content).toMatch(/GH_TOKEN/);
  });

  it('documents gitignored paths (logs/ and worktrees/)', () => {
    // Arrange & Act & Assert
    expect(content).toMatch(/logs\//);
    expect(content).toMatch(/worktrees\//);
  });

  it('documents CODING_STANDARDS.md role', () => {
    // Arrange & Act & Assert
    expect(content).toMatch(/CODING_STANDARDS\.md/);
  });

  it('carries no foreign issue/PR references (provenance rule)', () => {
    // Arrange & Act & Assert
    // Public file: lessons are stated as first-person production experience,
    // never as another repository's ticket numbers.
    expect(content).not.toMatch(/#\d{3,}/);
  });

  it('documents the no-op path (label, and that the issue is not closed)', () => {
    // Arrange & Act & Assert
    expect(content).toMatch(/sandcastle:no-op/);
    expect(content).toMatch(/not closed/i);
  });

  it('documents the push-hold rule (label, and the summary heading)', () => {
    // Arrange & Act & Assert
    expect(content).toMatch(/sandcastle:hold/);
    expect(content).toMatch(/push failed — held/);
  });

  // Ceiling raised from 200 when the no-op section landed, to 240 when that
  // section gained the empty-diff shape, and to 250 when the merge phase gained
  // its own empty-diff exit, and to 262 when a refused host push gained its hold
  // rule, and to 275 when it had to say which files are this repository's own.
  // It is a guard against the file becoming a manual,
  // not a budget — each new paragraph has to earn its lines, and these document
  // a mechanism an operator has to interact with by hand (removing the label).
  it('is within reasonable length (80–275 lines)', () => {
    // Arrange & Act
    const lines = content.split('\n').length;

    // Assert
    expect(lines).toBeGreaterThanOrEqual(80);
    expect(lines).toBeLessThanOrEqual(275);
  });
});
