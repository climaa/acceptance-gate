/**
 * The token contract, made mechanical.
 *
 * tokens.css is parsed here, not mirrored: a TypeScript copy of the palette
 * would be a second source of truth and would drift, which is the exact failure
 * this suite exists to catch. Every assertion below runs against the postcss AST
 * of the real stylesheet, so editing a token is the only way to change a result.
 * The font rules at the foot of the file read fonts.css the same way, and check
 * its `src:` URLs against the bytes actually committed under src/fonts/.
 *
 * Helpers live in this file on purpose. A `src/tokens-helpers.ts` would land in
 * the coverage denominator; this is test infrastructure, not shipped code.
 *
 * Three blocks here are provisional — `contrast maths`, `text contrast` and
 * `non-text contrast`. Rendered accessibility is axe's claim to make, on real
 * DOM and computed colour, so they retire when the Wave 3 Playwright a11y
 * scenario lands; until then they are the only thing covering that gap. Every
 * other block is structural — a rule pixels cannot see — and stays permanently.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import postcss, { type Container, type Declaration, type Root } from 'postcss';
import { describe, expect, it } from 'vitest';

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** The shared components: they read the tokens this package declares, so every rule
 *  below holds their sheets too. */
const CORE_SRC = resolve(SRC, '../../ui/src');
const TOKENS_CSS = join(SRC, 'tokens.css');
const STYLES_CSS = join(SRC, 'styles.css');
const FONTS_CSS = join(SRC, 'fonts.css');
const FONTS_DIR = join(SRC, 'fonts');

const parseFile = (path: string) =>
  postcss.parse(readFileSync(path, 'utf8'), { from: path });

const declarationsIn = (css: Root, selector: string): Declaration[] => {
  const found: Declaration[] = [];
  css.walkRules(selector, (rule) => {
    rule.walkDecls(/^--/, (decl) => {
      found.push(decl);
    });
  });
  return found;
};

const TOKENS = parseFile(TOKENS_CSS);
const ROOT_DECLS = declarationsIn(TOKENS, ':root');
const DARK_DECLS = declarationsIn(TOKENS, "[data-theme='dark']");

const asMap = (decls: Declaration[]) =>
  new Map(decls.map((decl) => [decl.prop, decl.value]));

const THEME_NAMES = ['light', 'dark'] as const;

type ThemeName = (typeof THEME_NAMES)[number];

const LIGHT_TOKENS = asMap(ROOT_DECLS);

/**
 * Dark is not a separate scope: `[data-theme='dark']` overrides a subset of
 * `:root`, so a theme's token map is `:root` overlaid by that theme's block.
 * Overlaying the wrong way (or not at all) would make every dark assertion
 * silently re-test the light values, which is why one test asserts the two
 * themes resolve `--color-bg` to different literals.
 */
const THEMES: Record<ThemeName, Map<string, string>> = {
  light: LIGHT_TOKENS,
  dark: new Map([...LIGHT_TOKENS, ...asMap(DARK_DECLS)]),
};

const VAR_REFERENCE = /^var\(\s*(--[\w-]+)\s*\)$/;

/** Follows `var(--x)` chains until a literal remains. */
const resolveToken = (theme: ThemeName, token: string): string => {
  const map = THEMES[theme];
  let value = map.get(token);

  while (value !== undefined) {
    const [, reference] = VAR_REFERENCE.exec(value.trim()) ?? [];
    if (reference === undefined) return value.trim();
    value = map.get(reference);
  }

  throw new Error(`${token} does not resolve to a literal in the ${theme} theme`);
};

// ---------------------------------------------------------------------------
// Colour maths
// ---------------------------------------------------------------------------

type Rgba = { r: number; g: number; b: number; a: number };

const HEX = /^#([\da-f]{3}|[\da-f]{6})$/i;
const RGB_FUNCTION = /^rgba?\(([^)]+)\)$/i;

const fromHex = (digits: string): Rgba => {
  const full = digits.length === 3 ? [...digits].map((d) => d + d).join('') : digits;
  const channel = (index: number) => parseInt(full.slice(index * 2, index * 2 + 2), 16);
  return { r: channel(0), g: channel(1), b: channel(2), a: 1 };
};

