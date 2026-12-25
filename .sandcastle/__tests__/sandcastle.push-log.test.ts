import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { pushFailureSummary, pushLogLine, recordPush } from '../sandcastle-push-log.mts';

const AT = new Date('2026-10-01T03:04:05.678Z');

describe('pushLogLine', () => {
  it('names the branch and that it was published', () => {
    // Act
    const line = pushLogLine(AT, 'sandcastle/a', { ok: true, output: 'a long gate log' });

    // Assert
    expect(line).toBe('2026-10-01T03:04:05.678Z sandcastle/a ok\n');
  });

  it('names the checks that refused it', () => {
    // Arrange
    const output = 'building…\n✗ gate (fast) — test, typecheck\nerror: failed to push\n';

    // Act
    const line = pushLogLine(AT, 'sandcastle/a', { ok: false, output });

    // Assert
    expect(line).toBe(
      '2026-10-01T03:04:05.678Z sandcastle/a failed gate: test, typecheck\n',
    );
  });
});

describe('pushFailureSummary', () => {
  it.each([
    [
      'the last line, when the push failed outside the gate',
      'x\nno route to host\n\n',
      'no route to host',
    ],
    ['that it failed, when it printed nothing', '', 'push failed'],
  ])('gives %s', (_case, output, expected) => {
    // Act & Assert
    expect(pushFailureSummary(output)).toBe(expected);
  });
});

describe('recordPush', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'sandcastle-push-log-'));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });

  it('adds one line per push, creating the file on the first', () => {
    // Arrange
    const file = join(dir, 'logs', 'push.log');

    // Act
    recordPush('sandcastle/a', { ok: true, output: '' }, file);
    recordPush('sandcastle/b', { ok: false, output: 'refused' }, file);

    // Assert
    expect(readFileSync(file, 'utf8')).toMatch(
      /^\S+ sandcastle\/a ok\n\S+ sandcastle\/b failed refused\n$/,
    );
  });

  it('warns and goes on when the line cannot be written', () => {
    // Arrange
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    // Act
    recordPush('sandcastle/a', { ok: true, output: '' }, dir);

    // Assert
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(`could not write ${dir}`));
  });
});
