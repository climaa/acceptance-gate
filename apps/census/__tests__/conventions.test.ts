import { describe, expect, it } from 'vitest';

import {
  conventionLoads,
  scriptCommands,
  withoutConventionLoads,
} from '@/lib/collect/conventions.ts';
import type { FallowReports } from '@/lib/collect/health.ts';
import {
  pythonHealthReports,
  withoutLoadedModules,
  type PythonReports,
} from '@/lib/collect/python-health.ts';
import { deriveGaps, type HealthReports } from '@/lib/gaps.ts';
import type { Workspace } from '@/lib/measurement.ts';

/**
 * A repository shaped as `fastapi/full-stack-fastapi-template` at `1924503`, where
 * a level-1 audit filed these entry points as dead: a react-email workspace, an
 * Alembic backend and a frontend whose `generate-client` script runs `openapi-ts`.
 * Each workspace also holds one file nothing loads.
 */
const EMAIL_MANIFEST = {
  name: 'react-email-workspace',
  scripts: {
    build: 'email build',
    dev: 'email dev --port 3001',
    export: 'email export',
  },
  dependencies: {
    '@react-email/components': '^0.0.30',
    react: '^19.0.0',
    'react-email': '^4.0.0',
    '@react-email/ui': '^4.0.0',
    'left-pad': '^1.3.0',
  },
};

const FRONTEND_MANIFEST = {
  name: 'frontend',
  scripts: {
    'generate-client': 'openapi-ts',
    build: 'tsc -p tsconfig.build.json && vite build',
  },
  devDependencies: {
    '@hey-api/openapi-ts': '^0.57.0',
    typescript: '^5.2.2',
    vite: '^6.0.0',
    prettier: '^3.0.0',
  },
};

const FILES: Readonly<Record<string, string>> = {
  'packages/react-email/package.json': JSON.stringify(EMAIL_MANIFEST),
  'packages/react-email/emails/reset-password.tsx': [
    "import { Html, Text } from '@react-email/components';",
    "import { Layout } from '../ui/layout';",
    'export default () => <Layout><Html><Text>Reset</Text></Html></Layout>;',
  ].join('\n'),
  'packages/react-email/emails/new-account.tsx': [
    "import { Button } from '../ui/button.tsx';",
    'export default () => <Button>Log in</Button>;',
  ].join('\n'),
  'packages/react-email/ui/layout.tsx': [
    "import { Body } from '@react-email/components';",
    "import { footer } from './footer.js';",
    'export const Layout = ({ children }) => <Body>{children}{footer}</Body>;',
  ].join('\n'),
  'packages/react-email/ui/footer.ts': "export const footer = 'Sent by the template';",
  'packages/react-email/ui/button.tsx': 'export const Button = () => <a />;',
  'packages/react-email/stale/unused.tsx': 'export const Unused = () => <p />;',
  'backend/alembic.ini': [
    '[alembic]',
    'script_location = %(here)s/app/alembic',
    'prepend_sys_path = .',
  ].join('\n'),
  'backend/app/alembic/env.py': 'from alembic import context\n',
  'backend/app/alembic/versions/e2412789c190_initialize_models.py':
    'revision = "e2412789c190"\n\ndef upgrade():\n    pass\n',
  'backend/app/old/unused.py': 'def nobody():\n    return 1\n',
  'frontend/package.json': JSON.stringify(FRONTEND_MANIFEST),
  'frontend/openapi-ts.config.ts':
    "import { defineConfig } from '@hey-api/openapi-ts';\nexport default defineConfig({});",
  'frontend/prettier.config.ts': 'export default {};',
  'frontend/src/unused.ts': 'export const nobody = 1;',
};

const TRACKED = Object.keys(FILES);
const read = (path: string) => FILES[path];

const EMAIL_FILES = [
  'packages/react-email/emails/new-account.tsx',
  'packages/react-email/emails/reset-password.tsx',
  'packages/react-email/ui/button.tsx',
  'packages/react-email/ui/footer.ts',
  'packages/react-email/ui/layout.tsx',
];
const MIGRATIONS = [
  'backend/app/alembic/env.py',
  'backend/app/alembic/versions/e2412789c190_initialize_models.py',
];