const fromRgbFunction = (args: string): Rgba => {
  const [channels = '', alpha] = args.split('/');
  const [r, g, b] = channels
    .trim()
    .split(/[\s,]+/)
    .map(Number);

  if (r === undefined || g === undefined || b === undefined) {
    throw new Error(`rgb() needs three channels: ${args}`);
  }

  return { r, g, b, a: alpha === undefined ? 1 : Number(alpha) };
};

const parseColour = (value: string): Rgba => {
  const [, digits] = HEX.exec(value) ?? [];
  if (digits !== undefined) return fromHex(digits);

  const [, args] = RGB_FUNCTION.exec(value) ?? [];
  if (args !== undefined) return fromRgbFunction(args);

  throw new Error(`not a colour literal: ${value}`);
};

/** Source-over composite of a (possibly translucent) colour on an opaque ground. */
const flatten = (colour: Rgba, ground: Rgba): Rgba => ({
  r: colour.r * colour.a + ground.r * (1 - colour.a),
  g: colour.g * colour.a + ground.g * (1 - colour.a),
  b: colour.b * colour.a + ground.b * (1 - colour.a),
  a: 1,
});

// The real sRGB transfer function, not the raw 0-255 channels: linearizing is
// what separates a correct ratio from a plausible-looking wrong one.
const linearize = (value: number) => {
  const channel = value / 255;
  return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
};

const luminance = ({ r, g, b }: Rgba) =>
  0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);

/** WCAG `(L1 + 0.05) / (L2 + 0.05)`. Both colours must already be opaque. */
const contrastRatio = (front: Rgba, back: Rgba): number => {
  const frontLuminance = luminance(front);
  const backLuminance = luminance(back);
  return (
    (Math.max(frontLuminance, backLuminance) + 0.05) /
    (Math.min(frontLuminance, backLuminance) + 0.05)
  );
};

/**
 * Contrast of one role on another within a theme. Either side may be
 * translucent — `--color-accent-subtle` is `rgb(113 53 32 / 0.08)`, and a ratio
 * against a translucent colour is meaningless — so the background is composited
 * over the theme's own page ground and the foreground over that background.
 */
const roleContrast = (
  theme: ThemeName,
  foreground: string,
  background: string,
): number => {
  const page = parseColour(resolveToken(theme, '--color-bg'));
  const back = flatten(parseColour(resolveToken(theme, background)), page);
  const front = flatten(parseColour(resolveToken(theme, foreground)), back);
  return contrastRatio(front, back);
};

const expectContrast = (theme: ThemeName, fg: string, bg: string, minimum: number) => {
  const ratio = roleContrast(theme, fg, bg);

  expect(
    ratio,
    `${theme}: ${fg} on ${bg} is ${ratio.toFixed(2)}:1, below the ${minimum}:1 minimum`,
  ).toBeGreaterThanOrEqual(minimum);
};

// Provisional: retires with the Wave 3 a11y scenario (see the file header).
describe('contrast maths', () => {
  it('rates black on white at the maximum 21:1', () => {
    // Arrange & Act & Assert
    expect(contrastRatio(parseColour('#000'), parseColour('#fff'))).toBe(21);
  });

  it('rates the mid-grey that sits on the AA boundary at 4.54:1', () => {
    // Arrange & Act & Assert
    expect(contrastRatio(parseColour('#767676'), parseColour('#ffffff'))).toBeCloseTo(
      4.54,
      2,
    );
  });

  it('composites a translucent role over its ground before rating it', () => {
    // Arrange & Act & Assert
    // Rated raw, the 8%-alpha terracotta of --color-accent-subtle would score as
    // near-black; composited onto the cream page it is the pale chip you see.
    expect(roleContrast('light', '--color-accent', '--color-accent-subtle')).toBeCloseTo(
      6.68,
      1,
    );
  });
});

describe('theme resolution', () => {
  it('resolves --color-bg to a different literal in each theme', () => {
    // Arrange & Act & Assert
    expect(resolveToken('light', '--color-bg')).not.toBe(
      resolveToken('dark', '--color-bg'),
    );
  });
});

// ---------------------------------------------------------------------------
// Contrast assertions
// ---------------------------------------------------------------------------

