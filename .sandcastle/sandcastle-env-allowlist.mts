// `.sandcastle/.env` may name only the keys a sandbox needs.
//
// The sandcastle package injects every key PRESENT in that file into every
// sandbox, where an agent can read it. So a line carried along from the root
// `.env`, a deploy token or a database address, would reach every agent. The
// file is checked at startup, by name: a value is never read into a message.

import { existsSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

/** The keys the file may hold: exact names, plus one prefix. */
export const ALLOWED_ENV_KEYS: readonly string[] = [
  'CLAUDE_CODE_OAUTH_TOKEN',
  'GH_TOKEN',
];
export const ALLOWED_ENV_PREFIX = 'pnpm_config_';

/** The keys a dotenv file declares, in file order. */
export function envFileKeys(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim().replace(/^export\s+/, ''))
    .filter((line) => line !== '' && !line.startsWith('#'))
    .map((line) => line.split('=', 1)[0]!.trim());
}

/** The keys in a dotenv file that may not reach a sandbox. */
export function disallowedEnvKeys(text: string): string[] {
  return envFileKeys(text).filter(
    (key) => !ALLOWED_ENV_KEYS.includes(key) && !key.startsWith(ALLOWED_ENV_PREFIX),
  );
}

const ENV_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '.env');

/** Refuses to start when `.sandcastle/.env` names a key outside the list. */
export function assertSandboxEnvAllowed(file: string = ENV_FILE): void {
  if (!existsSync(file)) return;
  const offending = disallowedEnvKeys(readFileSync(file, 'utf8'));
  if (offending.length === 0) return;
  throw new Error(
    `.sandcastle/.env names ${offending.join(', ')}, which would reach every sandbox. ` +
      `Only ${ALLOWED_ENV_KEYS.join(', ')} and ${ALLOWED_ENV_PREFIX}* may. ` +
      'Remove the line; refusing to start.',
  );
}
