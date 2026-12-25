import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';

import { colorRoles, fontSizeSteps } from '../tokens';
import { repoOf, storiedApps, type StorybookUnderTest } from './app';

/**
 * The app's cross-file invariants. Nothing here re-states a setting the config already
 * makes; every case pins two files that must agree and would otherwise drift silently:
 * a dependency range against the app it was copied from, the build's output directory
 * against the three files that name it.
 */
export function checkWorkspace(storybook: StorybookUnderTest) {
  const repo = repoOf(storybook);
  const read = (...segments: string[]) =>
    fs.readFileSync(path.join(repo, ...segments), 'utf8');
  const manifest = JSON.parse(read('apps', 'storybook', 'package.json'));
  const declared = { ...manifest.dependencies, ...manifest.devDependencies };

  describe('the framework’s React and Next', () => {
    const [first] = storiedApps(repo);
    const shipped = JSON.parse(
      read('apps', first?.app ?? '', 'package.json'),
    ).dependencies;

    // The framework needs both present. A second range here would let Storybook
    // render a different Next than the one the apps ship.
    it.each(['next', 'react', 'react-dom'])(
      '%s is the range the first app pins',
      (name) => {
        // Arrange & Act & Assert
        expect(declared[name]).toBe(shipped[name]);
      },
    );
  });

  describe('the addons', () => {
    // `storybook/no-uninstalled-addons` reads `main.ts`, which names none any more.
    it.each(storybook.config.addons ?? [])('%s is a dependency of the app', (addon) => {
      // Arrange
      const name = typeof addon === 'string' ? addon : addon.name;

      // Act & Assert
      expect(declared).toHaveProperty([name]);
    });
  });

  describe('vite', () => {
    // The framework needs vite named outright, but vitest resolves the same instance for every other suite. Letting a
    // second major in makes an app's `esbuild: { jsx: 'automatic' }` a no-op
    // (vite 8 transforms with oxc), and its whole suite fails to parse JSX.
    it('resolves to a single version across the monorepo', () => {
      // Arrange
      const lockfile = read('pnpm-lock.yaml');

      // Act
      const versions = [...lockfile.matchAll(/^ {2}vite@([\d.]+):$/gm)];

      // Assert
      expect(versions).toHaveLength(1);
    });
  });

  describe('the design system stylesheet', () => {
    it('is imported once, so every story renders against the real tokens', () => {
      // Arrange
      const preview = read('apps', 'storybook', '.storybook', 'preview.tsx');

      // Act
      const imports =
        preview.match(/^import '@[\w-]+\/ui-extend\/styles\.css';$/gm) ?? [];

      // Assert
      expect(imports).toHaveLength(1);
    });

    it('is a subpath ui-extend actually exports', () => {
      // Arrange & Act
      const { exports } = JSON.parse(read('packages', 'ui-extend', 'package.json'));

      // Assert
      expect(Object.keys(exports)).toContain('./styles.css');
    });
  });

  describe('the build artifact', () => {
    // Everything below is checked against the path the build script itself names,
    // so renaming the directory reds every file that has not followed it.
    const outputDir = manifest.scripts.build.match(/--output-dir (\S+)/)?.[1];

    it('has a directory the build script names outright', () => {
      // Arrange & Act & Assert
      expect(outputDir).toBeDefined();
    });

    it('is cached by turbo', () => {
      // Arrange & Act & Assert
      expect(JSON.parse(read('turbo.json')).tasks.build.outputs).toContain(
        `${outputDir}/**`,
      );
    });

    // Prettier's glob reaches the emitted .json and .css; git would carry the whole
    // tree. Neither tool reads the other's ignore file, so both have to name it.
    it.each(['.gitignore', '.prettierignore'])('is ignored by %s', (file) => {
      // Arrange & Act
      const lines = read(file).split('\n');

      // Assert
      expect(lines.map((line) => line.trim())).toContain(`${outputDir}/`);
    });
  });

  describe('the token parser, against the real tokens.css', () => {
    const REAL = read(storybook.tokens ?? 'packages/ui-extend/src/tokens.css');

    it('parses every --color-* role declared in :root', () => {
      // Arrange
      // Independent of extractDeclarations' brace-matching: the dark *rule* (not
      // one of the comments mentioning it above :root) starts the dark block, so
      // slicing there isolates :root without re-deriving the parser's own logic.
      const [rootText = ''] = REAL.split("[data-theme='dark'] {");
      const declaredCount = [...rootText.matchAll(/^\s*(--color-[\w-]+):/gm)].length;

      // Act & Assert
      expect(colorRoles(REAL)).toHaveLength(declaredCount);
    });

    it('takes a remapped role’s dark literal from the dark block, not from :root', () => {
      // Arrange
      // Same hand-cut slice as above, for the same reason, ended at the dark block's
      // own closing brace: a repository with more looks than two keeps each in a block
      // after it. A block may restate a role its :root already has, so only one whose
      // dark declaration differs must read back differently — one that reads back as
      // its light value then means the dark block was never opened.
      const [rootText = '', afterDark = ''] = REAL.split("[data-theme='dark'] {");
      const [darkText = ''] = afterDark.split(/^\}/m);
      const declared = (text: string) =>
        new Map(
          [...text.matchAll(/^\s*(--color-[\w-]+):\s*([^;]+);/gm)].map(
            ([, name = '', value = '']) => [name, value.trim()],
          ),
        );
      const light = declared(rootText);
      const remapped = new Set(
        [...declared(darkText)]
          .filter(([name, value]) => light.get(name) !== value)
          .map(([name]) => name),
      );

      // Act
      const roles = colorRoles(REAL).filter((role) => remapped.has(role.name));

      // Assert
      expect(roles).not.toHaveLength(0);
      for (const role of roles) {
        expect(role.dark, role.name).not.toBe(role.light);
      }
    });

    it('reads a non-empty type scale', () => {
      // Arrange & Act & Assert
      expect(fontSizeSteps(REAL).length).toBeGreaterThan(0);
    });
  });
}
