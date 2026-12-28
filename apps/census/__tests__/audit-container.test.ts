import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  allowsConnect,
  buildPlan,
  cleanupPlans,
  insideAuditContainer,
  installFailure,
  installPlan,
  measurePlan,
  networkPlan,
  phaseOutcome,
  preparePlan,
  proxyPlans,
  sandcastleImage,
  suiteFailure,
  unrunnableSuite,
  vitestBin,
  type AuditRun,
} from '@/lib/audit-container.ts';

/**
 * The audit container's plan: the `docker` arguments of each phase of a level-2
 * run, read here without Docker. What matters is what each container is handed
 * and what it is refused: the checkout only read-only, no network while census
 * measures, no capability, no root, and nothing of the host's environment.
 */
const RUN: AuditRun = {
  id: 'census-audit-42',
  image: 'census-audit:local',
  checkout: '/Users/someone/src/landing',
  out: '/Users/someone/audits/landing',
  discovery: '/Users/someone/audits/landing/discovery.json',
  packageManager: 'pnpm',
};

const valueAfter = (args: string[], flag: string) =>
  args.flatMap((arg, at) => (arg === flag ? [args[at + 1]!] : []));

/** Every container a run starts. */
const containers = () => [
  preparePlan(RUN),
  installPlan(RUN)!,
  measurePlan(RUN, null),
  proxyPlans(RUN)[0]!,
];

