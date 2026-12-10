/**
 * The chart scale a measured repository's census wears when its design system
 * defines none (issue #917).
 *
 * A child's look (lib/look.ts) overrides every custom property it defines and
 * keeps the parent's for the rest, so a child with no `--color-chart*` would
 * draw its charts in the parent's blue, green, amber and violet. Instead the
 * scale is derived from the child's own accent, as `x-census-pages` draws it:
 *
 * - series 1 is the accent; series 2 to 4 keep its OKLCH lightness and chroma
 *   and turn its hue by 90°, 180° and 270°, chroma lowered only as far as sRGB
 *   needs;
 * - a series under 3:1 against the theme's `--color-bg` (WCAG 1.4.11, graphical
 *   objects) has its lightness moved away from the background until it clears;
 * - each tint is its series mixed into `--color-bg`, 30 % in light, 35 % in dark.
 *
 * Each theme is decided on its own. A theme whose accent is all but grey (OKLCH
 * chroma under 0.04, torn's light `#111111`), or whose accent or background does
 * not resolve to an opaque hex colour, keeps the parent's scale: turning a grey's
 * hue gives four equal series, and nothing is guessed. A child that defines any
 * `--color-chart*` keeps its own in both.
 *
 * The light block is `:root:not([data-theme='dark'])`, not `:root`: it is served
 * after the parent's sheet, and a bare `:root` would tie the parent's dark rule
 * on specificity and win in dark too whenever the dark block is left out.
 */

type Rgb = readonly [number, number, number];
type Oklch = readonly [number, number, number];
type Theme = 'light' | 'dark';

/** The share of the series in its tint, per theme. */
const TINT_SHARE: Record<Theme, number> = { light: 0.3, dark: 0.35 };
/** The contrast every series keeps against the background. */
const MIN_CONTRAST = 3;
/** Under this OKLCH chroma an accent is grey: it has no hue to turn. */
const GREY_CHROMA = 0.04;
/** The hue turns of series 1 to 4 from the accent. */
const TURNS = [0, 90, 180, 270] as const;
/** The custom properties the scale fills, series then tints. */
const SERIES = ['--color-chart', '--color-chart-2', '--color-chart-3', '--color-chart-4'];
const TINTS = SERIES.map((name) => `${name}-tint`);

/** Three channels as an Rgb, without a double cast. */
const rgb = (channels: readonly number[]): Rgb => [
  channels[0]!,
  channels[1]!,
  channels[2]!,
];

const DARK = /\[data-theme=(['"]?)dark\1\]/;

/**
 * Every custom property `css` declares, split by theme: those in a rule whose
 * selector (or an enclosing one) is `[data-theme='dark']` are dark, those in a
 * `:root` rule are light. Other rules (a named theme such as trucutru's
 * `jungle`) are neither, and keep whatever the light scale gives them.
 */
export function customProperties(css: string): Record<Theme, Map<string, string>> {
  const out = { light: new Map<string, string>(), dark: new Map<string, string>() };
  const stack: string[] = [];
  const source = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const token of source.matchAll(/([^{};]*)\{|\}|(--[\w-]+)\s*:\s*([^;{}]+);/g)) {
    if (token[0] === '}') stack.pop();
    else if (token[0].endsWith('{')) stack.push(token[1]!.trim());
    else {
      const theme = themeOf(stack);
      if (theme !== null) out[theme].set(token[2]!, token[3]!.trim());
    }
  }
  return out;
}

/** The theme a declaration under `stack`'s selectors belongs to, or `null` for neither. */
function themeOf(stack: readonly string[]): Theme | null {
  if (stack.some((selector) => DARK.test(selector))) return 'dark';
  if (stack.at(-1) === ':root') return 'light';
  return null;
}

/** `name`'s value in `theme`, following `var()` to a literal; dark falls back to light. */
export function resolve(
  props: Record<Theme, Map<string, string>>,
  theme: Theme,
  name: string,
  depth = 0,
): string | null {
  const raw = props[theme].get(name) ?? props.light.get(name);
  if (raw === undefined || depth > 16) return null;
  const reference = /^var\(\s*(--[\w-]+)\s*(?:,[^)]*)?\)$/.exec(raw);
  return reference ? resolve(props, theme, reference[1]!, depth + 1) : raw;
}

/** An opaque `#rgb` or `#rrggbb` as sRGB in [0, 1]; anything else is `null`. */
export function parseHex(value: string | null): Rgb | null {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value?.trim() ?? '');
  if (!match) return null;
  const hex =
    match[1]!.length === 3 ? [...match[1]!].map((c) => c + c).join('') : match[1]!;
  return rgb([0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255));
}

