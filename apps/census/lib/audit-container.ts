/**
 * The audit container: how `census:measure --level 2` runs a repository census
 * does not own (CONTEXT.md, _audit_, _level_). Every function here is pure. It
 * answers the `docker` arguments of each phase, and the sentences its outcomes
 * read as, so a test reads the whole plan without Docker; the script that spawns
 * them is `scripts/measure/audit-container.mjs`.
 *
 * Three phases, each a container of its own, on the image `apps/census/Dockerfile`
 * builds on Sandcastle's:
 *
 * - _Prepare_ mounts the checkout read-only and copies it, `.git` included, into
 *   a volume of the run's own. Nothing later reads the checkout itself, so it is
 *   left byte for byte as it was, ignored files included.
 * - _Install_ runs the package manager in that copy, on a network with no way
 *   out but an allowlisting proxy (`scripts/registry-proxy.mjs`) that opens a
 *   tunnel to the package registry and to nothing else.
 * - _Measure_ runs census itself in the copy with `--network none`: the vitest
 *   suites with coverage, then fallow over the merged map. Both are in the image,
 *   so it needs no network.
 *
 * Every phase runs as the image's user, never root, with every capability
 * dropped, no new privileges, limits on memory, CPUs and processes, and a
 * timeout. Nothing of the host is handed over but the checkout (read-only), the
 * discovery (read-only) and the output directory: no home directory, no Docker
 * socket, no `.env`, no token, and no variable of the host's environment, since
 * every `-e` states its value here.
 */

/** The image `apps/census/Dockerfile` builds. Rebuilt by every level-2 run, from Docker's cache. */
export const AUDIT_IMAGE = 'census-audit:local';

/** Where each phase sees what it is handed. */
export const PATHS = {
  checkout: '/audit/checkout',
  work: '/audit/work',
  out: '/audit/out',
  discovery: '/audit/discovery.json',
  /** census, as the image installed it for Linux. */
  census: '/opt/census',
  /** A file only the audit image holds (apps/census/Dockerfile). */
  marker: '/etc/census-audit-image',
} as const;

/** What the measure phase is told, so census knows it runs inside the container. */
export const CONTAINER_ENV = 'CENSUS_AUDIT_CONTAINER';

/** The user the image names `agent`: never root. */
export const AUDIT_USER = '1000:1000';

export const LIMITS = { memory: '4g', cpus: '2', pids: '1024' } as const;

/** Each phase's ceiling, in seconds; past it `timeout` stops the phase. */
export const TIMEOUTS = { prepare: 10 * 60, install: 20 * 60, measure: 90 * 60 } as const;

/** One suite's ceiling inside the measure phase, in minutes. */
export const SUITE_MINUTES = 20;

export const PROXY_PORT = 3128;

/** The registries the install phase may reach, and nothing else. */
export const REGISTRY_HOSTS = ['registry.npmjs.org', 'registry.yarnpkg.com'] as const;

/** The exit statuses `timeout` gives a command it stopped: 124, or 137 when it had to kill. */
const TIMED_OUT = new Set([124, 137]);

export type Phase = keyof typeof TIMEOUTS;

/** One level-2 run, as the host names it. */
export interface AuditRun {
  /** Prefixes every container, the volume and the network, so all of it is found and removed. */
  id: string;
  image: string;
  /** The audited checkout, an absolute host path. */
  checkout: string;
  /** Where measurement.json and history.json are written, an absolute host path. */
  out: string;
  /** The discovery.json the run was handed, an absolute host path. */
  discovery: string;
  packageManager: PackageManager | null;
}

export type PackageManager = 'pnpm' | 'yarn' | 'npm' | 'bun';

/** What every phase runs under, whatever it runs. */
export function hardening(): string[] {
  return [
    '--user',
    AUDIT_USER,
    '--cap-drop',
    'ALL',
    '--security-opt',
    'no-new-privileges',
    '--memory',
    LIMITS.memory,
    '--cpus',
    LIMITS.cpus,
    '--pids-limit',
    LIMITS.pids,
    // A home of nothing: what the image keeps under /home/agent is not the run's.
    '--env',
    'HOME=/tmp',
  ];
}

const volume = (run: AuditRun) => `type=volume,source=${run.id},target=${PATHS.work}`;

/** `docker run` of one phase's container, its command under `timeout`. */
function phase(
  run: AuditRun,
  name: Phase | 'proxy',
  options: string[],
  command: string[],
): string[] {
  const limited =
    name === 'proxy'
      ? command
      : ['timeout', '--kill-after=30', String(TIMEOUTS[name]), ...command];
  return [
    'run',
    '--rm',
    '--name',
    `${run.id}-${name}`,
    ...hardening(),
    ...options,
    run.image,
    ...limited,
  ];
}

