/**
 * A repository's token sheets, read once: what they declare, what each theme resolves a
 * token to, the faces they host, and the sheets and components that read them.
 *
 * Parsed, never mirrored: a TypeScript copy of the palette would be a second source of
 * truth and would drift, which is the failure the token contract exists to catch.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import postcss, { type Container, type Declaration, type Root } from 'postcss';

import { contrastRatio, flatten, parseColour } from './colour';

/** The shared components' own `src/`: they read the tokens the extend package declares. */
const CORE_SRC = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export type TokenSheetsOptions = {
  /** The extend package's `src/`, holding styles.css, fonts.css and its `fonts/`. */
  src: string;
  /** The sheets that declare the tokens, in cascade order. */
  tokens?: readonly string[];
  /** Every value `[data-theme]` takes. The first is what `:root` draws. */
  themes?: readonly string[];
  /** The shared components' `src/`. Stated by this contract's own tests alone. */
  core?: string;
};

/** One parsed `@font-face` rule, not the DOM `FontFace` of the same name. */
export type FontFaceRule = {
  label: string;
  family: string;
  weight: string | undefined;
  descriptors: Map<string, string>;
};

const VAR_REFERENCE = /^var\(\s*(--[\w-]+)\s*\)$/;
const URL_FUNCTION = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;

export const themeSelector = (theme: string) => `[data-theme='${theme}']`;

export const unquote = (value: string) =>
  value.trim().replace(/^(['"])([\s\S]*)\1$/, '$2');

/** The token a declaration reads, or undefined when it states a value itself. */
export const tokenReferenced = (value: string) => VAR_REFERENCE.exec(value.trim())?.[1];

/** Every declaration a block makes, by property: a face's descriptors, a rule's. */
export const declarationsOf = (block: Container) => {
  const declarations = new Map<string, string>();
  block.walkDecls((decl) => {
    declarations.set(decl.prop, decl.value);
  });
  return declarations;
};

/** The paths a face's `src:` names, relative to fonts.css. */
export const sourceUrls = (face: FontFaceRule) =>
  [...(face.descriptors.get('src') ?? '').matchAll(URL_FUNCTION)].map(
    (match) => match[2] ?? '',
  );

const parseFile = (path: string): Root =>
  postcss.parse(readFileSync(path, 'utf8'), { from: path });

const customProperties = (sheets: Root[], selector: string): Declaration[] => {
  const found: Declaration[] = [];
  for (const sheet of sheets)
    sheet.walkRules(selector, (rule) => {
      rule.walkDecls(/^--/, (decl) => {
        found.push(decl);
      });
    });
  return found;
};

const fontFaces = (css: Root): FontFaceRule[] => {
  const faces: FontFaceRule[] = [];

  css.walkAtRules('font-face', (rule) => {
    const descriptors = declarationsOf(rule);
    const family = unquote(descriptors.get('font-family') ?? '');
    const weight = descriptors.get('font-weight');
    faces.push({
      label: `${family} ${weight ?? 'no weight'}`,
      family,
      weight,
      descriptors,
    });
  });

  return faces;
};

const filesUnder = (dir: string) =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter(
    (entry) => !statSync(join(dir, entry)).isDirectory(),
  );

export const readTokenSheets = ({
  src,
  tokens = [join(src, 'tokens.css')],
  themes = ['light', 'dark'],
  core = CORE_SRC,
}: TokenSheetsOptions) => {
  const [baseTheme = 'light', ...blockThemes] = themes;
  const sheets = tokens.map(parseFile);
  const rootDecls = customProperties(sheets, ':root');
  const blockDecls = new Map(
    blockThemes.map((theme) => [theme, customProperties(sheets, themeSelector(theme))]),
  );

  // A theme is not a separate scope: its block overrides a subset of `:root`, so its
  // map is `:root` overlaid by that block. Overlaying the wrong way, or not at all,
  // would make every themed assertion test the base values again in silence.
  const asEntries = (decls: Declaration[]) =>
    decls.map((decl): [string, string] => [decl.prop, decl.value]);
  const maps = new Map(
    themes.map((theme) => [
      theme,
      new Map([...asEntries(rootDecls), ...asEntries(blockDecls.get(theme) ?? [])]),
    ]),
  );

  /** Follows `var(--x)` chains until a literal remains. */
  const resolveToken = (theme: string, token: string): string => {
    const map = maps.get(theme);
    let value = map?.get(token);

    while (value !== undefined) {
      const reference = tokenReferenced(value);
      if (reference === undefined) return value.trim();
      value = map?.get(reference);
    }

    throw new Error(`${token} does not resolve to a literal in the ${theme} theme`);
  };

  /**
   * Contrast of one role on another within a theme. Either side may be translucent, and
   * a ratio against a translucent colour is meaningless, so the background is composited
   * over the theme's own page ground and the foreground over that background.
   */
  const roleContrast = (theme: string, foreground: string, background: string) => {
    const colourOf = (role: string) => parseColour(resolveToken(theme, role));
    const back = flatten(colourOf(background), colourOf('--color-bg'));
    return contrastRatio(flatten(colourOf(foreground), back), back);
  };

  /**
   * A font token's declared stack: `'Fraunces', serif` → `['Fraunces', 'serif']`.
   * Read from the base theme: typography carries no colour and never remaps.
   */
  const familyStack = (token: string) =>
    resolveToken(baseTheme, token).split(',').map(unquote);

  const faces = fontFaces(parseFile(join(src, 'fonts.css')));

  /** The weights fonts.css declares a face for, for one family. */
  const weightsDeclaredBy = (family: string) =>
    new Set(faces.filter((face) => face.family === family).map((face) => face.weight));

  // tokens.css declares the literals a rule may not restate, and fonts.css names the
  // families it hosts a face for: neither is bound by the rule it is the definition of.
  const definingSheets = new Set(
    [...tokens, join(src, 'fonts.css')].map((path) => relative(src, path)),
  );
  const entries = [src, core].flatMap((root) =>
    filesUnder(root).map((entry) =>
      relative(src, join(root, entry)).split(sep).join('/'),
    ),
  );

  /** Every sheet that may declare a rule, read from disk rather than from the
   *  manifest's imports, so an unimported sheet is scanned too. */
  const ruleSheets = entries
    .filter((entry) => entry.endsWith('.css') && !definingSheets.has(entry))
    .sort();
  /** Every component. A `.ts` is never scanned: a test may name raw steps as data. */
  const components = entries.filter((entry) => entry.endsWith('.tsx')).sort();

  const parseSheet = (sheet: string) => parseFile(join(src, sheet));

  /** Every selector whose weight `overrides.css` restates: the shared rule asking for
   *  another never decides what is painted, so the override is the one judged. */
  const restatedWeights = new Set<string>();
  if (existsSync(join(src, 'overrides.css')))
    parseSheet('overrides.css').walkRules((rule) => {
      if (!declarationsOf(rule).has('font-weight')) return;
      for (const selector of rule.selectors) restatedWeights.add(selector);
    });

  return {
    src,
    themes,
    baseTheme,
    blockThemes,
    sheets,
    rootDecls,
    blockDecls,
    faces,
    hostedFamilies: new Set(faces.map((face) => face.family)),
    ruleSheets,
    components,
    restatedWeights,
    fontFiles: filesUnder(join(src, 'fonts')).map((entry) => entry.split(sep).join('/')),
    resolveToken,
    roleContrast,
    familyStack,
    weightsDeclaredBy,
    parseSheet,
    read: (entry: string) => readFileSync(join(src, entry), 'utf8'),
  };
};

export type TokenSheets = ReturnType<typeof readTokenSheets>;
