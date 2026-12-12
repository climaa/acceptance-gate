// @ts-check
//
// What `pnpm manual:stills` decides before it starts anything, where the
// manual's unit tests can reach it: the arguments it takes and the commands
// and environment it runs the `docs` lane with. `stills.mjs` is the process
// around it.

export const USAGE =
  'Usage: pnpm manual:stills [--product <slug>] [--tour <slug>] [--out <dir>] [--port <n>]';

/** The parent's one product: what a run with no `--product` takes. */
export const DEFAULT_PRODUCT = 'visual-diff';

const FLAGS = new Set(['--product', '--tour', '--out', '--port']);

export class StillsArgsError extends Error {
  name = 'StillsArgsError';
}

/**
 * @param {readonly string[]} argv
 * @returns {Map<string, string>}
 */
function flagValues(argv) {
  const values = new Map();

  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index] ?? '';
    const value = argv[index + 1];

    if (!FLAGS.has(flag))
      throw new StillsArgsError(`Unknown argument "${flag}". ${USAGE}`);
    if (value === undefined || value.startsWith('--')) {
      throw new StillsArgsError(`${flag} needs a value. ${USAGE}`);
    }
    if (values.has(flag)) throw new StillsArgsError(`${flag} is given twice. ${USAGE}`);
    values.set(flag, value);
  }

  return values;
}

/**
 * @param {string | undefined} raw
 * @returns {number | undefined}
 */
function portOf(raw) {
  if (raw === undefined) return undefined;

  const port = Number(raw);

  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new StillsArgsError(`--port "${raw}" is not a port between 1024 and 65535.`);
  }

  return port;
}

/**
 * The run a command line asks for. `out` is undefined when the stills go
 * where §8.2 puts them, the manual app itself.
 *
 * @param {readonly string[]} argv
 * @returns {{ product: string, tour?: string, out?: string, port?: number }}
 */
export function parseStillsArgs(argv) {
  const values = flagValues(argv);
  const tour = values.get('--tour');
  const out = values.get('--out');
  const port = portOf(values.get('--port'));

  return {
    product: values.get('--product') ?? DEFAULT_PRODUCT,
    ...(tour === undefined ? {} : { tour }),
    ...(out === undefined ? {} : { out }),
    ...(port === undefined ? {} : { port }),
  };
}

/**
 * The environment the `docs` config and its spec read: what to take, where
 * to write it, from which commit.
 *
 * @param {{ product: string, tour?: string, port?: number }} args
 * @param {string} outRoot
 * @param {string} commit
 * @returns {Record<string, string>}
 */
export function laneEnv(args, outRoot, commit) {
  return {
    STILLS_PRODUCT: args.product,
    STILLS_OUT: outRoot,
    STILLS_COMMIT: commit,
    ...(args.tour === undefined ? {} : { STILLS_TOUR: args.tour }),
    ...(args.port === undefined ? {} : { STILLS_PORT: String(args.port) }),
  };
}

/**
 * Where a run writes: `--out` when given, otherwise the manual app itself,
 * whose `public/stills/` and `content/stills/` §8.2 names.
 *
 * @param {{ out?: string }} args
 * @param {string} app the manual app's directory
 * @param {(path: string) => string} resolve
 * @returns {string}
 */
export function outRootOf(args, app, resolve) {
  return args.out === undefined ? app : resolve(args.out);
}

/**
 * What a run executes, in order, each as `pnpm` arguments: the console's
 * build, then the `docs` lane.
 *
 * @returns {readonly (readonly string[])[]}
 */
export function laneCommands() {
  return [
    ['turbo', 'run', 'build', '--filter=@gate/visual-diff-ui'],
    [
      '--filter',
      '@gate/e2e',
      'exec',
      'playwright',
      'test',
      '--config',
      'playwright.docs.config.ts',
    ],
  ];
}
