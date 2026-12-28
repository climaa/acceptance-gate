import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import { withoutAmbientGit } from '../../scripts/gate/git-env.mjs';
import {
  hostReceiptProbe,
  mainReceiptReport,
  startingMain,
  type ReceiptProbe,
  type Verdict,
  verdictOf,
} from '../sandcastle-main-receipt.mts';
import { disableAutoGc, removeScratch } from './scratch-remote';

/**
 * A run that lands something on `main` ends by saying whether `main`'s tree has a
 * receipt. Each PR is verified on its head, but the commit that lands has a tree
 * of its own once two branches crossed, and nothing reported that gap.
 */
describe('mainReceiptReport', () => {
  /** A probe whose `origin/main` is `head` after the fetch, with `--verify`'s verdict. */
  const probe = (
    head: string | null,
    verified: boolean | Verdict,
    fetched = true,
    notes = true,
  ) => {
    const calls: string[] = [];
    const verdict: Verdict =
      typeof verified === 'boolean' ? (verified ? 'verified' : 'no-receipt') : verified;
    const fake: ReceiptProbe = {
      refresh: () => {
        calls.push('refresh');
        return { main: fetched, notes: fetched && notes };
      },
      head: () => head,
      verify: () => {
        calls.push('verify');
        return verdict;
      },
    };
    return { fake, calls };
  };

  it('prints nothing when the run left main where it was', () => {
    // Arrange
    const { fake, calls } = probe('aaaaaaa1111', false);

    // Act
    const line = mainReceiptReport('aaaaaaa1111', fake);

    // Assert
    expect(line).toBeNull();
    expect(calls).toEqual(['refresh']);
  });

  it('says main has no receipt, with the commands that fix it, after branches crossed', () => {
    // Arrange
    const { fake } = probe('bbbbbbb2222', false);

    // Act
    const line = mainReceiptReport('aaaaaaa1111', fake);

    // Assert
    expect(line).toBe(
      'main has no receipt bbbbbbb. To give it one:\n' +
        '  git fetch origin refs/notes/gate:refs/notes/gate && ' +
        'git checkout main && git pull --ff-only && pnpm gate && git push origin refs/notes/gate',
    );
  });

  it('says main is verified, with its commit, once a receipt covers its tree', () => {
    // Arrange
    const { fake } = probe('bbbbbbb2222', true);

    // Act
    const line = mainReceiptReport('aaaaaaa1111', fake);

    // Assert
    expect(line).toBe('main verified bbbbbbb');
  });

  it('fetches before it reads main, so receipts written elsewhere count', () => {
    // Arrange
    const { fake, calls } = probe('bbbbbbb2222', true);

    // Act
    mainReceiptReport('aaaaaaa1111', fake);

    // Assert
    expect(calls).toEqual(['refresh', 'verify']);
  });

  it('asks when the starting commit was unreadable, since main may have moved', () => {
    // Arrange
    const { fake } = probe('bbbbbbb2222', true);

    // Act
    const line = mainReceiptReport(null, fake);

    // Assert
    expect(line).toBe('main verified bbbbbbb');
  });

  it('says the answer is unknown when origin/main cannot be read after the run', () => {
    // Arrange
    const { fake } = probe(null, true);

    // Act
    const line = mainReceiptReport('aaaaaaa1111', fake);

    // Assert
    expect(line).toMatch(/^main receipt unknown/);
  });

  it('says the answer is unknown when main could not be fetched, rather than trusting a stale one', () => {
    // Arrange — the stale origin/main still equals the start, which would read as "nothing moved".
    const { fake, calls } = probe('aaaaaaa1111', true, false);

    // Act
    const line = mainReceiptReport('aaaaaaa1111', fake);

    // Assert
    expect(line).toMatch(/^main receipt unknown: .* could not be fetched/);
    expect(calls).toEqual(['refresh']);
  });

  it('does not trust "no receipt" when this host\'s receipts diverged from origin\'s, and says how to join them', () => {
    // Arrange — the notes fetch was refused, so a receipt pushed from elsewhere is not here.
    const { fake } = probe('bbbbbbb2222', false, true, false);

    // Act
    const line = mainReceiptReport('aaaaaaa1111', fake);

    // Assert
    expect(line).toBe(
      "main receipt unknown for bbbbbbb: this host's receipts have diverged from origin's, " +
        'so one written elsewhere may be missing here. Join them, then ask again:\n' +
        '  git fetch origin +refs/notes/gate:refs/notes/gate-origin && ' +
        'git notes --ref=gate merge -s ours refs/notes/gate-origin && git push origin refs/notes/gate',
    );
  });

  it('still says main is verified when the receipts diverged but a receipt was found', () => {
    // Arrange
    const { fake } = probe('bbbbbbb2222', true, true, false);

    // Act
    const line = mainReceiptReport('aaaaaaa1111', fake);

    // Assert
    expect(line).toBe('main verified bbbbbbb');
  });

  it('says the check broke, not that main has no receipt, when --verify fails another way', () => {
    // Arrange
    const { fake } = probe('bbbbbbb2222', 'broken');

    // Act
    const line = mainReceiptReport('aaaaaaa1111', fake);

    // Assert
    expect(line).toMatch(/^main receipt unknown for bbbbbbb: .* broke/);
  });
});