/** fallow's dead-code lists as a level-1 run over the fixture reports them. */
function fallowReports(): FallowReports {
  const email = 'packages/react-email/package.json';
  const frontend = 'frontend/package.json';
  const unusedFiles = [
    ...EMAIL_FILES,
    'packages/react-email/stale/unused.tsx',
    'frontend/openapi-ts.config.ts',
    'frontend/src/unused.ts',
  ];
  return {
    complexity: { findings: [] },
    dupesMild: { clone_groups: [] },
    dead: {
      summary: { unused_files: unusedFiles.length },
      unused_files: unusedFiles.map((path) => ({ path })),
      unused_exports: [],
      unused_dependencies: [
        'react',
        'react-email',
        '@react-email/ui',
        '@react-email/components',
        'left-pad',
      ].map((package_name) => ({ package_name, path: email })),
      unused_dev_dependencies: ['@hey-api/openapi-ts', 'prettier'].map(
        (package_name) => ({ package_name, path: frontend }),
      ),
      unused_optional_dependencies: [],
      circular_dependencies: [],
    },
  } as unknown as FallowReports;
}

/** vulture's unused names over the backend's three modules. */
function pythonReports(): PythonReports {
  const version = MIGRATIONS[1]!;
  return {
    maintainability: new Map(
      [...MIGRATIONS, 'backend/app/old/unused.py'].map((p) => [p, 80]),
    ),
    definitions: new Map([
      ['backend/app/alembic/env.py', []],
      [version, ['upgrade']],
      ['backend/app/old/unused.py', ['nobody']],
    ]),
    functions: [],
    unused: [
      { path: version, line: 4, kind: 'function', name: 'upgrade', confidence: 60 },
      { path: version, line: 1, kind: 'variable', name: 'revision', confidence: 60 },
      {
        path: 'backend/app/old/unused.py',
        line: 1,
        kind: 'function',
        name: 'nobody',
        confidence: 60,
      },
    ],
    assigned: new Map([[version, ['revision']]]),
  };
}

const workspace = (name: string, path: string): Workspace => ({
  name,
  path,
  category: 'packages',
  dimensions: {
    code: { dimension: 'code', state: 'unmeasured', reason: 'Level 1 runs no tests' },
    visual: { dimension: 'visual', state: 'not-applicable', reason: 'No components' },
    acceptance: {
      dimension: 'acceptance',
      state: 'not-applicable',
      reason: 'Not a deployed app',
    },
    health: { dimension: 'health', state: 'unmeasured', reason: 'not read here' },
  },
});

const WORKSPACES = [
  workspace('react-email-workspace', 'packages/react-email'),
  workspace('frontend', 'frontend'),
  workspace('backend/', 'backend'),
];

/** The Health gap ids a level-1 audit files from `reports`. */
const gapIds = (reports: HealthReports) =>
  deriveGaps(WORKSPACES, {}, undefined, { level: 1, reports, suite: false })
    .filter((gap) => gap.dimension === 'health')
    .map((gap) => gap.id);

describe('scriptCommands', () => {
  it('reads the binary of each command, past env assignments and package runners', () => {
    // Arrange
    const script = 'NODE_ENV=production npx email build && pnpm exec tsc -p . | tee log';

    // Act
    const commands = scriptCommands(script);

    // Assert
    expect(commands.map((c) => c.binary)).toEqual(['email', 'tsc', 'tee']);
  });
});

