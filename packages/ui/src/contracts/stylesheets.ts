/**
 * The stylesheet layout contract.
 *
 * Every rule lives beside the component that draws it; styles.css is the
 * manifest naming them, and the order it names them in *is* their cascade
 * order. Both facts are load-bearing and neither is visible to a type or a
 * render test:
 *
 * - A component appending its rules to one shared file is what made styles.css
 *   the wave's worst merge-conflict site, and a conflict resolved mid-rule
 *   nests one component's declarations inside another's — valid CSS that no
 *   suite can see.
 * - Two rules in the system beat the rule they override on source order alone,
 *   at equal specificity. Reordering the manifest changes what they paint and
 *   changes nothing a test would otherwise read.
 *
 * Structural, never appearance: no colour, size or ratio is asserted here, only
 * which file declares which selector and in what order.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';

import postcss, { type Root } from 'postcss';
import { describe, expect, it } from 'vitest';

const MANIFEST = 'styles.css';

type StylesheetContract = {
  /** The package's `src/`, holding the manifest and its sheets. */
  src: string;
  /** The pairs that win on source order rather than on specificity: both sides of
   *  each are a single class. Their own rules say so in a comment; this is the same
   *  claim, mechanised. */
  sourceOrderOverrides: readonly (readonly [override: string, base: string])[];
  /** Every looping animation the package owns: its sheet, and the selector that
   *  carries it. */
  expectedLoops?: Readonly<Record<string, string>>;
};

/** Asserts the contract over one package. Its manifest may import another package's
 *  sheet, whose rules then count in the cascade and not among the package's own. */