const AA_TEXT = 4.5;
const AA_NON_TEXT = 3;

type Pair = [ThemeName, string, string];

const TEXT_PAIRS: [string, string][] = [
  ['--color-text', '--color-bg'],
  ['--color-text', '--color-bg-subtle'],
  ['--color-text', '--color-bg-muted'],
  ['--color-text-muted', '--color-bg'],
  ['--color-accent', '--color-bg'], // links
  ['--color-text-inverted', '--color-accent'], // primary button
  ['--color-success-fg', '--color-success-surface'],
  ['--color-warning-fg', '--color-warning-surface'],
  ['--color-danger-fg', '--color-danger-surface'],
  ['--color-on-danger-solid', '--color-danger-solid'],
  ['--color-code-fg', '--color-code-bg'],
];

const ALL_TEXT_PAIRS: Pair[] = THEME_NAMES.flatMap((theme) =>
  TEXT_PAIRS.map(([fg, bg]): Pair => [theme, fg, bg]),
);

/**
 * Every pair meets AA today. Used to carry one exception here (light
 * `--color-on-danger-solid` on `--color-danger-solid`, 3.28:1 on `#ef4444`) via
 * an `it.fails` row instead of the enforced table below — retuning the danger
 * solid to `--c-danger-700` (5.64:1) closed it, so the row is gone rather than
 * relaxed. A future palette regression belongs back here the same way: add the
 * pair to `KNOWN_AA_GAPS`, not a softened threshold.
 */
const KNOWN_AA_GAPS: Pair[] = [];

const KNOWN_AA_GAP_KEYS = new Set(KNOWN_AA_GAPS.map((pair) => pair.join(' ')));

const ENFORCED_TEXT_PAIRS = ALL_TEXT_PAIRS.filter(
  (pair) => !KNOWN_AA_GAP_KEYS.has(pair.join(' ')),
);

// Provisional: retires with the Wave 3 a11y scenario (see the file header).
describe('text contrast (WCAG AA)', () => {
  it.each(ENFORCED_TEXT_PAIRS)(`%s: %s on %s meets ${AA_TEXT}:1`, (theme, fg, bg) =>
    expectContrast(theme, fg, bg, AA_TEXT),
  );

  it.fails.each(KNOWN_AA_GAPS)(
    '%s: %s on %s is a known AA gap — retune the palette, then drop this row',
    (theme, fg, bg) => expectContrast(theme, fg, bg, AA_TEXT),
  );
});

// Provisional: retires with the Wave 3 a11y scenario (see the file header).
describe('non-text contrast (WCAG 2.1 SC 1.4.11)', () => {
  // The focus ring only. SC 1.4.11 covers boundaries *required to identify a
  // component*; --color-border and --color-border-strong are decorative cream
  // hairlines here (light --color-border-strong sits near 1.6:1 on --color-bg,
  // by design), so asserting them would push the palette to satisfy a rule that
  // does not apply to it. The light ring lands at 3.37:1 — the threshold is
  // doing real work on the one role that needs it, so do not soften it either.
  it.each(THEME_NAMES)(
    `%s: --color-focus-ring on --color-bg meets ${AA_NON_TEXT}:1`,
    (theme) => expectContrast(theme, '--color-focus-ring', '--color-bg', AA_NON_TEXT),
  );
});

// ---------------------------------------------------------------------------
// Structural rules (the four in the tokens.css header)
// ---------------------------------------------------------------------------

/** Every file of both packages, as a path relative to this one's src/. */
const srcEntries = () =>
  [SRC, CORE_SRC].flatMap((root) =>
    readdirSync(root, { recursive: true, encoding: 'utf8' }).map((entry) =>
      relative(SRC, join(root, entry)),
    ),
  );

/**
 * The two sheets the rules below are stated in terms of: tokens.css declares the
 * literals a rule may not restate, and fonts.css names the families it hosts a
 * face for. Neither is bound by the rule it is the definition of.
 */
const DEFINING_SHEETS = ['tokens.css', 'fonts.css'];

/**
 * Every sheet that may declare a rule — the manifest and one per component,
 * read from disk rather than from the manifest's imports, so an unimported
 * sheet is scanned too.
 */