/** _Prepare_: the checkout, read-only, copied whole into the run's volume. */
export function preparePlan(run: AuditRun): string[] {
  return phase(
    run,
    'prepare',
    [
      '--network',
      'none',
      '--mount',
      `type=bind,source=${run.checkout},target=${PATHS.checkout},readonly`,
      '--mount',
      volume(run),
    ],
    ['cp', '-a', `${PATHS.checkout}/.`, `${PATHS.work}/`],
  );
}

/** The network the install phase sits on: internal, so the proxy is its only way out. */
export const networkName = (run: AuditRun) => `${run.id}-net`;
export const proxyName = (run: AuditRun) => `${run.id}-proxy`;

export function networkPlan(run: AuditRun): string[] {
  return ['network', 'create', '--internal', networkName(run)];
}

/**
 * The proxy, census's own code and nothing audited: started detached on the
 * default bridge, then joined to the internal network. The clean-up stops it.
 */
export function proxyPlans(run: AuditRun): string[][] {
  return [
    phase(
      run,
      'proxy',
      ['--detach', '--network', 'bridge'],
      ['node', `${PATHS.census}/apps/census/scripts/registry-proxy.mjs`],
    ),
    ['network', 'connect', networkName(run), proxyName(run)],
  ];
}

/** How each package manager installs from its lockfile; `null` for one the image lacks. */
export function installCommand(manager: PackageManager | null): string[] | null {
  switch (manager) {
    case 'pnpm':
      return ['pnpm', 'install', '--frozen-lockfile'];
    case 'yarn':
      return ['yarn', 'install', '--frozen-lockfile'];
    case 'npm':
      return ['npm', 'ci'];
    case 'bun':
      return null;
    default:
      // None discovered: npm, from a lockfile if there is one.
      return ['npm', 'install'];
  }
}

/** _Install_: the package manager, its every request through the proxy. */
export function installPlan(run: AuditRun): string[] | null {
  const command = installCommand(run.packageManager);
  if (command === null) return null;
  const proxy = `http://${proxyName(run)}:${PROXY_PORT}`;
  const env = [
    `HTTPS_PROXY=${proxy}`,
    `HTTP_PROXY=${proxy}`,
    `npm_config_https_proxy=${proxy}`,
    `npm_config_proxy=${proxy}`,
    'npm_config_registry=https://registry.npmjs.org/',
    'NO_PROXY=',
    'CI=true',
  ].flatMap((pair) => ['--env', pair]);
  return phase(
    run,
    'install',
    [
      '--network',
      networkName(run),
      ...env,
      '--mount',
      volume(run),
      '--workdir',
      PATHS.work,
    ],
    command,
  );
}

/** _Measure_: census in the copy, offline, writing to the output directory. */
export function measurePlan(run: AuditRun, installFailure: string | null): string[] {
  return phase(
    run,
    'measure',
    [
      '--network',
      'none',
      '--env',
      `${CONTAINER_ENV}=1`,
      '--env',
      'CI=true',
      '--mount',
      volume(run),
      '--mount',
      `type=bind,source=${run.out},target=${PATHS.out}`,
      '--mount',
      `type=bind,source=${run.discovery},target=${PATHS.discovery},readonly`,
      '--workdir',
      PATHS.census,
    ],
    [
      'node',
      `${PATHS.census}/apps/census/scripts/measure.mjs`,
      '--root',
      PATHS.work,
      '--out',
      PATHS.out,
      '--config',
      PATHS.discovery,
      '--level',
      '2',
      // The host refused a dirty checkout; what the install changed in the copy is the install's.
      '--allow-dirty',
      ...(installFailure === null ? [] : ['--install-failed', installFailure]),
    ],
  );
}

/** What is left once the run ends, however it ended. Each one may already be gone. */
export function cleanupPlans(run: AuditRun): string[][] {
  return [
    ['rm', '--force', proxyName(run)],
    ['network', 'rm', networkName(run)],
    ['volume', 'rm', '--force', run.id],
  ];
}

/**
 * The image's build: from this repository's root, on Sandcastle's image, with
 * the fallow census pins. The build reaches the network; nothing audited is in it.
 */
