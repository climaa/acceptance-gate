import { describe, expect, it } from 'vitest';

import {
  compiles,
  keeps,
  LANE_CONFIG,
  lanesIn,
  scenariosNotRun,
  scenariosRun,
} from '@/lib/collect/bdd-lanes.ts';

const CONFIG = 'apps/e2e/playwright.config.ts';
const lanes = (source: string, config = CONFIG) => lanesIn(config, source);
const bdd = (options: string, before = '') =>
  `${before}\nconst testDir = defineBddConfig({ ${options} });`;

describe('LANE_CONFIG', () => {
  it.each([
    ['playwright.config.ts', true],
    ['apps/e2e/playwright.local.config.ts', true],
    ['apps/e2e/playwright.demo-tables.config.mjs', true],
    ['apps/e2e/playwright.config.test.ts', false],
    ['apps/e2e/not-playwright.config.ts', false],
  ])('reads %s as a lane’s config: %s', (file, expected) => {
    // Act
    const matches = LANE_CONFIG.test(file);

    // Assert
    expect(matches).toBe(expected);
  });
});

describe('lanesIn', () => {
  it('reads one glob, from the repository’s root, and no tags', () => {
    // Act
    const read = lanes(bdd("features: 'features/acceptance/**/*.feature', steps: 's'"));

    // Assert
    expect(read).toEqual({
      state: 'read',
      lanes: [
        { config: CONFIG, features: ['apps/e2e/features/acceptance/**/*.feature'] },
      ],
    });
  });

  it('reads a config at the root as it is written', () => {
    // Act
    const read = lanes(bdd("features: 'features/*.feature'"), 'playwright.config.ts');

    // Assert
    expect(read).toMatchObject({ lanes: [{ features: ['features/*.feature'] }] });
  });

  it('follows a list of the same file through its map, and reads the tags', () => {
    // Arrange
    const before =
      "export const API: readonly string[] = ['a.feature', 'b.feature'] as const;";
    const options =
      "features: API.map((feature) => `features/acceptance/${feature}`), tags: '@api and not @wip'";

    // Act
    const read = lanes(bdd(options, before));

    // Assert
    expect(read).toMatchObject({
      lanes: [
        {
          features: [
            'apps/e2e/features/acceptance/a.feature',
            'apps/e2e/features/acceptance/b.feature',
          ],
          tags: '@api and not @wip',
        },
      ],
    });
  });

  it('reads a list with a constant in a template and files taken away', () => {
    // Arrange
    const before = "const ROOT = 'features/acceptance';\nconst OUT = ['x.feature'];";
    const options =
      'features: [`${ROOT}/**/*.feature`, ...OUT.map((feature) => `!${ROOT}/${feature}`)]';

    // Act
    const read = lanes(bdd(options, before));

    // Assert
    expect(read).toMatchObject({
      lanes: [
        {
          features: [
            'apps/e2e/features/acceptance/**/*.feature',
            '!apps/e2e/features/acceptance/x.feature',
          ],
        },
      ],
    });
  });

  it('reads every lane of a config that states several', () => {
    // Arrange
    const source = `${bdd("features: ('a/*.feature'), tags: TAGS", "const TAGS = '@a';")}\n${bdd("features: 'b/*.feature'")}`;

    // Act
    const read = lanes(source);

    // Assert
    expect(read).toMatchObject({
      lanes: [
        { features: ['apps/e2e/a/*.feature'], tags: '@a' },
        { features: ['apps/e2e/b/*.feature'] },
      ],
    });
  });

  it('states no lane for a config that compiles no feature', () => {
    // Act
    const read = lanes("export default defineConfig({ testDir: 'docs' });");

    // Assert
    expect(read).toEqual({ state: 'read', lanes: [] });
  });

  it.each([
    [
      'options from elsewhere',
      'defineBddConfig(options);',
      'its options are not written out',
    ],
    ['no options', 'defineBddConfig();', 'its options are not written out'],
    ['no features', bdd("steps: 's'"), 'its features cannot be read'],
    ['an imported list', bdd('features: IMPORTED'), 'its features cannot be read'],
    ['a call', bdd('features: listed()'), 'its features cannot be read'],
    [
      'a method that is no map',
      bdd('features: A.filter((a) => a)', "const A = ['a'];"),
      'its features cannot be read',
    ],
    [
      'a map over a function',
      bdd('features: A.map(named)', "const A = ['a'];"),
      'its features cannot be read',
    ],
    [
      'a map with a body',
      bdd('features: A.map((a) => { return a; })', "const A = ['a'];"),
      'its features cannot be read',
    ],
    [
      'a map that takes its item apart',
      bdd('features: A.map(([a]) => a)', "const A = ['a'];"),
      'its features cannot be read',
    ],
    [
      'a map that reads elsewhere',
      bdd('features: A.map((a) => `${other}/${a}`)', "const A = ['a'];"),
      'its features cannot be read',
    ],
    [
      'a template over a list',
      bdd('features: `${A}/x`', "const A = ['a', 'b'];"),
      'its features cannot be read',
    ],
    [
      'a list with an unknown item',
      bdd("features: ['a', env.B]"),
      'its features cannot be read',
    ],
    [
      'tags from the environment',
      bdd("features: 'a', tags: process.env.TAGS"),
      'its tags cannot be read',
    ],
    [
      'a list of tags',
      bdd("features: 'a', tags: ['@a', '@b']"),
      'its tags cannot be read',
    ],
  ])('says a lane is unknown with %s', (_, source, why) => {
    // Act
    const read = lanes(source);

    // Assert
    expect(read).toEqual({ state: 'unknown', config: CONFIG, why });
  });
});

