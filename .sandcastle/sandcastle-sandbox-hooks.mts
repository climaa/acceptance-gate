// Sandbox startup hooks, split by WHAT THE SANDBOX BIND-MOUNTS.
//
// Deliberately imports NOTHING from this directory — a layering choice, not a
// necessity. `sandcastle-config.mts` is import-safe now (its `gh` preflight and
// turbo-cache log are explicit calls, not import-time side effects); it once
// threw on import, which is why this pure L0 layer exists. Same reasoning as
// sandcastle-model-overrides.mts and sandcastle-worktree-safety.mts.
//
// Why the split exists at all. There used to be one `hooks` const passed to
// every sandbox, and it ran `CI=true pnpm install` on all of them. Two of the
// four sandboxes are HEAD-mode:
//
//   sandcastle.run({ sandbox: docker(...) })      -> planner, merger
//   sandcastle.createSandbox({ branch, ... })     -> implementer/reviewer, rescue
//
// The SDK defaults a bind-mount provider with no branchStrategy to
// `{ type: "head" }`, and head mode mounts `hostRepoDir` — the developer's own
// checkout — at /home/agent/workspace. So that hook ran a full install against
// the HOST's node_modules from inside the container, which rewrote
// node_modules/.modules.yaml with the CONTAINER's store path:
//
//   "storeDir": "/home/agent/workspace/.pnpm-store/v11"   # host: ~/Library/pnpm/store/v11
//
// The host's pnpm then sees a foreign store, decides node_modules must be
// purged and reinstalled, and — with no TTY to confirm at — aborts with
// ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY. That killed the NEXT
// `pnpm sandcastle` at startup, before any phase ran, and equally any
// lint/build/test invoked from a script or CI-like shell.
//
// plan-prompt.md and merge-prompt.md already forbid the AGENT from running a
// bare `pnpm install` in these sandboxes for exactly this reason. The
// orchestrator was running one on its behalf before the agent started, which
// is why the prompt rule never helped. Head-mode sandboxes need no install:
// `pnpm sandcastle` resolves `tsx` from the host's node_modules, so the host
// is provably installed before a head-mode container can exist.
//
// Worktree-mode sandboxes still install, and must: their mount is a fresh
// `git worktree` under .sandcastle/worktrees/ with no node_modules at all.

import { docker } from '@ai-hero/sandcastle/sandboxes/docker';

/** One `onSandboxReady` entry, in the shape @ai-hero/sandcastle expects. */
export type SandboxHook = { command: string; timeoutMs: number };

/** The `hooks` option accepted by sandcastle.run() / createSandbox(). */
export type SandboxHooks = { sandbox: { onSandboxReady: SandboxHook[] } };

/**
 * What the sandbox has mounted at /home/agent/workspace:
 *  - `"head"`     — the host checkout itself. Treat as read-only infrastructure.
 *  - `"worktree"` — a throwaway git worktree. Safe to install into.
 */
export type SandboxMount = 'head' | 'worktree';

// GH_TOKEN in the sandbox env is enough for `gh` CLI commands, but plain
// `git push` won't authenticate from it without a credential helper wired up.
// This bites the merger phase, whose fallback push runs `git push` directly.
//
// The helper alone is not enough, which is why there are two lines.
// `gh auth setup-git` only answers for HTTPS remotes, and every checkout's
// origin is `git@github.com:<owner>/<repo>.git`, so git still went over SSH —
// where the container has no user (`No user exists for uid 501`) and no key.
// That failed the implementer's push on every run, and the merger's opening
// `git fetch origin main` with it. The global `insteadOf` rewrite sends every
// git@github.com: URL, push and fetch alike, over HTTPS to the token the
// helper just wired.
//
// It must run here at runtime rather than as a Dockerfile RUN — GH_TOKEN isn't
// available at docker build time. Gated on GH_TOKEN so it's a no-op (not an
// error) in environments where the token isn't set.
export const GH_AUTH_SETUP_HOOK: SandboxHook = {
  command:
    'if [ -n "$GH_TOKEN" ]; then gh auth setup-git && ' +
    'git config --global url."https://github.com/".insteadOf "git@github.com:"; fi',
  timeoutMs: 60_000,
};

