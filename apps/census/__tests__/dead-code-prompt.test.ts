import { describe, expect, it } from 'vitest';

import { boundariesPrompt, DEAD_WORK } from '@/lib/dead-code-prompt.ts';
import { findingPrompt, type Priority, priorityPrompt } from '@/lib/findings.ts';
import type { DeadKind } from '@/lib/dead-code-pages.ts';

const FINDING = { subject: 'run (lib/a.ts:3)', path: 'lib/a.ts' };

describe('findingPrompt', () => {
  it.each<[DeadKind, Priority, string]>([
    ['files', 'medium', '/sc:cleanup lib/a.ts --type files --safe delete '],
    ['files', 'verify', '/sc:cleanup lib/a.ts --type files --safe --interactive verify '],
    ['exports', 'medium', '/sc:cleanup lib/a.ts --type code --safe delete '],
    ['types', 'low', '/sc:cleanup lib/a.ts --type code --safe stop exporting '],
    [
      'exports',
      'verify',
      '/sc:cleanup lib/a.ts --type code --safe --interactive verify ',
    ],
    ['unlisted-dependencies', 'high', '/sc:implement declare '],
    ['cycles', 'high', '/sc:implement break the import cycle '],
  ])(
    'opens %s of %s priority with its command, then the finding',
    (kind, priority, opening) => {
      // Act
      const prompt = findingPrompt(DEAD_WORK, kind, priority, FINDING);

      // Assert
      expect(prompt.startsWith(`${opening}run (lib/a.ts:3): `)).toBe(true);
    },
  );

  it('keeps the code of an export its own file uses', () => {
    // Act
    const prompt = findingPrompt(DEAD_WORK, 'exports', 'low', FINDING);

    // Assert
    expect(prompt).toContain('drop only the export and keep the code');
  });

  it('checks a file in doubt before it is deleted', () => {
    // Act
    const prompt = findingPrompt(DEAD_WORK, 'files', 'verify', FINDING);

    // Assert
    expect(prompt).toContain('delete it only if nothing does');
  });

  it('refuses a priority the kind never has', () => {
    // Act & Assert
    expect(() => findingPrompt(DEAD_WORK, 'cycles', 'low', FINDING)).toThrow(
      'no cycles finding',
    );
  });
});

describe('priorityPrompt', () => {
  it('asks once and lists every finding, one a line', () => {
    // Act
    const [ask, ...rows] = priorityPrompt(DEAD_WORK, 'exports', 'low', [
      'a (x:1)',
      'b (y:2)',
    ]).split('\n');

    // Assert
    expect(ask).toMatch(
      /^\/sc:cleanup --type code --safe stop exporting each of these, one at a time: /,
    );
    expect(rows).toEqual(['- a (x:1)', '- b (y:2)']);
  });
});

describe('boundariesPrompt', () => {
  it('proposes boundaries and stops for the owner', () => {
    // Act
    const prompt = boundariesPrompt({ fallow: '3.36.0' });

    // Assert
    expect(prompt).toMatch(/^\/sc:implement propose the architecture boundaries/);
    expect(prompt).toContain('npx -y fallow@3.36.0 architecture --boundaries');
    expect(prompt).toContain('stop for owner review');
  });

  it('copies nothing where fallow did not run', () => {
    // Act
    const prompt = boundariesPrompt({ vulture: '2.16' });

    // Assert
    expect(prompt).toBeUndefined();
  });
});
