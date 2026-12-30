import { listCriteria } from '../sandcastle-list-criteria.mts';
import type { GhRunner } from '../sandcastle-tick-criteria.mts';

// The merger's Step 2a, with `gh` answered from memory.

function list(argv: string[], run: GhRunner) {
  const out: string[] = [];
  const err: string[] = [];
  const code = listCriteria(argv, run, {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
  });
  return { code, out: out.join(''), err: err.join('') };
}

describe('listCriteria', () => {
  it('prints one criterion per line, read from the issue it is given', () => {
    // Arrange
    const calls: string[][] = [];
    const run: GhRunner = (args) => {
      calls.push(args);
      return JSON.stringify({ body: '## Task\n\n- [ ] A\n\n## Done when\n\n- [ ] B\n' });
    };

    // Act
    const result = list(['1452'], run);

    // Assert
    expect(result).toEqual({ code: 0, out: '- [ ] A\n- [ ] B\n', err: '' });
    expect(calls).toEqual([['issue', 'view', '1452', '--json', 'body']]);
  });

  it('prints nothing and exits 0 for an issue with no boxes', () => {
    // Arrange
    const run: GhRunner = () => JSON.stringify({ body: '## Why\n\nProse.' });

    // Act
    const result = list(['1452'], run);

    // Assert
    expect(result).toEqual({ code: 0, out: '', err: '' });
  });

  it('fails when gh does, so an unread issue is not one with no criteria', () => {
    // Arrange
    const run: GhRunner = () => {
      throw new Error('gh: not found');
    };

    // Act
    const act = () => list(['1452'], run);

    // Assert
    expect(act).toThrow('gh: not found');
  });

  it.each([[[]], [['issue']]])('refuses %j with the usage, asking gh nothing', (argv) => {
    // Arrange
    const run = vi.fn<GhRunner>();

    // Act
    const result = list(argv, run);

    // Assert
    expect(result).toEqual({
      code: 2,
      out: '',
      err: 'usage: sandcastle-list-criteria.mts <issue>\n',
    });
    expect(run).not.toHaveBeenCalled();
  });
});
