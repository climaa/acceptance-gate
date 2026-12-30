import {
  closingComment,
  listIssueCriteria,
  tickIssueCriteria,
} from '../sandcastle-issue-criteria.mts';
import { read } from './helpers';

// #672: the merger ticked every issue box after a merge, including one the PR
// left open for a human. An issue box is ticked only when the PR ticked it.

const ISSUE = [
  '### Acceptance criteria',
  '',
  '- [ ] The ledger traces every element',
  '- [ ] A console capture prints no drift line',
].join('\n');

describe('tickIssueCriteria', () => {
  it('ticks every issue box when the PR ticked every one', () => {
    // Arrange
    const prBody = [
      '- [x] The ledger traces every element',
      '- [x] A console capture prints no drift line',
    ].join('\n');

    // Act
    const { body, leftOpen } = tickIssueCriteria(ISSUE, prBody, 667);

    // Assert
    expect(body).toBe(
      [
        '### Acceptance criteria',
        '',
        '- [x] The ledger traces every element',
        '- [x] A console capture prints no drift line',
      ].join('\n'),
    );
    expect(leftOpen).toEqual([]);
  });

  it('leaves open and annotates once a box the PR left for a human', () => {
    // Arrange
    const prBody = [
      '- [x] The ledger traces every element',
      '- [ ] A console capture prints no drift line (needs human verification)',
    ].join('\n');

    // Act
    const { body, leftOpen } = tickIssueCriteria(ISSUE, prBody, 667);

    // Assert
    expect(body.split('\n').slice(2)).toEqual([
      '- [x] The ledger traces every element',
      '- [ ] A console capture prints no drift line (needs human verification — #667)',
    ]);
    expect(body.match(/needs human verification/g)).toHaveLength(1);
    expect(leftOpen).toEqual(['A console capture prints no drift line']);
  });

  it('treats a ticked PR box marked for human verification as open', () => {
    // Arrange
    const prBody =
      '- [x] A console capture prints no drift line (needs human verification)';

    // Act
    const { body } = tickIssueCriteria(ISSUE, prBody, 667);

    // Assert
    expect(body).toContain(
      '- [ ] A console capture prints no drift line (needs human verification — #667)',
    );
  });

  it('leaves an issue box with no matching PR line as it is', () => {
    // Arrange
    const prBody = '- [x] The ledger traces every element';

    // Act
    const { body, leftOpen } = tickIssueCriteria(ISSUE, prBody, 667);

    // Assert
    expect(body.split('\n')[3]).toBe('- [ ] A console capture prints no drift line');
    expect(leftOpen).toEqual([]);
  });

  it('leaves alone a box that is no criterion, whatever the PR says of its words', () => {
    // Arrange
    const issue = ['```', '- [ ] A', '```', '- [ ] A', '## Out of scope', '- [ ] A'];

    // Act
    const { body } = tickIssueCriteria(issue.join('\n'), '- [x] A', 1);

    // Assert
    expect(body.split('\n')).toEqual([
      '```',
      '- [ ] A',
      '```',
      '- [x] A',
      '## Out of scope',
      '- [ ] A',
    ]);
  });

  it("does not read the PR's copy of the out-of-scope section as a verdict", () => {
    // Arrange
    const prBody = '- [x] A\n### Out of scope (deferred from issue)\n- [ ] A';

    // Act
    const { body } = tickIssueCriteria('- [ ] A', prBody, 1);

    // Assert
    expect(body).toBe('- [x] A');
  });

  it.each(['- [x] A\n- [ ] A', '- [ ] A\n- [x] A'])(
    'leaves both open when the PR leaves one of two boxes with the same words open: %j',
    (prBody) => {
      // Arrange
      const issue = '## Task\n- [ ] A\n## Done when\n- [ ] A';

      // Act
      const { body } = tickIssueCriteria(issue, prBody, 1);

      // Assert
      expect(body).not.toContain('[x]');
    },
  );

  it('changes nothing more when run on its own output', () => {
    // Arrange
    const prBody = [
      '- [x] The ledger traces every element',
      '- [ ] A console capture prints no drift line (needs human verification)',
    ].join('\n');
    const once = tickIssueCriteria(ISSUE, prBody, 667);

    // Act
    const twice = tickIssueCriteria(once.body, prBody, 667);

    // Assert
    expect(twice.body).toBe(once.body);
    expect(twice.leftOpen).toEqual(once.leftOpen);
  });

  it('annotates before the CR of a CRLF body', () => {
    // Arrange
    const issue = '- [ ] A\r\n- [ ] B\r\n';
    const prBody = '- [x] A\n- [ ] B';

    // Act
    const { body } = tickIssueCriteria(issue, prBody, 1);

    // Assert
    expect(body).toBe('- [x] A\r\n- [ ] B (needs human verification — #1)\r\n');
  });
});