export function toHex(srgb: Rgb): string {
  return `#${srgb
    .map((c) =>
      Math.round(c * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gamma = (c: number) =>
  c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;

export function toOklch(srgb: Rgb): Oklch {
  const [r, g, b] = rgb(srgb.map(linear));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const lightness = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [
    lightness,
    Math.hypot(a, bb),
    ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360,
  ];
}

/** Linear sRGB for an OKLCH colour, possibly out of gamut. */
function linearRgb([lightness, chroma, hue]: Oklch): Rgb {
  const a = chroma * Math.cos((hue * Math.PI) / 180);
  const b = chroma * Math.sin((hue * Math.PI) / 180);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const inGamut = (channels: Rgb) => channels.every((c) => c >= -1e-4 && c <= 1 + 1e-4);
const clamp = (c: number) => Math.min(1, Math.max(0, c));

/** sRGB for an OKLCH colour, its chroma lowered only as far as the gamut needs. */
export function fromOklch([lightness, chroma, hue]: Oklch): Rgb {
  let low = 0;
  let high = chroma;
  if (!inGamut(linearRgb([lightness, chroma, hue]))) {
    for (let step = 0; step < 30; step++) {
      const mid = (low + high) / 2;
      if (inGamut(linearRgb([lightness, mid, hue]))) low = mid;
      else high = mid;
    }
  } else low = chroma;
  return rgb(linearRgb([lightness, low, hue]).map((c) => gamma(clamp(c))));
}

const luminance = (srgb: Rgb) => {
  const [r, g, b] = rgb(srgb.map(linear));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export function contrast(a: Rgb, b: Rgb): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [
    number,
    number,
  ];
  return (high + 0.05) / (low + 0.05);
}

/**
 * `colour`, its lightness moved away from `bg` until the two clear 3:1. It always
 * clears before lightness runs out: past luminance 0.18 the walk heads for black,
 * which stands at least 0.23 / 0.05 = 4.6:1 from such a background, and under it
 * for white, at least 1.05 / 0.23 = 4.6:1.
 */
function clearOf(colour: Oklch, bg: Rgb): Rgb {
  const away = luminance(bg) > 0.18 ? -0.01 : 0.01;
  let [lightness] = colour;
  let moved = fromOklch(colour);
  while (contrast(moved, bg) < MIN_CONTRAST && lightness > 0 && lightness < 1) {
    lightness = Math.min(1, Math.max(0, lightness + away));
    moved = fromOklch([lightness, colour[1], colour[2]]);
  }
  return moved;
}

const mix = (front: Rgb, back: Rgb, share: number) =>
  rgb(front.map((c, i) => c * share + back[i]! * (1 - share)));

/** The four series and their tints for one theme's accent and background. */
export function deriveScale(
  accent: Rgb,
  bg: Rgb,
  theme: Theme,
): { series: string[]; tints: string[] } {
  const [lightness, chroma, hue] = toOklch(accent);
  const series = TURNS.map((turn) =>
    clearOf([lightness, chroma, (hue + turn) % 360], bg),
  );
  return {
    series: series.map(toHex),
    tints: series.map((colour) => toHex(mix(colour, bg, TINT_SHARE[theme]))),
  };
}

function block(selector: string, scale: { series: string[]; tints: string[] }): string {
  const lines = [
    ...SERIES.map((name, i) => `  ${name}: ${scale.series[i]};`),
    ...TINTS.map((name, i) => `  ${name}: ${scale.tints[i]};`),
  ];
  return `${selector} {\n${lines.join('\n')}\n}\n`;
}

/** The scale's rule for one theme, or `null` when that theme keeps the parent's. */
function themeBlock(
  props: Record<Theme, Map<string, string>>,
  theme: Theme,
  selector: string,
): string | null {
  const accent = parseHex(resolve(props, theme, '--color-accent'));
  const bg = parseHex(resolve(props, theme, '--color-bg'));
  if (accent === null || bg === null || toOklch(accent)[1] < GREY_CHROMA) return null;
  return block(selector, deriveScale(accent, bg, theme));
}

/**
 * The stylesheet giving `tokensCss`'s repository a chart scale of its own, or
 * `null` when it defines one already or neither theme can be derived.
 */
export function chartScaleCss(tokensCss: string): string | null {
  const props = customProperties(tokensCss);
  const defined = [...props.light.keys(), ...props.dark.keys()];
  if (defined.some((name) => name.startsWith('--color-chart'))) return null;
  const blocks = [
    themeBlock(props, 'light', ":root:not([data-theme='dark'])"),
    themeBlock(props, 'dark', "[data-theme='dark']"),
  ].filter((rule) => rule !== null);
  if (blocks.length === 0) return null;
  return `/* Derived by census from this repository's accent (apps/census/lib/chart-scale.ts). */\n${blocks.join('\n')}`;
}
