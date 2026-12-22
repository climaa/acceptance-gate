import { describe, expect, it } from 'vitest';

import {
  boundariesPrompt,
  deadCodePrompt,
  type DeadCount,
} from '@/lib/dead-code-prompt.ts';

const FALLOW = { fallow: '3.36.0' };
const VULTURE = { vulture: '2.16' };

describe('deadCodePrompt', () => {
  it.each<[DeadCount, string, string]>([
    ['files', '/sc:cleanup --type files --safe --interactive ', 'unused_files'],
    ['exports', '/sc:cleanup --type code --safe ', 'unused_exports'],
    ['types', '/sc:cleanup --type code --safe ', 'unused_types'],
    ['unlistedDeps', '/sc:implement ', 'unlisted_dependencies'],
    ['cycles', '/sc:implement ', 'circular_dependencies'],
  ])('opens %s with its command and says where its list is', (kind, command, key) => {
    // Act
    const prompt = deadCodePrompt(kind, 3, FALLOW)!;

    // Assert
    expect(prompt.startsWith(command)).toBe(true);
    expect(prompt).toContain(
      `listed under ${key} in npx -y fallow@3.36.0 dead-code --format json: `,
    );
  });

  it('asks for a check by name before a file is deleted', () => {
    // Act
    const prompt = deadCodePrompt('files', 56, FALLOW);

    // Assert
    expect(prompt).toContain('the 56 files nothing imports');
    expect(prompt).toContain(
      'first check whether a script, a config, a glob or a framework loads each one by name; delete it only if nothing does',
    );
  });

  it('names one of a kind in the singular', () => {
    // Act
    const prompt = deadCodePrompt('types', 1, FALLOW);

    // Assert
    expect(prompt).toContain('the 1 exported type nothing references');
  });

  it.each([0, undefined])('copies nothing for a count of %s', (count) => {
    // Act
    const prompt = deadCodePrompt('cycles', count, FALLOW);

    // Assert
    expect(prompt).toBeUndefined();
  });

  it('reads vulture alone in a Python-only repository', () => {
    // Act
    const prompt = deadCodePrompt('exports', 7, VULTURE);

    // Assert
    expect(prompt).toContain('uvx --from vulture==2.16 vulture .');
    expect(prompt).not.toContain('npx');
  });

  it('reads both tools in a mixed repository', () => {
    // Act
    const prompt = deadCodePrompt('files', 7, { ...FALLOW, ...VULTURE });

    // Assert
    expect(prompt).toContain('npx -y fallow@3.36.0');
    expect(prompt).toContain('uvx --from vulture==2.16');
  });

  it('copies nothing where no recorded tool can list the count', () => {
    // Act
    const prompt = deadCodePrompt('types', 2, VULTURE);

    // Assert
    expect(prompt).toBeUndefined();
  });
});

describe('boundariesPrompt', () => {
  it('proposes boundaries and stops for the owner', () => {
    // Act
    const prompt = boundariesPrompt(FALLOW);

    // Assert
    expect(prompt).toMatch(/^\/sc:implement propose the architecture boundaries/);
    expect(prompt).toContain('npx -y fallow@3.36.0 architecture --boundaries');
    expect(prompt).toContain('stop for owner review');
  });

  it('copies nothing where fallow did not run', () => {
    // Act
    const prompt = boundariesPrompt(VULTURE);

    // Assert
    expect(prompt).toBeUndefined();
  });
});