describe('a react-email workspace', () => {
  it('loads every template under emails/ and what the templates import', () => {
    // Act
    const loads = conventionLoads(TRACKED, read);

    // Assert
    expect(EMAIL_FILES.every((file) => loads.files.has(file))).toBe(true);
  });

  it('files no gap for its templates, their ui or the dependencies the CLI and they use', () => {
    // Act
    const reports = withoutConventionLoads(
      fallowReports(),
      conventionLoads(TRACKED, read),
    );

    // Assert
    expect(gapIds(reports).filter((id) => id.includes(':packages/react-email:'))).toEqual(
      [
        'dead-file:packages/react-email:stale/unused.tsx',
        'unused-dependency:packages/react-email:package.json:left-pad',
      ],
    );
  });

  it('reads the templates from the directory a script names with --dir', () => {
    // Arrange
    const manifest = { ...EMAIL_MANIFEST, scripts: { dev: 'email dev --dir stale' } };
    const files: Record<string, string> = {
      ...FILES,
      'packages/react-email/package.json': JSON.stringify(manifest),
    };

    // Act
    const loads = conventionLoads(Object.keys(files), (path) => files[path]);

    // Assert
    expect(loads.files.has('packages/react-email/stale/unused.tsx')).toBe(true);
    expect(loads.files.has('packages/react-email/emails/new-account.tsx')).toBe(false);
  });

  it('loads nothing when the workspace does not declare react-email', () => {
    // Arrange
    const { 'react-email': _, ...dependencies } = EMAIL_MANIFEST.dependencies;
    const manifest = { ...EMAIL_MANIFEST, dependencies };
    const files: Record<string, string> = {
      ...FILES,
      'packages/react-email/package.json': JSON.stringify(manifest),
    };

    // Act
    const loads = conventionLoads(Object.keys(files), (path) => files[path]);

    // Assert
    expect(loads.files.has('packages/react-email/emails/new-account.tsx')).toBe(false);
  });
});

describe('a config file a CLI reads by name', () => {
  it('files no gap for openapi-ts.config.ts nor the dependency its script calls', () => {
    // Act
    const reports = withoutConventionLoads(
      fallowReports(),
      conventionLoads(TRACKED, read),
    );

    // Assert
    expect(gapIds(reports).filter((id) => id.includes(':frontend:'))).toEqual([
      'dead-file:frontend:src/unused.ts',
      'unused-dependency:frontend:package.json:prettier',
    ]);
  });

  it('keeps a config file whose CLI no script calls', () => {
    // Act
    const loads = conventionLoads(TRACKED, read);

    // Assert
    expect(loads.files.has('frontend/prettier.config.ts')).toBe(false);
  });
});

describe('an alembic.ini', () => {
  it("loads its script_location's env.py and versions", () => {
    // Act
    const loads = conventionLoads(TRACKED, read);

    // Assert
    expect(MIGRATIONS.every((file) => loads.files.has(file))).toBe(true);
    expect(loads.files.has('backend/app/old/unused.py')).toBe(false);
  });

  it('files no gap for a revision, and still one for a module nothing loads', () => {
    // Arrange
    const loads = conventionLoads(TRACKED, read);

    // Act
    const reports = pythonHealthReports(
      withoutLoadedModules(pythonReports(), loads.files),
    );

    // Assert
    expect(gapIds(reports)).toEqual(['dead-file:backend:app/old/unused.py']);
  });

  it('reads a script_location relative to the ini, and none inside a package', () => {
    // Arrange
    const relative: Record<string, string> = {
      ...FILES,
      'backend/alembic.ini': 'script_location = app/alembic',
    };
    const packaged: Record<string, string> = {
      ...FILES,
      'backend/alembic.ini': 'script_location = app:alembic',
    };

    // Act
    const fromRelative = conventionLoads(TRACKED, (path) => relative[path]);
    const fromPackage = conventionLoads(TRACKED, (path) => packaged[path]);

    // Assert
    expect(fromRelative.files.has(MIGRATIONS[1]!)).toBe(true);
    expect(fromPackage.files.has(MIGRATIONS[1]!)).toBe(false);
  });
});

describe('withoutConventionLoads', () => {
  it('hands the reports back as they are when nothing is loaded by convention', () => {
    // Arrange
    const reports = fallowReports();

    // Act
    const kept = withoutConventionLoads(reports, {
      files: new Set(),
      dependencies: new Set(),
    });

    // Assert
    expect(kept).toBe(reports);
  });

  it('counts the dead files it keeps', () => {
    // Act
    const reports = withoutConventionLoads(
      fallowReports(),
      conventionLoads(TRACKED, read),
    );

    // Assert
    expect(reports.dead.summary.unused_files).toBe(2);
  });
});