describe('the phases of a level-2 run', () => {
  it('mounts the checkout read-only, in the prepare phase alone, and copies it into the run’s volume', () => {
    // Act
    const prepare = preparePlan(RUN);

    // Assert
    expect(valueAfter(prepare, '--mount')).toEqual([
      'type=bind,source=/Users/someone/src/landing,target=/audit/checkout,readonly',
      'type=volume,source=census-audit-42,target=/audit/work',
    ]);
    expect(prepare.slice(-4)).toEqual(['cp', '-a', '/audit/checkout/.', '/audit/work/']);
    for (const later of [installPlan(RUN)!, measurePlan(RUN, null)])
      expect(later.join(' ')).not.toContain(RUN.checkout);
  });

  it('measures with no network, and prepares with none', () => {
    // Act
    const networks = [preparePlan(RUN), measurePlan(RUN, null)].map((args) =>
      valueAfter(args, '--network'),
    );

    // Assert
    expect(networks).toEqual([['none'], ['none']]);
  });

  it('installs on an internal network, every request sent to the proxy', () => {
    // Act
    const install = installPlan(RUN)!;

    // Assert
    expect(networkPlan(RUN)).toEqual([
      'network',
      'create',
      '--internal',
      'census-audit-42-net',
    ]);
    expect(valueAfter(install, '--network')).toEqual(['census-audit-42-net']);
    expect(valueAfter(install, '--env')).toEqual(
      expect.arrayContaining([
        'HTTPS_PROXY=http://census-audit-42-proxy:3128',
        'HTTP_PROXY=http://census-audit-42-proxy:3128',
        'npm_config_registry=https://registry.npmjs.org/',
      ]),
    );
    expect(install.slice(-2)).toEqual(['install', '--frozen-lockfile']);
  });

  it('starts the proxy on the bridge, then joins it to the internal network', () => {
    // Act
    const [start, connect] = proxyPlans(RUN);

    // Assert
    expect(valueAfter(start!, '--network')).toEqual(['bridge']);
    expect(start).toContain('--detach');
    expect(start!.slice(-2)).toEqual([
      'node',
      '/opt/census/apps/census/scripts/registry-proxy.mjs',
    ]);
    expect(connect).toEqual([
      'network',
      'connect',
      'census-audit-42-net',
      'census-audit-42-proxy',
    ]);
  });

  it.each(containers().map((args) => [args[3], args]))(
    'runs %s as a user that is not root, every capability dropped, no new privileges, within limits',
    (_name, args) => {
      // Assert
      expect(valueAfter(args, '--user')).toEqual(['1000:1000']);
      expect(valueAfter(args, '--cap-drop')).toEqual(['ALL']);
      expect(valueAfter(args, '--security-opt')).toEqual(['no-new-privileges']);
      expect(valueAfter(args, '--memory')).toEqual(['4g']);
      expect(valueAfter(args, '--cpus')).toEqual(['2']);
      expect(valueAfter(args, '--pids-limit')).toEqual(['1024']);
      expect(args).not.toContain('--privileged');
    },
  );

  it.each([
    ['prepare', preparePlan(RUN), '600'],
    ['install', installPlan(RUN)!, '1200'],
    ['measure', measurePlan(RUN, null), '5400'],
  ])('ends the %s phase at its timeout', (_name, args, seconds) => {
    // Act
    const command = args.slice(args.indexOf('census-audit:local') + 1);

    // Assert
    expect(command.slice(0, 3)).toEqual(['timeout', '--kill-after=30', seconds]);
  });

  it.each(containers().map((args) => [args[3], args]))(
    'passes %s no variable of the host’s environment: every one states its value',
    (_name, args) => {
      // Act
      const env = [...valueAfter(args, '--env'), ...valueAfter(args, '-e')];

      // Assert
      expect(args).not.toContain('-e');
      expect(args).not.toContain('--env-file');
      expect(env.every((pair) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(pair))).toBe(true);
      expect(env).toContain('HOME=/tmp');
    },
  );

  it.each(containers().map((args) => [args[3], args]))(
    'mounts %s no home directory, Docker socket, .env or token',
    (_name, args) => {
      // Act
      const handed = [...valueAfter(args, '--mount'), ...valueAfter(args, '-v')].join(
        '\n',
      );
      const joined = args.join(' ');

      // Assert
      expect(args).not.toContain('-v');
      expect(handed).not.toMatch(/source=\/Users\/someone(,|$)/m);
      expect(handed).not.toMatch(/source=(~|\/root|\/home\/[^/,]+)(,|$)/m);
      expect(joined).not.toMatch(/docker\.sock|\.env\b|\.ssh|\.aws|\.npmrc|\.docker\//);
      expect(joined).not.toMatch(/TOKEN|SECRET|PASSWORD|GH_|GITHUB_|ANTHROPIC/i);
      for (const value of Object.values(process.env))
        if (value && value.length > 8 && !RUN.checkout.includes(value))
          expect(joined).not.toContain(value);
    },
  );

  it('measures the copy with census from the image, at level 2, told it is inside the container', () => {
    // Act
    const measure = measurePlan(RUN, null);

    // Assert
    expect(valueAfter(measure, '--env')).toContain('CENSUS_AUDIT_CONTAINER=1');
    expect(valueAfter(measure, '--mount')).toEqual([
      'type=volume,source=census-audit-42,target=/audit/work',
      'type=bind,source=/Users/someone/audits/landing,target=/audit/out',
      'type=bind,source=/Users/someone/audits/landing/discovery.json,target=/audit/discovery.json,readonly',
    ]);
    expect(measure.slice(measure.indexOf('node'))).toEqual([
      'node',
      '/opt/census/apps/census/scripts/measure.mjs',
      '--root',
      '/audit/work',
      '--out',
      '/audit/out',
      '--config',
      '/audit/discovery.json',
      '--level',
      '2',
      '--allow-dirty',
    ]);
  });

  it('tells the measure phase why the install failed', () => {
    // Act
    const measure = measurePlan(RUN, 'Its install (npm ci) exited 1');

    // Assert
    expect(measure.slice(-2)).toEqual([
      '--install-failed',
      'Its install (npm ci) exited 1',
    ]);
  });

  it('removes the proxy, the network and the volume, whatever is left of them', () => {
    // Act
    const plans = cleanupPlans(RUN);

    // Assert
    expect(plans).toEqual([
      ['rm', '--force', 'census-audit-42-proxy'],
      ['network', 'rm', 'census-audit-42-net'],
      ['volume', 'rm', '--force', 'census-audit-42'],
    ]);
  });
});

describe('installPlan', () => {
  it.each([
    ['pnpm', ['pnpm', 'install', '--frozen-lockfile']],
    ['yarn', ['yarn', 'install', '--frozen-lockfile']],
    ['npm', ['npm', 'ci']],
    [null, ['npm', 'install']],
  ] as const)('installs a %s repository from its lockfile', (manager, command) => {
    // Act
    const install = installPlan({ ...RUN, packageManager: manager })!;

    // Assert
    expect(install.slice(-command.length)).toEqual(command);
  });

  it('has no install for bun, which the image lacks', () => {
    // Act
    const install = installPlan({ ...RUN, packageManager: 'bun' });

    // Assert
    expect(install).toBeNull();
  });
});

describe('buildPlan', () => {
  it('builds the image on Sandcastle’s, with the pinned fallow, from this repository’s root', () => {
    // Act
    const build = buildPlan('sandcastle:acceptance-gate', '3.36.0', '/repo');

    // Assert
    expect(build).toEqual([
      'build',
      '--file',
      '/repo/apps/census/Dockerfile',
      '--build-arg',
      'BASE=sandcastle:acceptance-gate',
      '--build-arg',
      'FALLOW_VERSION=3.36.0',
      '--tag',
      'census-audit:local',
      '/repo',
    ]);
  });

  it.each([
    ['acceptance-gate', 'sandcastle:acceptance-gate'],
    ['My Repo', 'sandcastle:my-repo'],
    ['', 'sandcastle:local'],
  ])('names Sandcastle’s image for the directory %j as %s', (directory, image) => {
    // Act
    const name = sandcastleImage(directory);

    // Assert
    expect(name).toBe(image);
  });
});

describe("the audit image's context", () => {
  it('lets in what is listed alone, so a file git ignores never reaches audited code', () => {
    // Arrange
    const file = resolve(__dirname, '..', 'Dockerfile.dockerignore');

    // Act
    const rules = readFileSync(file, 'utf8')
      .split('\n')
      .filter((line) => line !== '' && !line.startsWith('#'));

    // Assert
    expect(rules[0]).toBe('*');
    expect(rules.filter((rule) => rule.startsWith('!'))).toEqual([
      '!package.json',
      '!pnpm-lock.yaml',
      '!pnpm-workspace.yaml',
      '!.npmrc',
      '!patches',
      '!apps/*/package.json',
      '!apps/census',
      '!packages',
      '!.npmrc',
    ]);
    expect(rules.lastIndexOf('**/.*')).toBeGreaterThan(rules.indexOf('!packages'));
  });
});

describe('phaseOutcome and installFailure', () => {
  it.each([
    [0, 'passed'],
    [124, 'timed out'],
    [137, 'timed out'],
    [1, 'failed'],
    [null, 'failed'],
  ] as const)('reads exit %s as %s', (status, outcome) => {
    // Act
    const read = phaseOutcome(status);

    // Assert
    expect(read).toBe(outcome);
  });

  it.each([
    ['pnpm', 0, null],
    ['npm', 1, 'Its install (npm ci) exited 1'],
    ['pnpm', null, 'Its install (pnpm install --frozen-lockfile) exited on a signal'],
    ['yarn', 124, 'Its install ran past 20 minutes'],
    ['bun', 0, 'Its package manager, bun, is not in the audit image'],
  ] as const)(
    'says why a %s install exiting %s leaves the suites unrun',
    (manager, status, why) => {
      // Act
      const reason = installFailure(manager, status);

      // Assert
      expect(reason).toBe(why);
    },
  );
});

describe('insideAuditContainer', () => {
  const marker = (path: string) => path === '/etc/census-audit-image';

  it('is inside when told so in the image that holds the marker', () => {
    // Act
    const inside = insideAuditContainer({ CENSUS_AUDIT_CONTAINER: '1' }, marker);

    // Assert
    expect(inside).toBe(true);
  });

  it('is not, on a host where the variable is set but the marker is not', () => {
    // Act
    const inside = insideAuditContainer({ CENSUS_AUDIT_CONTAINER: '1' }, () => false);

    // Assert
    expect(inside).toBe(false);
  });

  it('is not, in the image when nobody said so', () => {
    // Act
    const inside = insideAuditContainer({}, marker);

    // Assert
    expect(inside).toBe(false);
  });
});

describe('allowsConnect', () => {
  it.each([
    'registry.npmjs.org:443',
    'REGISTRY.npmjs.org:443',
    'registry.yarnpkg.com:443',
  ])('opens a tunnel to %s', (authority) => {
    // Act
    const allowed = allowsConnect(authority);

    // Assert
    expect(allowed).toBe(true);
  });

  it.each([
    'example.com:443',
    'registry.npmjs.org:80',
    'registry.npmjs.org.evil.test:443',
    'evil.test/registry.npmjs.org:443',
    '104.16.0.35:443',
    'registry.npmjs.org',
    undefined,
  ])('refuses %s', (authority) => {
    // Act
    const allowed = allowsConnect(authority);

    // Assert
    expect(allowed).toBe(false);
  });
});

describe('unrunnableSuite', () => {
  const tests = [
    { workspace: 'web', runner: 'vitest' },
    { workspace: 'api', runner: 'jest' },
    { workspace: 'backend', runner: 'pytest' },
    { workspace: 'docs', runner: 'none' },
  ];

  it.each([
    ['web', undefined],
    ['api', 'Its runner is jest: level 2 runs vitest suites alone'],
    ['backend', 'Its runner is pytest: level 2 runs vitest suites alone'],
    ['docs', 'No test runner'],
    ['unlisted', 'No test runner'],
  ])('says of %s: %s', (workspace, reason) => {
    // Act
    const said = unrunnableSuite(tests, workspace);

    // Assert
    expect(said).toBe(reason);
  });
});

describe('vitestBin', () => {
  it('takes the nearest vitest from the suite’s directory up to the checkout’s root', () => {
    // Arrange
    const installed = new Set([
      '/audit/work/node_modules/.bin/vitest',
      '/audit/work/packages/a/node_modules/.bin/vitest',
    ]);

    // Act
    const found = [
      vitestBin('/audit/work/packages/a', '/audit/work', (p) => installed.has(p)),
      vitestBin('/audit/work/packages/b', '/audit/work', (p) => installed.has(p)),
      vitestBin('/audit/work', '/audit/work', (p) => installed.has(p)),
    ];

    // Assert
    expect(found).toEqual([
      '/audit/work/packages/a/node_modules/.bin/vitest',
      '/audit/work/node_modules/.bin/vitest',
      '/audit/work/node_modules/.bin/vitest',
    ]);
  });

  it('looks no higher than the root', () => {
    // Act
    const found = vitestBin('/audit/work/a', '/audit/work', (p) =>
      p.startsWith('/audit/node_modules'),
    );

    // Assert
    expect(found).toBeUndefined();
  });
});

describe('suiteFailure', () => {
  it.each([
    [{ timedOut: true, status: null, reported: false }, 'Its suite ran past 20 minutes'],
    [
      { timedOut: false, status: 1, reported: false },
      'Its suite wrote no report (exit 1)',
    ],
    [
      { timedOut: false, status: null, reported: false },
      'Its suite wrote no report (exit on a signal)',
    ],
    [{ timedOut: false, status: 1, reported: true }, undefined],
    [{ timedOut: false, status: 0, reported: true }, undefined],
  ])('reads %j as %s', (run, reason) => {
    // Act
    const said = suiteFailure(run);

    // Assert
    expect(said).toBe(reason);
  });
});
