// @ts-check
//
// The pure half of tiles-from-dom: pairs a story's light and dark drawing operations,
// gives every colour a palette slot, and writes one tile as an SVG Pen can paste.
//
// Each step has its own module in svg/; this file only names what they export, so an
// importer never needs to know which one holds it.
export { element } from './svg/element.mjs';
export { opKey, pairThemes } from './svg/pair-themes.mjs';
export { readSentinel, sentinel } from './svg/sentinels.mjs';
export { createTables, hex } from './svg/tables.mjs';
export { lightPreview, renderTile, UNDRAWN } from './svg/tile.mjs';