export const stylesheetContract = ({
  src: SRC,
  sourceOrderOverrides,
  expectedLoops = {},
}: StylesheetContract) => {
  /** One sheet's rules, by its path relative to src/. */
  const parseSheet = (sheet: string): Root => {
    const path = join(SRC, sheet);
    return postcss.parse(readFileSync(path, 'utf8'), { from: path });
  };

  /** Every stylesheet committed under src/, as paths relative to it. */
  const sheetsOnDisk = () =>
    readdirSync(SRC, { recursive: true, encoding: 'utf8' })
      .filter((entry) => entry.endsWith('.css'))
      .sort();

  /** The sheets one sheet imports, as paths relative to src/; one of another package
   *  by where that package's `exports` puts it. */
  const importsIn = (sheet: string): string[] => {
    const specifiers: string[] = [];

    parseSheet(sheet).walkAtRules('import', (rule) => {
      specifiers.push(rule.params.replace(/^(['"])([\s\S]*)\1$/, '$2'));
    });

    const from = join(SRC, sheet);
    return specifiers
      .map((specifier) =>
        specifier.startsWith('.')
          ? resolve(dirname(from), specifier)
          : createRequire(from).resolve(specifier),
      )
      .map((path) => relative(SRC, path).split(sep).join('/'));
  };

  /**
   * The import graph flattened into cascade order. An `@import` may only precede
   * the importing sheet's own rules, so a sheet's imports cascade before it.
   */
  const flatten = (sheet: string): string[] => [
    ...importsIn(sheet).flatMap(flatten),
    sheet,
  ];

  const CASCADE_ORDER = flatten(MANIFEST);

  /** Every selector the system declares, in the order a browser reads them. */
  const CASCADED_SELECTORS = CASCADE_ORDER.flatMap((sheet) => {
    const selectors: string[] = [];
    parseSheet(sheet).walkRules((rule) => {
      selectors.push(rule.selector);
    });
    return selectors;
  });

  const cascadeIndex = (selector: string): number => {
    const index = CASCADED_SELECTORS.indexOf(selector);
    if (index === -1) throw new Error(`no rule declares ${selector}`);
    return index;
  };

  /** Sheets that belong to no component: the tokens, the faces, the globals, and
   *  where a `ui-extend` restates a shared rule to its own look. */
  const GLOBAL_SHEETS = [
    'fonts.css',
    'tokens.css',
    'base.css',
    'utilities.css',
    'overrides.css',
    MANIFEST,
  ];

  const COMPONENT_SHEETS = sheetsOnDisk().filter(
    (sheet) => !GLOBAL_SHEETS.includes(sheet),
  );

  describe('styles.css', () => {
    it('declares no rule of its own — it is a manifest of imports', () => {
      // Arrange & Act
      const ownStatements = parseSheet(MANIFEST)
        .nodes.filter((node) => node.type !== 'comment')
        .filter((node) => !(node.type === 'atrule' && node.name === 'import'))
        .map((node) => (node.type === 'rule' ? node.selector : String(node)));

      // Assert
      expect(ownStatements).toEqual([]);
    });

    it('imports every stylesheet committed under src/, each exactly once', () => {
      // Arrange & Act
      // A sheet nobody imports declares rules that never ship; a sheet imported
      // twice duplicates its rules and moves the later copy down the cascade.
      const own = CASCADE_ORDER.filter((sheet) => !sheet.startsWith('..'));

      // Assert
      expect(own.sort()).toEqual(sheetsOnDisk());
      expect(new Set(CASCADE_ORDER).size).toBe(CASCADE_ORDER.length);
    });
  });

  describe('component sheets', () => {
    it('exist to check', () => {
      // Arrange & Act & Assert
      expect(COMPONENT_SHEETS.length).toBeGreaterThan(0);
    });

    it.each(COMPONENT_SHEETS)('%s sits beside the component it draws', (sheet) => {
      // Arrange & Act
      const component = sheet.replace(/\.css$/, '.tsx');

      // Assert
      expect(existsSync(join(SRC, component))).toBe(true);
    });
  });

  describe('cascade order', () => {
    it.each(sourceOrderOverrides)('%s is declared after %s', (override, base) => {
      // Arrange & Act & Assert
      expect(cascadeIndex(override)).toBeGreaterThan(cascadeIndex(base));
    });
  });

  /**
   * The looping-animation contract.
   *
   * A loop is the one thing in this system the differ structurally cannot see.
   * `determinism.mjs` injects `animation: none !important` over `*` before every
   * shot, so a sheet that stopped animating altogether captures byte-identically
   * to one that still does: delete the `animation` line from either component
   * below and all four of its baselines stay green. Appearance tests cannot cover
   * it either — there are no pixels in which the difference exists.
   *
   * So the loop is pinned here, in the same shape and for the same reason as
   * `capture-contract.test.ts` pins EXPECTED_SKIPS: prose is not a tripwire.
   * Removing a loop now fails on the comparison below rather than silently
   * shipping a placeholder that never shimmers or a ring that never turns.
   *
   * Exact equality, not a floor. A THIRD looping animation is the case this
   * really exists for — AGENTS.md and the coding standards both say no component
   * animates on mount and name these two as the exceptions, and a new loop that
   * slipped in unreviewed would make that sentence false in a file nobody diffs.
   *
   * Each loop must also switch itself off under `prefers-reduced-motion` rather
   * than inherit the global clamp in tokens.css, which sets
   * `animation-duration: 0.01ms` — a period at which an infinite animation
   * restarts tens of thousands of times a second and paints an arbitrary frame.
   * That is a determinism guard, not a preference: it is what makes the reduced
   * frame and the captured frame the same frame.
   *
   * Structural, never appearance: which sheets loop and which stop, never what
   * any of them looks like while doing it.
   */
  const REDUCED_MOTION = 'prefers-reduced-motion';

  /** Whether a declaration sits inside a reduced-motion block. */
  const underReducedMotion = (decl: { parent?: unknown }): boolean => {
    for (let node = decl.parent as any; node; node = node.parent) {
      if (node.type === 'atrule' && String(node.params ?? '').includes(REDUCED_MOTION)) {
        return true;
      }
    }

    return false;
  };

  /** The selectors a sheet animates forever, outside any reduced-motion block. */
  const loopingSelectorsIn = (sheet: string): string[] => {
    const selectors = new Set<string>();

    parseSheet(sheet).walkDecls(/^animation(-iteration-count)?$/, (decl) => {
      if (underReducedMotion(decl) || !/\binfinite\b/.test(decl.value)) return;
      if (decl.parent?.type === 'rule') selectors.add((decl.parent as any).selector);
    });

    return [...selectors].sort();
  };

  /** The selectors a sheet explicitly stops when motion is unwelcome. */
  const stoppedSelectorsIn = (sheet: string): string[] => {
    const selectors = new Set<string>();

    parseSheet(sheet).walkDecls('animation', (decl) => {
      if (!underReducedMotion(decl) || decl.value.trim() !== 'none') return;
      if (decl.parent?.type === 'rule') selectors.add((decl.parent as any).selector);
    });

    return [...selectors].sort();
  };

  const LOOP_ENTRIES = Object.entries(expectedLoops);

  describe('looping animations', () => {
    it('loops exactly the animations the standards name as exceptions', () => {
      // Arrange & Act
      const looping = sheetsOnDisk().filter(
        (sheet) => loopingSelectorsIn(sheet).length > 0,
      );

      // Assert
      expect(looping).toEqual(Object.keys(expectedLoops).sort());
    });

    it.each(LOOP_ENTRIES)('%s loops on %s', (sheet, selector) => {
      // Arrange & Act & Assert
      expect(loopingSelectorsIn(sheet)).toContain(selector);
    });

    it.each(LOOP_ENTRIES)('%s stops %s under reduced motion', (sheet, selector) => {
      // Arrange & Act & Assert
      expect(stoppedSelectorsIn(sheet)).toContain(selector);
    });
  });

  /**
   * Accent text on the accent tint reads `--color-accent-text` first. This system
   * has no such role; a served repository's tokens.css may (mape-tournament's and
   * trucutru's accents fall under AA on their own tints), and the console wears
   * that sheet over these rules. A rule that paints accent text on the tint with
   * `--color-accent` alone ignores the served repository's text role and fails its
   * contrast. Never `--color-accent-fg`: torn's means the text on the solid accent
   * (white), and read here it put white on torn's tint at 1.22:1 (owner, 2026-12-03).
   */
  const ACCENT_TEXT_ON_TINT = 'var(--color-accent-text, var(--color-accent))';

  const accentTextOnTint = (): { sheet: string; selector: string; color: string }[] =>
    CASCADE_ORDER.flatMap((sheet) => {
      const found: { sheet: string; selector: string; color: string }[] = [];
      parseSheet(sheet).walkRules((rule) => {
        const values = new Map<string, string>();
        rule.walkDecls((decl) => {
          values.set(decl.prop, decl.value);
        });
        const color = values.get('color');
        const tinted = values.get('background') === 'var(--color-accent-subtle)';
        if (tinted && color?.includes('--color-accent'))
          found.push({ sheet, selector: rule.selector, color });
      });
      return found;
    });

  describe('accent text on the accent tint', () => {
    it('is painted somewhere, so the check below has rules to read', () => {
      // Arrange & Act & Assert
      expect(accentTextOnTint().length).toBeGreaterThan(0);
    });

    it("reads a served repository's --color-accent-text before --color-accent", () => {
      // Arrange & Act
      const offenders = accentTextOnTint().filter(
        ({ color }) => color !== ACCENT_TEXT_ON_TINT,
      );

      // Assert
      expect(offenders).toEqual([]);
    });

    // Regression: torn's --color-accent-fg is the text on the solid accent, and
    // read here it painted white on torn's tint (parent-serves step 9b).
    it('never reads --color-accent-fg, which another repository means differently', () => {
      // Arrange & Act
      const readers = CASCADE_ORDER.filter((sheet) =>
        parseSheet(sheet).toString().includes('var(--color-accent-fg'),
      );

      // Assert
      expect(readers).toEqual([]);
    });
  });
};
