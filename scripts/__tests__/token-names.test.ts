import { describe, expect, it } from 'vitest';

// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import * as names from '../token-names.mjs';

const { closest, readsWithoutFallback, stripComments, tokenNameProblems } = names;

const TOKENS = ':root {\n  --color-accent: #c00;\n  --space-2: 0.5rem;\n}\n';

const sheet = (file: string, css: string) => ({ file, css });
const app = (sheets: { file: string; css: string }[], code: string[] = []) => ({
  sheets,
  code,
});

describe('tokenNameProblems', () => {
  it('names the file, the line and the closest declared name of a wrong name', () => {
    // Arrange
    const tree = {
      shared: [TOKENS],
      apps: [
        app([
          sheet('apps/blog/app/globals.css', '.a {\n  color: var(--color-acent);\n}\n'),
        ]),
      ],
    };

    // Act
    const problems = tokenNameProblems(tree);

    // Assert
    expect(problems).toEqual([
      'apps/blog/app/globals.css:2 — reads `--color-acent`, which nothing declares — did you mean `--color-accent`?',
    ]);
  });

  it('leaves a name with a fallback alone', () => {
    // Arrange
    const tree = {
      shared: [TOKENS],
      apps: [
        app([sheet('apps/blog/a.css', '.a { color: var(--color-accent-text, red); }')]),
      ],
    };

    // Act
    const problems = tokenNameProblems(tree);

    // Assert
    expect(problems).toEqual([]);
  });

  it('checks the name a fallback reads', () => {
    // Arrange
    const tree = {
      shared: [TOKENS],
      apps: [
        app([sheet('apps/blog/a.css', '.a { color: var(--x, var(--color-acent)); }')]),
      ],
    };

    // Act
    const problems = tokenNameProblems(tree);

    // Assert
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('`--color-acent`');
  });

  it('ignores a name read inside a comment', () => {
    // Arrange
    const tree = {
      shared: [TOKENS],
      apps: [
        app([
          sheet(
            'apps/blog/a.css',
            '/* was var(--color-old) */\n.a { color: var(--color-accent); }',
          ),
        ]),
      ],
    };

    // Act
    const problems = tokenNameProblems(tree);

    // Assert
    expect(problems).toEqual([]);
  });

  it('does not count a declaration inside a comment', () => {
    // Arrange
    const tree = {
      shared: [TOKENS],
      apps: [
        app([
          sheet(
            'apps/blog/a.css',
            '/* .b { --local: 1px; } */\n.a { margin: var(--local); }',
          ),
        ]),
      ],
    };

    // Act
    const problems = tokenNameProblems(tree);

    // Assert
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^apps\/blog\/a\.css:2 — reads `--local`/);
  });

  it('accepts a name another sheet of the same app declares', () => {
    // Arrange
    const tree = {
      shared: [TOKENS],
      apps: [
        app([
          sheet('apps/census/app/styles/shell.css', '.shell { --rail: 4rem; }'),
          sheet('apps/census/app/styles/cards.css', '.card { inset: var(--rail); }'),
        ]),
      ],
    };

    // Act
    const problems = tokenNameProblems(tree);

    // Assert
    expect(problems).toEqual([]);
  });

  it('refuses a name only another app declares', () => {
    // Arrange
    const tree = {
      shared: [TOKENS],
      apps: [
        app([sheet('apps/census/a.css', '.shell { --rail: 4rem; }')]),
        app([sheet('apps/manual/a.css', '.card { inset: var(--rail); }')]),
      ],
    };

    // Act
    const problems = tokenNameProblems(tree);

    // Assert
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^apps\/manual\/a\.css:1 — reads `--rail`/);
  });

  it('accepts a name the same app sets from code, as a style key or through setProperty', () => {
    // Arrange
    const code = [
      "const style = { '--sync-size': `${size}px` };",
      "el.style.setProperty('--sync-zoom', '2');",
    ];
    const tree = {
      shared: [TOKENS],
      apps: [
        app(
          [
            sheet(
              'apps/blog/a.css',
              '.a { inline-size: var(--sync-size); scale: var(--sync-zoom); }',
            ),
          ],
          code,
        ),
      ],
    };

    // Act
    const problems = tokenNameProblems(tree);

    // Assert
    expect(problems).toEqual([]);
  });

  it('refuses a name only another app sets from code', () => {
    // Arrange
    const tree = {
      shared: [TOKENS],
      apps: [
        app([], ["const style = { '--sync-size': '1px' };"]),
        app([sheet('apps/manual/a.css', '.a { inline-size: var(--sync-size); }')]),
      ],
    };

    // Act
    const problems = tokenNameProblems(tree);

    // Assert
    expect(problems).toHaveLength(1);
  });
  it('accepts a name a package component sets from code', () => {
    // Arrange
    const tree = {
      shared: [TOKENS],
      sharedCode: ["const style = { '--hotspot-x': percent(dot.x) };"],
      apps: [app([sheet('apps/census/a.css', '.label { inset: var(--hotspot-x); }')])],
    };

    // Act
    const problems = tokenNameProblems(tree);

    // Assert
    expect(problems).toEqual([]);
  });

  it('refuses a name only another app sets from code, whatever the packages set', () => {
    // Arrange
    const tree = {
      shared: [TOKENS],
      sharedCode: ["const style = { '--hotspot-x': percent(dot.x) };"],
      apps: [
        app([], ["el.style.setProperty('--sync-zoom', '2');"]),
        app([sheet('apps/manual/a.css', '.a { scale: var(--sync-zoom); }')]),
      ],
    };

    // Act
    const problems = tokenNameProblems(tree);

    // Assert
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^apps\/manual\/a\.css:1 — reads `--sync-zoom`/);
  });
});

describe('readsWithoutFallback', () => {
  it('reads a name split across lines with its line', () => {
    // Arrange
    const css = '.a {\n  margin: calc(\n    var(  --space-2  ) * 2\n  );\n}';

    // Act
    const reads = readsWithoutFallback(css);

    // Assert
    expect(reads).toEqual([{ name: '--space-2', line: 3 }]);
  });
});

describe('stripComments', () => {
  it('keeps the line count', () => {
    // Arrange
    const css = '/* one\n two\n three */\n.a {}';

    // Act
    const stripped = stripComments(css);

    // Assert
    expect(stripped.split('\n')).toHaveLength(4);
    expect(stripped).not.toContain('two');
  });
});

describe('closest', () => {
  it('answers null when nothing is declared', () => {
    // Arrange
    const declared = new Set<string>();

    // Act
    const near = closest('--color-acent', declared);

    // Assert
    expect(near).toBeNull();
  });
});
