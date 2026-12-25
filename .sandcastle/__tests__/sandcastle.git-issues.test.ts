import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  branchHasOpenPr,
  commentOnIssue,
  fetchIssue,
  issueCommentBodies,
  listClosedPrs,
  markIssueHeld,
  markIssueNoOp,
  probeIssue,
} from '../sandcastle-git.mts';
import { HOLD_LABEL, NOOP_LABEL } from '../sandcastle-noop-issues.mts';

/**
 * The gh lookups and writes, through a stand-in `gh` first on PATH. It records
 * the arguments it was really given, after the shell has split the command, and
 * the body it was sent on stdin; it answers with what the case put there for
 * that subcommand. The real gh is never reached, so nothing is ever posted.
 */

const GH = `#!/bin/sh
{ for arg in "$@"; do printf '%s\\t' "$arg"; done; printf '\\n'; } >> "$GH_STUB/calls"
if [ "$2" = comment ]; then cat > "$GH_STUB/stdin"; fi
if [ -f "$GH_STUB/$1-$2.fail" ]; then cat "$GH_STUB/$1-$2.fail" >&2; exit 1; fi
if [ -f "$GH_STUB/$1-$2.out" ]; then cat "$GH_STUB/$1-$2.out"; fi
`;

type Subcommand =
  'issue-view' | 'issue-comment' | 'issue-edit' | 'label-create' | 'pr-list';

