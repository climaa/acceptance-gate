/**
 * Colour maths for the token contract: a literal read, laid over its ground, and rated
 * against another by WCAG's ratio.
 */
export type Rgba = { r: number; g: number; b: number; a: number };

const HEX = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
const RGB_FUNCTION = /^rgba?\(([^)]+)\)$/i;

const fromHex = (digits: string): Rgba => {
  const full = digits.length <= 4 ? [...digits].map((d) => d + d).join('') : digits;
  const channel = (index: number) => parseInt(full.slice(index * 2, index * 2 + 2), 16);
  const a = full.length === 8 ? channel(3) / 255 : 1;
  return { r: channel(0), g: channel(1), b: channel(2), a };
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

export const parseColour = (value: string): Rgba => {
  const [, digits] = HEX.exec(value) ?? [];
  if (digits !== undefined) return fromHex(digits);

  const [, args] = RGB_FUNCTION.exec(value) ?? [];
  if (args !== undefined) return fromRgbFunction(args);

  throw new Error(`not a colour literal: ${value}`);
};

/** Source-over composite of a (possibly translucent) colour on an opaque ground. */
export const flatten = (colour: Rgba, ground: Rgba): Rgba => ({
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
export const contrastRatio = (front: Rgba, back: Rgba): number => {
  const frontLuminance = luminance(front);
  const backLuminance = luminance(back);
  return (
    (Math.max(frontLuminance, backLuminance) + 0.05) /
    (Math.min(frontLuminance, backLuminance) + 0.05)
  );
};

// Every CSS named colour except `transparent`, which is an absence rather than a
// palette value, as `none` and `inherit` are, neither of them a colour keyword at all.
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

/** A role may be named after a colour (`--color-wash-rose`) without stating one. */
const CUSTOM_PROPERTY_NAME = /--[\w-]+/g;

/** The colour a value states for itself, or undefined when every one comes from a role. */
export const colourLiteralIn = (value: string): string | undefined => {
  const [syntax] = COLOUR_SYNTAX.exec(value) ?? [];
  if (syntax !== undefined) return syntax;

  return value
    .replace(CUSTOM_PROPERTY_NAME, '')
    .toLowerCase()
    .split(/[^a-z]+/)
    .find((word) => NAMED_COLOURS.has(word));
};
