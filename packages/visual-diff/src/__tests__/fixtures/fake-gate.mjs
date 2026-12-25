import path from 'node:path';

import { defaultDeps } from '../../commands.mjs';
import { HOST, PATHS } from '../../policy.mjs';

export const ROOT = '/repo';
export const HOST_ENV = {
  platform: 'linux',
  arch: 'x64',
  image: HOST.image,
  playwright: '1.62.1',
};
export const CHROMIUM = '141.0.0.0';

const at = (relative) => path.join(ROOT, relative);

export const baselineAt = (key) => path.join(at(PATHS.baselines), `${key}.png`);
export const ENV_PATH = at(PATHS.baselineEnv);

/** An atom's index entry: captured at one viewport in both themes, two variants. */
export const story = (id, overrides = {}) => ({
  id,
  title: 'Atoms/Button',
  type: 'story',
  importPath: 'packages/ui/src/atoms/Button/Button.stories.tsx',
  tags: [],
  ...overrides,
});

const enoent = (file) => Object.assign(new Error(`ENOENT: ${file}`), { code: 'ENOENT' });

/** The command layer over a filesystem that is one Map, with no browser and no socket.
 *  `writes` and `removed` say what a command did to it, `captured` and `compared` what
 *  it asked for. Everything pure is `defaultDeps()`'s own.
 *  @param {{ stories: object[], baselines?: Record<string, Uint8Array>,
 *            shot?: (variant: object) => Uint8Array, result?: object,
 *            env?: Record<string, string> }} options */
export function fakeGate({ stories, baselines = {}, shot, result = {}, env = {} }) {
  const store = new Map(
    Object.entries(baselines).map(([key, bytes]) => [baselineAt(key), bytes]),
  );
  store.set(
    at(`${PATHS.storybookStatics[0]}/index.json`),
    JSON.stringify({ v: 5, entries: Object.fromEntries(stories.map((s) => [s.id, s])) }),
  );
  const writes = new Map();
  const captured = [];
  const compared = [];
  const bytesOf = shot ?? ((variant) => new TextEncoder().encode(variant.key));

  return {
    ...defaultDeps(),
    storybookStatics: PATHS.storybookStatics.slice(0, 1),
    env,
    writes,
    captured,
    compared,
    fs: {
      readFile: async (file, encoding) => {
        if (!store.has(file)) throw enoent(file);
        return encoding ? String(store.get(file)) : store.get(file);
      },
      writeFile: async (file, data) => {
        writes.set(file, data);
        store.set(file, data);
      },
      mkdir: async () => undefined,
      readdir: async (dir) =>
        [...store.keys()]
          .filter((file) => path.dirname(file) === dir)
          .map((file) => path.basename(file)),
      rm: async (file) => void store.delete(file),
    },
    serve: async () => ({ baseUrl: 'http://127.0.0.1:4242', close: async () => {} }),
    capture: async ({ variants }) => {
      captured.push(...variants);
      return {
        chromium: CHROMIUM,
        captures: variants.map((variant) => ({
          ...variant,
          bucket: 'captured',
          bytes: bytesOf(variant),
          width: 200,
          height: 100,
          violations: [],
          error: null,
          ...result,
        })),
      };
    },
    compare: ({ captures }) => {
      compared.push(...captures);
      return [];
    },
    host: async () => HOST_ENV,
  };
}
