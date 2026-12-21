// @ts-check
//
// The shapes every step of the SVG writer shares. Types only: nothing here runs.

/** @typedef {[number, number, number, number]} Rgba */
/** @typedef {{ t: string, c: Rgba | null, x?: number, y?: number, w?: number, h?: number,
 *   rx?: number, ry?: number, rad?: number, sw?: number, d?: string, s?: string,
 *   ff?: string, fs?: number, fw?: string, it?: boolean, ls?: number, cap?: string,
 *   join?: string, src?: string, img?: string }} Op */
/** @typedef {{ op: Op, light: Rgba | null, dark: Rgba | null, flag: 0 | 1 | 2 }} Pair */