// turbo's default concurrency is 10, sized for a workstation. Inside the
// container's memory a `pnpm gate` build at that width was OOM-killed (exit
// 137), and the implementer spent its time diagnosing an "environmental
// failure" the change had nothing to do with. This bounds turbo from the
// container's own resources: one core left for the agent, and one task per
// 2 GiB, the most a Next.js build here takes; never below 1. Memory is the
// smaller of the cgroup limit (v2, then v1) and MemTotal.
//
// The export goes to the TOP of ~/.bashrc: an env var set inside a hook dies
// with the hook's `docker exec`, while the agent's shell reads ~/.bashrc — and
// Debian's stock copy returns early for a non-interactive shell, so a line
// appended below that guard would never be read. The host is not touched: its
// turbo keeps the default, and the host gate stays authoritative.
// Both hooks below rewrite ~/.bashrc, and the SDK runs a sandbox's
// onSandboxReady hooks concurrently. With one shared `~/.bashrc.tmp` the
// second `mv` found the file already moved (`mv: cannot stat
// '/home/agent/.bashrc.tmp'`) and failed the sandbox; with separate temp files
// the last `mv` would still drop the other hook's line. So each rewrite holds
// a lock (`mkdir` is atomic and needs nothing outside POSIX sh) and uses its
// own temp file.
function prependExport(name: string, value: string): string[] {
  const tmp = `"$HOME/.bashrc.${name}.tmp"`;
  return [
    'until mkdir "$HOME/.bashrc.lock" 2>/dev/null; do sleep 0.1; done',
    'touch "$HOME/.bashrc"',
    `{ echo "export ${name}=${value}"; grep -v "^export ${name}=" "$HOME/.bashrc"; } > ${tmp}`,
    `mv ${tmp} "$HOME/.bashrc"`,
    'rmdir "$HOME/.bashrc.lock"',
  ];
}

export const TURBO_CONCURRENCY_HOOK: SandboxHook = {
  command: [
    'cpus=$(nproc)',
    "kb=$(awk '/^MemTotal:/ {print $2}' /proc/meminfo)",
    'lim=$(cat /sys/fs/cgroup/memory.max /sys/fs/cgroup/memory/memory.limit_in_bytes 2>/dev/null | head -n 1)',
    'case "$lim" in ""|*[!0-9]*) ;; *) [ $((lim / 1024)) -lt "$kb" ] && kb=$((lim / 1024)) ;; esac',
    'n=$((cpus - 1))',
    'm=$((kb / 2097152))',
    '[ "$m" -lt "$n" ] && n=$m',
    '[ "$n" -ge 1 ] || n=1',
    ...prependExport('TURBO_CONCURRENCY', '$n'),
  ].join('; '),
  timeoutMs: 30_000,
};

// Tells `pnpm gate` it runs inside the sandbox (scripts/gate/sandbox.mjs). The
// image has no browser, so e2e can never pass here: the gate skips it with one
// line saying the host push runs it, and writes no receipt, so no later push
// reads "already verified" for a tree whose e2e never ran. Written to the top
// of ~/.bashrc for the same reason as TURBO_CONCURRENCY above. The host never
// sets it, so the host gate is unchanged.
export const SANDBOX_MARK_HOOK: SandboxHook = {
  command: [...prependExport('SANDCASTLE_SANDBOX', '1')].join('; '),
  timeoutMs: 30_000,
};

// CI=true: the sandbox exec has no TTY, so a node_modules state that pnpm
// wants to purge-and-reinstall hits pnpm's interactive "confirm removal"
// prompt and aborts with ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY. CI=true
// auto-confirms. Note this is the SAME failure the host now hits when a
// container stamps its store path into the host's node_modules — CI=true is
// the right answer inside a disposable worktree and the wrong one for a
// developer's checkout, which is why head-mode simply does not install.
//
// `timeout` because the hook's own `timeoutMs` does not end it. The SDK races
// the hook against that limit, but the race waits on a `docker exec` it cannot
// interrupt: on a slow registry an install stalled with no socket open and no
// write for over an hour, and the run waited with it. Killed from inside the
// container, the install ends the hook instead.
//
// 10 minutes per attempt: a whole install took 7 when the registry answered
// metadata in 10–18 s, so a working install fits, and a hung one (27 minutes
// with no output on 28 Nov 2026, the run idle until killed by hand) is cut
// well short of that.
export const PNPM_INSTALL_TIMEOUT_SECONDS = 600;

// The grace `timeout -k` gives pnpm between its TERM and a KILL.
export const PNPM_INSTALL_KILL_AFTER_SECONDS = 30;

// A hung install is the registry's moment, not the lockfile's: a second
// attempt usually goes through. A third would mostly spend another 10 minutes.
export const PNPM_INSTALL_ATTEMPTS = 2;

// The stderr line the last attempt's timeout ends the hook with. The SDK puts
// the hook's stderr in the error createSandbox throws (isInstallTimeout below),
// which is how the worktree sandbox knows not to retry it and the issue
// pipeline knows to say why it failed.
export const PNPM_INSTALL_TIMED_OUT =
  'sandcastle: pnpm install timed out on every attempt';

/**
 * The install command, each attempt under `timeout`. Only a timeout is retried:
 * `timeout` exits 124 when its TERM ended pnpm and 137 when it took the KILL.
 * Any other failure is the install's own and ends the hook with its code.
 * Takes its limits as arguments so a test can run it with a fake pnpm in
 * seconds.
 */