describe('gh lookups and writes', () => {
  let stub: string;

  beforeEach(() => {
    stub = fs.mkdtempSync(path.join(os.tmpdir(), 'sandcastle-gh-'));
    fs.writeFileSync(path.join(stub, 'gh'), GH, { mode: 0o755 });
    vi.stubEnv('GH_STUB', stub);
    vi.stubEnv('PATH', `${stub}${path.delimiter}${process.env.PATH}`);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    fs.rmSync(stub, { recursive: true, force: true });
  });

  const answers = (command: Subcommand, stdout: string) =>
    fs.writeFileSync(path.join(stub, `${command}.out`), stdout);
  const fails = (command: Subcommand, stderr: string) =>
    fs.writeFileSync(path.join(stub, `${command}.fail`), stderr);
  const calls = () =>
    fs
      .readFileSync(path.join(stub, 'calls'), 'utf8')
      .split('\n')
      .slice(0, -1)
      .map((line) => line.split('\t').slice(0, -1));
  const sentBody = () => fs.readFileSync(path.join(stub, 'stdin'), 'utf8');

  describe('probeIssue', () => {
    it('reads the title, the state and the label names of the issue asked for', () => {
      // Arrange
      answers(
        'issue-view',
        JSON.stringify({
          title: 'The thing',
          state: 'OPEN',
          labels: [{ name: 'sc:implementer:opus-5-5' }],
        }),
      );

      // Act
      const probe = probeIssue('7');

      // Assert
      expect(probe).toEqual({
        kind: 'ok',
        value: {
          title: 'The thing',
          state: 'OPEN',
          labels: ['sc:implementer:opus-5-5'],
        },
      });
      expect(calls()).toEqual([['issue', 'view', '7', '--json', 'title,state,labels']]);
    });

    it('reports an issue GitHub does not have as absent', () => {
      // Arrange
      fails(
        'issue-view',
        'GraphQL: Could not resolve to an Issue with the number of 7. (repository.issue)',
      );

      // Act
      const probe = probeIssue('7');

      // Assert
      expect(probe).toEqual({ kind: 'absent' });
    });

    it('reports a gh that failed as an error, never as an absent issue', () => {
      // Arrange
      fails('issue-view', 'HTTP 403: API rate limit exceeded');

      // Act
      const probe = probeIssue('7');

      // Assert
      expect(probe).toEqual({
        kind: 'error',
        stderr: 'HTTP 403: API rate limit exceeded',
      });
    });

    it('reports an answer it cannot read as an error, not as an issue without labels', () => {
      // Arrange
      answers('issue-view', '<html>502</html>');

      // Act
      const probe = probeIssue('7');

      // Assert
      expect(probe).toEqual({
        kind: 'error',
        stderr: expect.stringContaining('unparseable'),
      });
    });
  });

  describe('fetchIssue', () => {
    it('hands over the issue', () => {
      // Arrange
      answers('issue-view', '{"title":"The thing","state":"CLOSED","labels":[]}');

      // Act & Assert
      expect(fetchIssue('7')).toEqual({
        title: 'The thing',
        state: 'CLOSED',
        labels: [],
      });
    });

    it('is null when gh failed', () => {
      // Arrange
      fails('issue-view', 'HTTP 403: API rate limit exceeded');

      // Act & Assert
      expect(fetchIssue('7')).toBeNull();
    });
  });

  describe('commentOnIssue', () => {
    it('posts the body untouched by the shell', () => {
      // Arrange
      const body = 'Run `rm -rf x`\n\n"quoted" $(whoami) $HOME it\'s\n';

      // Act
      const posted = commentOnIssue('7', body);

      // Assert
      expect(posted).toBe(true);
      expect(sentBody()).toBe(body);
      expect(calls()).toEqual([['issue', 'comment', '7', '--body-file', '-']]);
    });

    it('warns and reports false when the comment could not be posted', () => {
      // Arrange
      fails('issue-comment', 'HTTP 502');

      // Act
      const posted = commentOnIssue('7', 'body');

      // Assert
      expect(posted).toBe(false);
      expect(console.warn).toHaveBeenCalledWith(
        expect.stringContaining('could not comment on #7'),
      );
    });
  });

  describe('marking an issue', () => {
    it.each([
      ['markIssueNoOp', markIssueNoOp, NOOP_LABEL],
      ['markIssueHeld', markIssueHeld, HOLD_LABEL],
    ])('%s comments, then adds its own label', (_name, mark, label) => {
      // Act
      const result = mark('7', 'why');

      // Assert
      expect(result).toEqual({ commented: true, labeled: true });
      expect(sentBody()).toBe('why');
      expect(calls()).toEqual([
        ['issue', 'comment', '7', '--body-file', '-'],
        expect.arrayContaining(['label', 'create', label]),
        ['issue', 'edit', '7', '--add-label', label],
      ]);
    });

    it('still labels when the label already exists', () => {
      // Arrange
      fails('label-create', 'label with name "sandcastle:hold" already exists');

      // Act
      const result = markIssueHeld('7', 'why');

      // Assert
      expect(result).toEqual({ commented: true, labeled: true });
      expect(console.warn).not.toHaveBeenCalled();
    });

    it('still labels when the comment could not be posted', () => {
      // Arrange
      fails('issue-comment', 'HTTP 502');

      // Act
      const result = markIssueNoOp('7', 'why');

      // Assert
      expect(result).toEqual({ commented: false, labeled: true });
    });

    it('keeps the comment and warns when the label could not be added', () => {
      // Arrange
      fails('issue-edit', 'HTTP 502');

      // Act
      const result = markIssueNoOp('7', 'why');

      // Assert
      expect(result).toEqual({ commented: true, labeled: false });
      expect(console.warn).toHaveBeenCalledWith(
        expect.stringContaining(`could not label #7 ${NOOP_LABEL}`),
      );
    });
  });

  describe('issueCommentBodies', () => {
    it('keeps a body of several lines as one comment', () => {
      // Arrange
      answers(
        'issue-view',
        `${JSON.stringify('first\nsecond')}\n${JSON.stringify('third')}\n`,
      );

      // Act
      const bodies = issueCommentBodies('7');

      // Assert — one JSON string per line is what keeps the bodies apart.
      expect(bodies).toEqual(['first\nsecond', 'third']);
      expect(calls()).toEqual([
        ['issue', 'view', '7', '--json', 'comments', '--jq', '.comments[].body | @json'],
      ]);
    });

    it('blanks a line it cannot read and keeps the rest', () => {
      // Arrange
      answers('issue-view', `not json\n${JSON.stringify('third')}\n`);

      // Act & Assert
      expect(issueCommentBodies('7')).toEqual(['', 'third']);
    });

    it('is empty when gh cannot answer', () => {
      // Arrange
      fails('issue-view', 'HTTP 502');

      // Act & Assert
      expect(issueCommentBodies('7')).toEqual([]);
    });
  });

  describe('listClosedPrs', () => {
    it('reads merged and unmerged closed PRs', () => {
      // Arrange
      const prs = [
        { number: 1, headRefName: 'sandcastle/issue-7-a', mergedAt: null },
        { number: 2, headRefName: 'feat/b', mergedAt: '2026-12-01T00:00:00Z' },
      ];
      answers('pr-list', JSON.stringify(prs));

      // Act
      const closed = listClosedPrs();

      // Assert — gh lists 30 unless told otherwise.
      expect(closed).toEqual(prs);
      expect(calls()[0]).toEqual(
        expect.arrayContaining(['--state', 'closed', '--limit', '200']),
      );
    });

    it('is empty when gh cannot answer', () => {
      // Arrange
      fails('pr-list', 'HTTP 502');

      // Act & Assert
      expect(listClosedPrs()).toEqual([]);
    });
  });

  describe('branchHasOpenPr', () => {
    it.each([
      ['1\n', true],
      ['0\n', false],
    ])('answers %j open PRs with %s', (count, expected) => {
      // Arrange
      answers('pr-list', count);

      // Act
      const open = branchHasOpenPr('sandcastle/issue-7-a');

      // Assert
      expect(open).toBe(expected);
      expect(calls()[0]).toEqual(
        expect.arrayContaining(['--head', 'sandcastle/issue-7-a', '--state', 'open']),
      );
    });

    it('is false when gh cannot answer', () => {
      // Arrange
      fails('pr-list', 'HTTP 502');

      // Act & Assert
      expect(branchHasOpenPr('sandcastle/issue-7-a')).toBe(false);
    });
  });
});