export function buildPlan(base: string, fallow: string, root: string): string[] {
  return [
    'build',
    '--file',
    `${root}/apps/census/Dockerfile`,
    '--build-arg',
    `BASE=${base}`,
    '--build-arg',
    `FALLOW_VERSION=${fallow}`,
    '--tag',
    AUDIT_IMAGE,
    root,
  ];
}

/**
 * The tag a Sandcastle run gives its image, from the repository's directory name:
 * the rule `sandcastleImageName` keeps in `.sandcastle/sandcastle-lifecycle.mts`.
 */
export function sandcastleImage(directory: string): string {
  const sanitized = directory.toLowerCase().replace(/[^a-z0-9_.-]/g, '-');
  return `sandcastle:${sanitized || 'local'}`;
}

/** How a phase ended, from its exit status. */
export function phaseOutcome(status: number | null): 'passed' | 'timed out' | 'failed' {
  if (status === 0) return 'passed';
  return status !== null && TIMED_OUT.has(status) ? 'timed out' : 'failed';
}

/** Why the install left the suites unrun, or `null` when it passed. */
export function installFailure(
  manager: PackageManager | null,
  status: number | null,
): string | null {
  const command = installCommand(manager);
  if (command === null)
    return `Its package manager, ${manager}, is not in the audit image`;
  const outcome = phaseOutcome(status);
  if (outcome === 'passed') return null;
  if (outcome === 'timed out')
    return `Its install ran past ${TIMEOUTS.install / 60} minutes`;
  return `Its install (${command.join(' ')}) exited ${status ?? 'on a signal'}`;
}

/**
 * Whether census runs inside the audit container: told so, and in the image that
 * holds the marker. A variable alone on the host never turns level 2 on there.
 */
export function insideAuditContainer(
  env: Readonly<Record<string, string | undefined>>,
  has: (path: string) => boolean,
): boolean {
  return env[CONTAINER_ENV] === '1' && has(PATHS.marker);
}

/** Whether the proxy opens a tunnel to `authority` (`host:port`): a listed registry, on 443. */
export function allowsConnect(
  authority: string | undefined,
  hosts: readonly string[] = REGISTRY_HOSTS,
): boolean {
  const match = /^([a-z0-9.-]+):(\d+)$/i.exec(authority ?? '');
  if (!match) return false;
  return match[2] === '443' && hosts.includes(match[1]!.toLowerCase());
}

/** One workspace's test runner, as the discovery read it. */
export interface DiscoveredRunner {
  workspace: string;
  runner: string;
}

/** Why level 2 runs no suite of a workspace whose runner is not vitest; `undefined` for vitest. */
export function unrunnableSuite(
  tests: readonly DiscoveredRunner[],
  workspace: string,
): string | undefined {
  const runner = tests.find((t) => t.workspace === workspace)?.runner ?? 'none';
  if (runner === 'vitest') return undefined;
  if (runner === 'none') return 'No test runner';
  return `Its runner is ${runner}: level 2 runs vitest suites alone`;
}

/** Whether any workspace's suite is one level 2 runs: without one, nothing is installed. */
export const runsAnySuite = (tests: readonly DiscoveredRunner[]) =>
  tests.some((t) => t.runner === 'vitest');

/**
 * The vitest an audited suite runs: the nearest `node_modules/.bin/vitest` from
 * the suite's directory up to the checkout's root, as the install laid it out.
 */
export function vitestBin(
  cwd: string,
  root: string,
  exists: (path: string) => boolean,
): string | undefined {
  const dirs = [cwd];
  let dir = cwd;
  while (dir !== root && dir.startsWith(`${root}/`)) {
    dir = dir.slice(0, dir.lastIndexOf('/'));
    dirs.push(dir);
  }
  return dirs.map((dir) => `${dir}/node_modules/.bin/vitest`).find(exists);
}

/** Why a suite is unmeasured when its install left no vitest to run it with. */
export const NO_VITEST = 'Its install left no vitest to run it with';

/** How an audited suite's run ended, as spawnSync saw it. */
export interface SuiteRun {
  timedOut: boolean;
  status: number | null;
  /** Whether it wrote its JSON report. */
  reported: boolean;
}

/**
 * Why an audited suite's Code is unmeasured, or `undefined` when it reported.
 * A suite whose tests fail still reports, and its coverage is still read.
 */
export function suiteFailure(run: SuiteRun): string | undefined {
  if (run.timedOut) return `Its suite ran past ${SUITE_MINUTES} minutes`;
  if (!run.reported)
    return `Its suite wrote no report (exit ${run.status ?? 'on a signal'})`;
  return undefined;
}