const RULE_SHEETS = srcEntries()
  .filter((entry) => entry.endsWith('.css') && !DEFINING_SHEETS.includes(entry))
  .sort();

// Everything that consumes tokens: every rule sheet and every component. This
// file is a `.ts` and so is never scanned — it names raw steps as data, which is
// the enforcement rather than a violation of it.
const consumerFiles = () =>
  [...srcEntries().filter((entry) => entry.endsWith('.tsx')), ...RULE_SHEETS].sort();

/**
 * A role opts out of the dark remap with a trailing comment on its own line
 * saying `theme-invariant`. Deliberately the trailing comment and not the
 * preceding one: tokens.css heads each group with a block comment, so keying off
 * that would exempt every role underneath it.
 */
const isMarkedThemeInvariant = (decl: Declaration): boolean => {
  const next = decl.next();
  return (
    next?.type === 'comment' &&
    !(next.raws.before ?? '').includes('\n') &&
    next.text.includes('theme-invariant')
  );
};

describe('token contract', () => {
  it('declares every variable a rule reads without a fallback', () => {
    // Arrange
    // The shared components state no token of their own: a role this package drops
    // leaves their rule reading nothing, and the browser says nothing about it.
    const sheets = RULE_SHEETS.map((sheet) => parseFile(join(SRC, sheet)));
    const declared = new Set(ROOT_DECLS.map((decl) => decl.prop));
    for (const sheet of sheets)
      sheet.walkDecls(/^--/, (decl) => {
        declared.add(decl.prop);
      });

    const read = new Set<string>();
    for (const sheet of sheets)
      sheet.walkDecls((decl) => {
        for (const [, name = ''] of decl.value.matchAll(/var\(\s*(--[\w-]+)\s*\)/g))
          read.add(name);
      });

    // Act
    // What a component sets on its own element, and Shiki on the code it colours.
    const components = consumerFiles()
      .filter((file) => file.endsWith('.tsx'))
      .map((file) => readFileSync(join(SRC, file), 'utf8'))
      .join('\n');
    const setInline = (name: string) =>
      name.startsWith('--shiki-') || components.includes(`'${name}'`);

    // Assert
    expect(read.size).toBeGreaterThan(0);
    expect(
      [...read].filter((name) => !declared.has(name) && !setInline(name)).sort(),
    ).toEqual([]);
  });

  it('never references a raw --c-* step outside tokens.css', () => {
    // Arrange & Act
    const escapes = consumerFiles().flatMap((file) =>
      readFileSync(join(SRC, file), 'utf8')
        .split('\n')
        .flatMap((line, index) =>
          line.includes('--c-') ? [`${file}:${index + 1}: ${line.trim()}`] : [],
        ),
    );

    // Assert
    expect(escapes).toEqual([]);
  });

  it('references every raw --c-* step from at least one --color-* role', () => {
    // Arrange
    const roleValues = [...ROOT_DECLS, ...DARK_DECLS]
      .filter((decl) => decl.prop.startsWith('--color-'))
      .map((decl) => decl.value)
      .join(' ');

    // Act
    const orphans = ROOT_DECLS.map((decl) => decl.prop)
      .filter((prop) => prop.startsWith('--c-'))
      .filter((prop) => !roleValues.includes(`var(${prop})`));

    // Assert
    expect(orphans).toEqual([]);
  });

  it('remaps every :root --color-* role in the dark theme', () => {
    // Arrange
    const remapped = new Set(DARK_DECLS.map((decl) => decl.prop));

    // Act
    const unremapped = ROOT_DECLS.filter((decl) => decl.prop.startsWith('--color-'))
      .filter((decl) => !remapped.has(decl.prop) && !isMarkedThemeInvariant(decl))
      .map((decl) => decl.prop);

    // Assert
    expect(unremapped).toEqual([]);
  });
});

// Every CSS named colour except `transparent`, which styles.css's header
// declares an absence rather than a palette value (as it does `none` and
// `inherit`, neither of which is a colour keyword at all).
const NAMED_COLOURS = new Set(
  `aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue
   blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk
   crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki
   darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen
   darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue
   dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite
   gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki
   lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan
   lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen
   lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen
   magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen
   mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream
   mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid
   palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum
   powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown
   seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen
   steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow
   yellowgreen`.split(/\s+/),
);

