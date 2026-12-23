// @ts-check
//
// A gate run by hand or by the hook never reads or writes a Turbo remote cache.
//
// A `TURBO_TOKEN`/`TURBO_TEAM` exported in a shell profile applies to every
// repository on the machine, and the gate's checks run bare `turbo`. Left alone, a
// gate would replay results another team's cache holds, green for work it never
// ran, and write its own into that team. So its checks get the local cache only.
//
// CI and the Sandcastle sandbox keep theirs: there the credentials are the
// repository's own, set on purpose, and no shell profile is in reach.
import { inSandbox } from './sandbox.mjs';

/** The remote-cache variables a check never sees. */
const REMOTE_VARIABLES = ['TURBO_TOKEN', 'TURBO_TEAM', 'TURBO_TEAMID', 'TURBO_API'];

/**
 * `env` with the remote cache switched off, on a person's machine.
 *
 * @param {NodeJS.ProcessEnv} env
 * @returns {NodeJS.ProcessEnv}
 */
export function withLocalTurboCache(env) {
  if (inSandbox(env) || (env.CI ?? '') !== '') return env;

  const local = Object.entries(env).filter(([name]) => !REMOTE_VARIABLES.includes(name));

  return { ...Object.fromEntries(local), TURBO_CACHE: 'local:rw' };
}