export function boundedInstallCommand(
  limitSeconds: number,
  killAfterSeconds: number,
  attempts: number,
): string {
  const numbers = Array.from({ length: attempts }, (_, i) => i + 1).join(' ');
  const body = [
    `CI=true timeout -k ${killAfterSeconds} ${limitSeconds} pnpm install; rc=$?`,
    'if [ "$rc" -eq 0 ]; then exit 0; fi',
    'if [ "$rc" -ne 124 ] && [ "$rc" -ne 137 ]; then exit "$rc"; fi',
    `echo "sandcastle: pnpm install timed out after ${limitSeconds}s (attempt $attempt/${attempts})" >&2`,
  ].join('; ');
  return (
    `for attempt in ${numbers}; do ${body}; done; ` +
    `echo "${PNPM_INSTALL_TIMED_OUT}" >&2; exit 124`
  );
}

// The SDK's own limit sits a minute past every attempt run to its KILL, so the
// in-container bound always ends the hook first.
export const PNPM_INSTALL_HOOK: SandboxHook = {
  command: boundedInstallCommand(
    PNPM_INSTALL_TIMEOUT_SECONDS,
    PNPM_INSTALL_KILL_AFTER_SECONDS,
    PNPM_INSTALL_ATTEMPTS,
  ),
  timeoutMs:
    PNPM_INSTALL_ATTEMPTS *
      (PNPM_INSTALL_TIMEOUT_SECONDS + PNPM_INSTALL_KILL_AFTER_SECONDS) *
      1000 +
    60_000,
};

/**
 * Whether a sandbox creation failed because every install attempt timed out.
 * The SDK's message opens with the command, which holds the marker inside its
 * `echo`, so only a line that is the marker alone, as the hook printed it,
 * counts.
 */
export function isInstallTimeout(err: unknown): boolean {
  return (
    err instanceof Error &&
    err.message.split('\n').some((line) => line.trim() === PNPM_INSTALL_TIMED_OUT)
  );
}

// pnpm fetches 16 packages at a time by default. On that same slow registry a
// whole install at 16 aborted on fetch timeouts, and at 4 it finished. Set on
// the worktree sandbox's env, not the hook, so the agent's own installs inherit
// it. pnpm 11 reads the `pnpm_config_` prefix (see headSandboxOptions below).
export const WORKTREE_PNPM_ENV = { pnpm_config_network_concurrency: '4' } as const;

/**
 * Hooks for a sandbox mounting `mount`. Returns a fresh object each call so a
 * caller cannot mutate the hooks another sandbox will run.
 *
 * Throws on an unrecognised mount: defaulting would pick one of the two
 * variants silently, and the permissive one writes to the host checkout.
 */
export function hooksFor(mount: SandboxMount): SandboxHooks {
  switch (mount) {
    case 'head':
      return {
        sandbox: {
          onSandboxReady: [
            { ...GH_AUTH_SETUP_HOOK },
            { ...TURBO_CONCURRENCY_HOOK },
            { ...SANDBOX_MARK_HOOK },
          ],
        },
      };
    case 'worktree':
      return {
        sandbox: {
          onSandboxReady: [
            { ...GH_AUTH_SETUP_HOOK },
            { ...TURBO_CONCURRENCY_HOOK },
            { ...SANDBOX_MARK_HOOK },
            { ...PNPM_INSTALL_HOOK },
          ],
        },
      };
    default:
      throw new Error(
        `Unknown sandbox mount ${JSON.stringify(mount)} — expected "head" or ` +
          `"worktree". Refusing to guess: the "worktree" variant runs ` +
          `\`pnpm install\`, which against a head-mounted host checkout ` +
          `rewrites the developer's node_modules.`,
      );
  }
}

/** Planner and merger: the host checkout is mounted — never install. */
export const headHooks: SandboxHooks = hooksFor('head');

/** Implementer/reviewer and the rescue build-verify: fresh worktree, install. */
export const worktreeHooks: SandboxHooks = hooksFor('worktree');

/**
 * The `hooks` + `sandbox` a HEAD-mode agent run takes — the planner (main.mts)
 * and the merger (sandcastle-merge.mts), the two sandboxes that bind-mount the
 * host checkout at /home/agent/workspace. Mirrors createWorktreeSandbox for the
 * worktree-mode pair, so the mount choice lives in one place.
 *
 * headHooks (NOT worktreeHooks) withholds the startup `pnpm install`: any
 * in-container pnpm run touches the host's node_modules. As belt-and-braces the
 * sandbox env suppresses pnpm 11's automatic pre-run deps verification, which
 * would otherwise auto-`pnpm install` and ping-pong host↔container pnpm state (a
 * prior production fix). It MUST be the `pnpm_config_` prefix —
 * `npm_config_verify_deps_before_run` does NOT suppress pnpm 11's verify;
 * `pnpm_config_verify_deps_before_run=false` does — and it covers agents
 * operating before/without the pnpm-workspace.yaml setting.
 *
 * Returns a fresh object each call (docker() builds a new sandbox config), so
 * two HEAD-mode runs never share one.
 */
export function headSandboxOptions(): {
  hooks: SandboxHooks;
  sandbox: ReturnType<typeof docker>;
} {
  return {
    hooks: headHooks,
    sandbox: docker({ env: { pnpm_config_verify_deps_before_run: 'false' } }),
  };
}