describe('verdictOf', () => {
  const NO_RECEIPT = '✗ no receipt for origin/main (tree 5a6c90ac02db)\n';

  it("reads exit 1 with the gate's own line as no receipt; any other failure is the check breaking", () => {
    // Arrange
    const runs: [number | null, string][] = [
      [0, '✓ origin/main verified'],
      [1, NO_RECEIPT],
      [2, ''],
      [null, ''],
    ];

    // Act
    const verdicts = runs.map(([status, output]) => verdictOf(status, output));

    // Assert
    expect(verdicts).toEqual(['verified', 'no-receipt', 'broken', 'broken']);
  });

  it('reads an exit 1 from an uncaught throw as broken, not as no receipt', () => {
    // Arrange — Node exits 1 on an uncaught error, e.g. a ref that does not resolve.
    const output = "Error: Command failed: git rev-parse 'deadbeef^{tree}'\n";

    // Act
    const verdict = verdictOf(1, output);

    // Assert
    expect(verdict).toBe('broken');
  });
});

/**
 * The probes against a real origin: a bare repository a second clone pushes to, and
 * the host's clone they are asked in.
 */
describe('the probes that ask git and the gate', () => {
  let root: string;
  let origin: string;
  let host: string;
  let other: string;

  const git = (dir: string, ...args: string[]) =>
    execFileSync('git', ['-C', dir, ...args], {
      stdio: 'pipe',
      encoding: 'utf8',
      env: withoutAmbientGit(),
    }).trim();

  const clone = (dir: string) => {
    git(root, 'clone', '-q', origin, dir);
    git(dir, 'config', 'user.email', 'test@example.com');
    git(dir, 'config', 'user.name', 'Sandcastle Test');
  };

  /** A commit pushed to origin's main from the other clone; its sha. */
  const land = (file: string) => {
    fs.writeFileSync(path.join(other, file), file);
    git(other, 'add', file);
    git(other, 'commit', '-q', '-m', file);
    git(other, 'push', '-q', 'origin', 'main');
    return git(other, 'rev-parse', 'HEAD');
  };

  /** A receipt note on `dir`'s HEAD, in a notes history of `dir`'s own. */
  const note = (dir: string, text: string) =>
    git(dir, 'notes', '--ref=gate', 'add', '-f', '-m', text, 'HEAD');

  /** `scripts/gate/run.mjs` in the host, as a script that prints and exits. */
  const standInGate = (output: string, status: number) => {
    fs.mkdirSync(path.join(host, 'scripts/gate'), { recursive: true });
    fs.writeFileSync(
      path.join(host, 'scripts/gate/run.mjs'),
      `process.stdout.write(${JSON.stringify(output)});\nprocess.exit(${status});\n`,
    );
  };

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'sandcastle-receipt-'));
    origin = path.join(root, 'origin.git');
    host = path.join(root, 'host');
    other = path.join(root, 'other');
    git(root, 'init', '-q', '--bare', '-b', 'main', origin);
    disableAutoGc(origin);
    clone(other);
    land('first.txt');
    clone(host);
  });

  afterEach(() => {
    removeScratch(root);
  });

  describe('startingMain', () => {
    it("answers origin/main's commit after a push the host had not fetched", () => {
      // Arrange
      const pushed = land('second.txt');

      // Act
      const start = startingMain(host);

      // Assert
      expect(start).toBe(pushed);
    });

    it('answers null when the fetch fails, rather than the stale commit', () => {
      // Arrange
      git(host, 'remote', 'set-url', 'origin', path.join(root, 'gone.git'));

      // Act
      const start = startingMain(host);

      // Assert
      expect(start).toBeNull();
    });
  });

  describe('hostReceiptProbe().refresh()', () => {
    it('answers main and notes true against that origin', () => {
      // Arrange
      note(other, 'receipt');
      git(other, 'push', '-q', 'origin', 'refs/notes/gate');

      // Act
      const fetched = hostReceiptProbe(host).refresh();

      // Assert
      expect(fetched).toEqual({ main: true, notes: true });
      expect(git(host, 'notes', '--ref=gate', 'show', 'HEAD')).toBe('receipt');
    });

    it('answers main false when the origin is gone', () => {
      // Arrange
      removeScratch(origin);

      // Act
      const fetched = hostReceiptProbe(host).refresh();

      // Assert
      expect(fetched).toEqual({ main: false, notes: false });
    });

    it("answers notes false when the two sides' notes diverged", () => {
      // Arrange
      note(other, 'written elsewhere');
      git(other, 'push', '-q', 'origin', 'refs/notes/gate');
      note(host, 'written here');

      // Act
      const fetched = hostReceiptProbe(host).refresh();

      // Assert
      expect(fetched).toEqual({ main: true, notes: false });
      expect(git(host, 'notes', '--ref=gate', 'show', 'HEAD')).toBe('written here');
    });
  });

  describe('hostReceiptProbe().verify()', () => {
    it.each([
      ['verified', '✓ origin/main verified\n', 0],
      ['no-receipt', '✗ no receipt for origin/main (tree 5a6c90ac02db)\n', 1],
      ['broken', 'Error: a ref that does not resolve\n', 1],
      ['broken', '', 2],
    ] as const)('reads the gate as %s from %j exiting %i', (expected, output, status) => {
      // Arrange
      standInGate(output, status);

      // Act
      const verdict = hostReceiptProbe(host).verify();

      // Assert
      expect(verdict).toBe(expected);
    });

    it('reads a gate that is not there as broken', () => {
      // Arrange — the clone holds no scripts/gate/run.mjs, so node exits 1 with no gate line.

      // Act
      const verdict = hostReceiptProbe(host).verify();

      // Assert
      expect(verdict).toBe('broken');
    });
  });
});