describe('listIssueCriteria', () => {
  it('lists the boxes under every heading, in order and word for word', () => {
    // Arrange
    const issue = [
      '- [ ] Before any heading',
      '## Task',
      '- [ ] Move `a`  to **b**',
      '  - [x] Nested, already ticked',
      '- Not a box',
      '### Done when',
      '1. [ ] Numbered',
      '* [ ] Starred (needs human verification — #7)',
    ].join('\n');

    // Act
    const criteria = listIssueCriteria(issue);

    // Assert
    expect(criteria).toEqual([
      '- [ ] Before any heading',
      '- [ ] Move `a`  to **b**',
      '  - [x] Nested, already ticked',
      '1. [ ] Numbered',
      '* [ ] Starred (needs human verification — #7)',
    ]);
  });

  it.each([
    ['backticks', ['```md', '- [ ] Sample', '```']],
    ['tildes', ['~~~', '- [ ] Sample', '~~~']],
    ['a longer fence around a shorter one', ['````', '```', '- [ ] Sample', '````']],
    ['a fence another character does not close', ['```', '~~~', '- [ ] Sample', '```']],
    ['a fence on a list item', ['- ```', '  - [ ] Sample', '  ```']],
  ])('leaves out a box inside %s, and reads on after it', (_name, block) => {
    // Arrange
    const issue = [...block, '- [ ] Kept'].join('\n');

    // Act
    const criteria = listIssueCriteria(issue);

    // Assert
    expect(criteria).toEqual(['- [ ] Kept']);
  });

  it('leaves out what follows a fence nobody closed, as GitHub draws it', () => {
    // Arrange
    const issue = '- [ ] Kept\n```\n- [ ] Sample';

    // Act
    const criteria = listIssueCriteria(issue);

    // Assert
    expect(criteria).toEqual(['- [ ] Kept']);
  });

  it('reads on after inline code that starts a line with three backticks', () => {
    // Arrange
    const issue = '```pnpm gate``` is the check\n- [ ] Kept';

    // Act
    const criteria = listIssueCriteria(issue);

    // Assert
    expect(criteria).toEqual(['- [ ] Kept']);
  });

  it.each([
    '## Out of scope',
    '## Out of scope / do not touch',
    '## Do not touch (deliberately out of scope)',
    '## Out-of-Scope',
  ])('leaves out the boxes under "%s", up to the next heading as high', (heading) => {
    // Arrange
    const issue = [
      '- [ ] Before',
      heading,
      '- [ ] Later work',
      '### Detail',
      '- [ ] Later detail',
      '## Done when',
      '- [ ] After',
    ].join('\n');

    // Act
    const criteria = listIssueCriteria(issue);

    // Assert
    expect(criteria).toEqual(['- [ ] Before', '- [ ] After']);
  });

  it('does not take a comment in a fenced script for a heading', () => {
    // Arrange
    const issue = ['```bash', '# out of scope', '```', '- [ ] Kept'].join('\n');

    // Act
    const criteria = listIssueCriteria(issue);

    // Assert
    expect(criteria).toEqual(['- [ ] Kept']);
  });

  it('reads a CRLF body, its fences included, without the CRs', () => {
    // Arrange
    const issue = '```\r\n- [ ] Sample\r\n```\r\n## Task\r\n- [ ] A\r\n';

    // Act
    const criteria = listIssueCriteria(issue);

    // Assert
    expect(criteria).toEqual(['- [ ] A']);
  });

  it.each(['', '## Why\n\nProse, and a [link](x).', '- [ ] '])(
    'lists nothing for %j',
    (issue) => {
      // Act
      const criteria = listIssueCriteria(issue);

      // Assert
      expect(criteria).toEqual([]);
    },
  );
});

// The bodies of three issues of this repository, as GitHub held them on
// 30 Dec 2026. None has the `### Acceptance criteria` the merger used to look for.
describe.each([
  { issue: 1206, headings: ['### Task', '### Acceptance'], boxes: 9 },
  { issue: 1411, headings: ['## What the tests hold', '## Done when'], boxes: 10 },
  { issue: 1444, headings: ['## Task', '## Acceptance criteria'], boxes: 8 },
])('the real body of #$issue', ({ issue, headings, boxes }) => {
  const issueBody = read(`__tests__/fixtures/issue-${issue}.md`);

  it('lists every box under its own headings', () => {
    // Arrange
    const written = issueBody.split('\n').filter((line) => /^- \[[ x]\] /.test(line));

    // Act
    const criteria = listIssueCriteria(issueBody);

    // Assert
    expect(issueBody.split('\n')).toEqual(expect.arrayContaining(headings));
    expect(criteria).toHaveLength(boxes);
    expect(criteria).toEqual(written);
  });

  it('is ticked where the pull request ticks the list, and open where it does not', () => {
    // Arrange
    const criteria = listIssueCriteria(issueBody);
    const ticked = criteria.slice(0, -1).map((line) => line.replace('[ ]', '[x]'));
    const left = criteria.at(-1)!;
    const prBody = [
      `Closes #${issue}`,
      '',
      '### Acceptance criteria (from issue)',
      '',
      ...ticked,
      `${left} (needs human verification)`,
      '',
      '### Files changed',
    ].join('\n');

    // Act
    const { body, leftOpen } = tickIssueCriteria(issueBody, prBody, 9);

    // Assert
    expect(listIssueCriteria(body)).toEqual([
      ...ticked,
      `${left} (needs human verification — #9)`,
    ]);
    expect(leftOpen).toEqual([left.replace('- [ ] ', '')]);
  });
});

describe('closingComment', () => {
  it('is the plain merged line when nothing was left open', () => {
    // Arrange
    const url = 'https://github.com/climaa/acceptance-gate/pull/667';

    // Act
    const comment = closingComment(url, []);

    // Assert
    expect(comment).toBe(`Merged via PR ${url}. Completed by Sandcastle.`);
  });

  it('names each criterion left open for a human', () => {
    // Arrange
    const url = 'https://github.com/climaa/acceptance-gate/pull/667';

    // Act
    const comment = closingComment(url, ['A console capture prints no drift line']);

    // Assert
    expect(comment).toMatch(/^Merged via PR .*\/667\. Completed by Sandcastle\./);
    expect(comment).toContain('- [ ] A console capture prints no drift line');
  });
});