describe('compiles', () => {
  const lane = {
    config: CONFIG,
    features: [
      'e2e/features/acceptance/**/*.feature',
      '!e2e/features/acceptance/x.feature',
    ],
  };

  it.each([
    ['e2e/features/acceptance/a.feature', true],
    ['e2e/features/acceptance/deep/er/a.feature', true],
    ['e2e/features/acceptance/x.feature', false],
    ['e2e/features/local/a.feature', false],
    ['e2e/features/acceptance/a.feature.bak', false],
  ])('%s: %s', (file, expected) => {
    // Act
    const compiled = compiles(lane, file);

    // Assert
    expect(compiled).toBe(expected);
  });

  it('reads `*` within one folder, `?` as one character and `**` as any path', () => {
    // Arrange
    const of = (features: string[]) => ({ config: CONFIG, features });

    // Act
    const compiled = [
      compiles(of(['f/*.feature']), 'f/a.feature'),
      compiles(of(['f/*.feature']), 'f/g/a.feature'),
      compiles(of(['f/?.feature']), 'f/a.feature'),
      compiles(of(['f/?.feature']), 'f/ab.feature'),
      compiles(of(['f/**']), 'f/g/a.feature'),
      compiles(of(['!f/a.feature']), 'f/b.feature'),
    ];

    // Assert
    expect(compiled).toEqual([true, false, true, false, true, false]);
  });
});

describe('keeps', () => {
  const lane = {
    config: CONFIG,
    features: [],
    tags: '@core and not (@api and not @web)',
  };

  it.each([
    [['@core'], true],
    [['@core', '@api'], false],
    [['@core', '@api', '@web'], true],
    [[], false],
    [['@core', '@skip'], false],
    [['@core', '@fixme'], false],
  ])('a scenario tagged %j: %s', (tags, expected) => {
    // Act
    const kept = keeps(lane, tags);

    // Assert
    expect(kept).toBe(expected);
  });

  it('keeps every scenario of a lane with no tags, but one never run', () => {
    // Arrange
    const open = { config: CONFIG, features: [] };

    // Act
    const kept = [keeps(open, []), keeps(open, ['@any']), keeps(open, ['@skip'])];

    // Assert
    expect(kept).toEqual([true, true, false]);
  });
});

describe('scenariosRun', () => {
  const web = { config: CONFIG, features: ['f/*.feature'], tags: '@web' };
  const api = { config: CONFIG, features: ['f/a.feature'], tags: '@api' };

  it('counts once a scenario two lanes run, and not one that none keeps', () => {
    // Arrange
    const scenarios = [['@web', '@api'], ['@api'], ['@later'], ['@web']];

    // Act
    const run = scenariosRun([web, api], 'f/a.feature', scenarios);

    // Assert
    expect(run).toBe(3);
  });

  it('asks only the lanes that compile the file', () => {
    // Act
    const run = [
      scenariosRun([web, api], 'f/b.feature', [['@api'], ['@web']]),
      scenariosRun([web, api], 'g/a.feature', [['@api'], ['@web']]),
    ];

    // Assert
    expect(run).toEqual([1, 0]);
  });
});

describe('scenariosNotRun', () => {
  const web = { config: CONFIG, features: ['f/*.feature'], tags: '@web' };
  const named = (name: string, ...tags: string[]) => ({ name, tags });

  it('names once each scenario no lane keeps, an outline by its one name', () => {
    // Arrange
    const scenarios = [
      named('runs', '@web'),
      named('later', '@later'),
      named('rows', '@later'),
      named('rows', '@later'),
      named('half', '@web'),
      named('half', '@later'),
    ];

    // Act
    const left = scenariosNotRun([web], 'f/a.feature', scenarios);

    // Assert
    expect(left).toEqual(['later', 'rows', 'half']);
  });

  it('names none of a file no lane compiles: it is no part of any suite', () => {
    // Act
    const left = scenariosNotRun([web], 'g/a.feature', [named('later', '@later')]);

    // Assert
    expect(left).toEqual([]);
  });
});
