/** `word`, or its plural when there is not exactly one: `route`, `routes`. */
export const plural = (n: number, one: string, many = `${one}s`) =>
  n === 1 ? one : many;

/** The number and its word: `1 route`, `3 routes`. */
export const counted = (n: number, one: string, many?: string) =>
  `${n} ${plural(n, one, many)}`;

/** The first letter in upper case, the rest as written. */
export const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