const COLOUR_SYNTAX =
  /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i;

const colourLiteralIn = (value: string): string | undefined => {
  const [syntax] = COLOUR_SYNTAX.exec(value) ?? [];
  if (syntax !== undefined) return syntax;

  return value
    .toLowerCase()
    .split(/[^a-z]+/)
    .find((word) => NAMED_COLOURS.has(word));
};

describe('rule sheets', () => {
  it.each(RULE_SHEETS)(
    '%s states no literal colour value — every colour arrives through a role',
    (sheet) => {
      // Arrange
      const literals: string[] = [];

      // Act
      parseFile(join(SRC, sheet)).walkDecls((decl) => {
        const literal = colourLiteralIn(decl.value);
        if (literal !== undefined) {
          literals.push(`${sheet}:${decl.source?.start?.line}: ${decl.prop}: ${literal}`);
        }
      });

      // Assert
      expect(literals).toEqual([]);
    },
  );
});

// ---------------------------------------------------------------------------
// Self-hosted fonts
// ---------------------------------------------------------------------------

/**
 * `src/fonts/og/` is the one documented exemption from the woff2-only rule:
 * next/og renders through satori, which reads neither page CSS nor woff2, so the
 * OG route needs a TTF sibling. Named here so the allowance is a decision — a
 * pattern-shaped exemption would quietly cover anything dropped alongside it.
 */
const FONT_DIR_EXEMPTIONS = ['og'];

/**
 * Families that resolve to whatever face the machine happens to have. One of
 * these in a stack is the whole determinism problem: a local capture and a CI
 * capture would then disagree forever, whatever the baseline says.
 */
const SYSTEM_FAMILIES = new Set(
  [
    'system-ui',
    '-apple-system',
    'ui-sans-serif',
    'ui-monospace',
    'SFMono-Regular',
    'SF Mono',
    'Segoe UI',
    'Roboto',
    'Helvetica Neue',
    'Menlo',
    'Consolas',
    'Liberation Mono',
  ].map((family) => family.toLowerCase()),
);

/** Permitted only *after* a self-hosted family, as the last-resort keyword. */
const GENERIC_FAMILIES = new Set([
  'sans-serif',
  'serif',
  'monospace',
  'cursive',
  'fantasy',
]);

const FONT_TOKENS = [
  '--font-display',
  '--font-sans',
  '--font-mono',
  '--font-google',
] as const;

