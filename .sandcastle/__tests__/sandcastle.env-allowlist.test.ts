import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { read } from './helpers';
import {
  assertSandboxEnvAllowed,
  disallowedEnvKeys,
  envFileKeys,
} from '../sandcastle-env-allowlist.mts';

describe('envFileKeys', () => {
  it('reads keys, skipping comments, blanks and `export`', () => {
    // Arrange
    const text =
      '# comment\n\nGH_TOKEN=abc\nexport CLAUDE_CODE_OAUTH_TOKEN="x=y"\nBARE\n';

    // Act
    const keys = envFileKeys(text);

    // Assert
    expect(keys).toEqual(['GH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'BARE']);
  });
});

describe('disallowedEnvKeys', () => {
  it('allows the two tokens and any pnpm_config_ key', () => {
    // Arrange
    const text = 'CLAUDE_CODE_OAUTH_TOKEN=\nGH_TOKEN=\npnpm_config_store_dir=/x\n';

    // Act
    const refused = disallowedEnvKeys(text);

    // Assert
    expect(refused).toEqual([]);
  });

  it.each(['TURBO_TOKEN', 'VERCEL_TOKEN', 'DATABASE_URL'])('refuses %s', (key) => {
    // Act
    const refused = disallowedEnvKeys(`GH_TOKEN=\n${key}=x\n`);

    // Assert
    expect(refused).toEqual([key]);
  });

  it('allows everything the committed template names', () => {
    // Act
    const refused = disallowedEnvKeys(read('.env.example'));

    // Assert
    expect(refused).toEqual([]);
  });
});

describe('assertSandboxEnvAllowed', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'sandbox-env-'));
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('passes when there is no local file', () => {
    // Act & Assert
    expect(() => assertSandboxEnvAllowed(join(dir, '.env'))).not.toThrow();
  });

  it('passes a file with only the keys a sandbox needs', () => {
    // Arrange
    const file = join(dir, '.env');
    writeFileSync(file, 'GH_TOKEN=x\n');

    // Act & Assert
    expect(() => assertSandboxEnvAllowed(file)).not.toThrow();
  });

  it('names the key and never its value', () => {
    // Arrange
    const file = join(dir, '.env');
    writeFileSync(file, 'GH_TOKEN=x\nTURBO_TOKEN=do-not-print-me\n');

    // Act
    const refuse = () => assertSandboxEnvAllowed(file);

    // Assert
    expect(refuse).toThrow(/TURBO_TOKEN/);
    expect(refuse).not.toThrow(/do-not-print-me/);
  });
});