const unquote = (value: string) => value.trim().replace(/^(['"])([\s\S]*)\1$/, '$2');

/**
 * A font token's declared stack: `'Fraunces', serif` → `['Fraunces', 'serif']`.
 * Font stacks nest no commas, so splitting on one is enough. Read from the light
 * map because typography carries no colour and never remaps per theme.
 */
const familyStack = (token: string) =>
  resolveToken('light', token).split(',').map(unquote);

/** One parsed `@font-face` rule — not the DOM `FontFace` of the same name. */
type FontFaceRule = {
  label: string;
  family: string;
  descriptors: Map<string, string>;
};

/** Every declaration a block makes, by property — a face's descriptors, a rule's. */
const declarationsOf = (block: Container) => {
  const declarations = new Map<string, string>();
  block.walkDecls((decl) => {
    declarations.set(decl.prop, decl.value);
  });
  return declarations;
};

const fontFaces = (css: Root): FontFaceRule[] => {
  const faces: FontFaceRule[] = [];

  css.walkAtRules('font-face', (rule) => {
    const descriptors = declarationsOf(rule);
    const family = unquote(descriptors.get('font-family') ?? '');
    const weight = descriptors.get('font-weight') ?? 'no weight';
    faces.push({ label: `${family} ${weight}`, family, descriptors });
  });

  return faces;
};

const FACES = fontFaces(parseFile(FONTS_CSS));
/** `it.each` rows: the label leads so `%s` names the face under test. */
const FACE_ROWS = FACES.map((face) => [face.label, face] as const);
const SELF_HOSTED_FAMILIES = new Set(FACES.map((face) => face.family));

const URL_FUNCTION = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;

/** The paths a face's `src:` names, relative to fonts.css (which sits in src/). */
const sourceUrls = (face: FontFaceRule) =>
  [...(face.descriptors.get('src') ?? '').matchAll(URL_FUNCTION)].map(
    (match) => match[2] ?? '',
  );

/** The weights fonts.css declares a face for, for one family. */
const weightsDeclaredBy = (family: string) =>
  new Set(
    FACES.filter((face) => face.family === family).map((face) =>
      face.descriptors.get('font-weight'),
    ),
  );

/** The token a declaration reads, or undefined when it states a value itself. */
const tokenReferenced = (value: string) => VAR_REFERENCE.exec(value)?.[1];

/**
 * The token a rule with no `font-family` of its own renders in: `body` sets
 * --font-sans and everything inherits it. Modelling one level is enough — every
 * sheet is flat, and the only rules that override the family are the headings
 * and `.ds-prose code`.
 */
const INHERITED_FAMILY_TOKEN = '--font-sans';

const fontFileEntries = () =>
  readdirSync(FONTS_DIR, { recursive: true, encoding: 'utf8' }).filter(
    (entry) => !statSync(join(FONTS_DIR, entry)).isDirectory(),
  );

describe('font tokens', () => {
  it.each(FONT_TOKENS)('%s leads with a family fonts.css self-hosts', (token) => {
    // Arrange & Act
    const [leading] = familyStack(token);

    // Assert
    expect([...SELF_HOSTED_FAMILIES]).toContain(leading);
  });

  it.each(FONT_TOKENS)('%s names no system-resolved family', (token) => {
    // Arrange & Act
    const systemFamilies = familyStack(token).filter((family) =>
      SYSTEM_FAMILIES.has(family.toLowerCase()),
    );

    // Assert
    expect(systemFamilies).toEqual([]);
  });

  it.each(FONT_TOKENS)('%s falls back only to a generic keyword', (token) => {
    // Arrange & Act
    // The generic last resort stays: it is not a system-stack alias, and Wave 4's
    // `fonts.check()` assertion is the real guard against one being painted.
    const fallbacks = familyStack(token).slice(1);

    // Assert
    expect(fallbacks.filter((family) => !GENERIC_FAMILIES.has(family))).toEqual([]);
  });

  it('gives each font token a family of its own', () => {
    // Arrange & Act
    // Catches the copy-paste, not a full swap: which of two self-hosted families
    // is the monospaced one is a question only the font metrics can answer.
    const leading = FONT_TOKENS.map((token) => familyStack(token)[0]);

    // Assert
    expect(new Set(leading).size).toBe(FONT_TOKENS.length);
  });

  it('leads some token with every family fonts.css self-hosts', () => {
    // Arrange & Act
    // The mirror of "commits no woff2 fonts.css never references": a family can
    // be declared, committed and served while no token names it, in which case
    // the bytes ship on every visit and nothing ever paints with them.
    const leading = new Set(FONT_TOKENS.map((token) => familyStack(token)[0]));

    // Assert
    expect([...SELF_HOSTED_FAMILIES].filter((family) => !leading.has(family))).toEqual(
      [],
    );
  });
});

describe('fonts.css', () => {
  it('is imported by styles.css', () => {
    // Arrange
    const imported: string[] = [];

    // Act
    parseFile(STYLES_CSS).walkAtRules('import', (rule) => {
      imported.push(unquote(rule.params));
    });

    // Assert
    expect(imported).toContain('./fonts.css');
  });

  it('declares a face for every weight a --weight-* token asks for', () => {
    // Arrange
    const declaredWeights = new Set(
      FACES.map((face) => face.descriptors.get('font-weight')),
    );

    // Act
    const tokenWeights = ROOT_DECLS.filter((decl) =>
      decl.prop.startsWith('--weight-'),
    ).map((decl) => decl.value);

    // Assert
    expect(tokenWeights.filter((weight) => !declaredWeights.has(weight))).toEqual([]);
  });

  it('resolves every src: URL to a file on disk', () => {
    // Arrange & Act
    // A half-copied set does not error — it renders as a fallback, silently, and
    // only a byte-wise screenshot diff two waves later would notice.
    const missing = FACES.flatMap((face) =>
      sourceUrls(face)
        .filter((url) => !existsSync(resolve(SRC, url)))
        .map((url) => `${face.label}: ${url}`),
    );

    // Assert
    expect(missing).toEqual([]);
  });

  it.each(FACE_ROWS)('%s blocks rather than swaps', (_label, face) => {
    // Arrange & Act & Assert
    expect(face.descriptors.get('font-display')).toBe('block');
  });

  it.each(FACE_ROWS)('%s is bounded by a unicode-range', (_label, face) => {
    // Arrange & Act & Assert
    expect(face.descriptors.get('unicode-range')).toMatch(/^U\+/i);
  });
});

describe('rule sheet fonts', () => {
  it.each(RULE_SHEETS)(
    '%s names no family of its own — every family arrives through a token',
    (sheet) => {
      // Arrange
      // The same rule as "no literal colour", one property over: a family written
      // out here is a family fonts.css never declared a face for, so it resolves
      // to whatever the machine has and the capture stops being reproducible.
      const literals: string[] = [];

      // Act
      parseFile(join(SRC, sheet)).walkDecls('font-family', (decl) => {
        if (tokenReferenced(decl.value) === undefined) {
          literals.push(`${sheet}:${decl.source?.start?.line}: ${decl.value}`);
        }
      });

      // Assert
      expect(literals).toEqual([]);
    },
  );

  it.each(RULE_SHEETS)(
    '%s asks each family only for a weight it ships a face for',
    (sheet) => {
      // Arrange
      // The determinism rule one layer below the woff2 ban. Both text families are
      // partial — Fraunces is committed at 600 alone, Atkinson Hyperlegible draws
      // 400 and 700 and nothing between — so a rule pairing a family with a weight
      // it has no face for is not a missing font, it is a synthesized one: the
      // engine thickens the nearest face itself, its own way on each platform.
      // Nothing downstream would notice until a capture diverged.
      const offenders: string[] = [];

      // Act
      parseFile(join(SRC, sheet)).walkRules((rule) => {
        const declarations = declarationsOf(rule);

        const weight = declarations.get('font-weight');
        if (weight === undefined) return;

        const weightToken = tokenReferenced(weight);
        if (weightToken === undefined) {
          offenders.push(`${rule.selector}: font-weight: ${weight} is not a token`);
          return;
        }

        const declaredFamily = declarations.get('font-family');
        const familyToken =
          declaredFamily === undefined
            ? INHERITED_FAMILY_TOKEN
            : tokenReferenced(declaredFamily);

        if (familyToken === undefined) {
          offenders.push(
            `${rule.selector}: font-family: ${declaredFamily} is not a token`,
          );
          return;
        }

        const [family = ''] = familyStack(familyToken);
        const asked = resolveToken('light', weightToken);

        if (!weightsDeclaredBy(family).has(asked)) {
          offenders.push(`${rule.selector}: ${family} has no ${asked} face`);
        }
      });

      // Assert
      expect(offenders).toEqual([]);
    },
  );
});

describe('src/fonts/', () => {
  it('holds only woff2 binaries and licence texts', () => {
    // Arrange & Act
    const unexpected = fontFileEntries()
      .filter((entry) => !FONT_DIR_EXEMPTIONS.includes(dirname(entry)))
      .filter((entry) => !/\.(woff2|txt)$/.test(entry));

    // Assert
    expect(unexpected).toEqual([]);
  });

  it('carries one licence text per self-hosted family', () => {
    // Arrange & Act
    const licences = fontFileEntries().filter((entry) => entry.endsWith('.txt'));

    // Assert
    expect(licences).toHaveLength(SELF_HOSTED_FAMILIES.size);
  });

  it('commits no woff2 that fonts.css never references', () => {
    // Arrange
    const referenced = new Set(
      FACES.flatMap(sourceUrls)
        .filter((url) => url.endsWith('.woff2'))
        .map((url) => basename(url)),
    );

    // Act
    const orphans = fontFileEntries()
      .filter((entry) => entry.endsWith('.woff2'))
      .filter((entry) => !referenced.has(basename(entry)));

    // Assert
    expect(orphans).toEqual([]);
  });
});
