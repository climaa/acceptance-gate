// The board files against what was exported from them: a PNG each, a tile map that
// lists what the board draws, and nothing git does not hold.

/** A board's PNG, by name. Anything else in exports/ is derived from the boards
 *  by another script and is not this check's to hold to a sidecar. */
export const BOARD_PNG = /^(\d\d-[a-z0-9-]+|x-[a-z0-9-]+)\.png$/;

/**
 * Every board file against its exports: each `designs/<stem>.pen` is one board, so
 * each has a `<stem>.png`, and each PNG a board file it was exported from.
 *
 * @param {readonly string[]} penStems  Stems of the board files in designs/.
 * @param {readonly string[]} pngStems  Stems of the PNGs in designs/exports/.
 * @returns {string[]}
 */
export function fileProblems(penStems, pngStems) {
  const pens = new Set(penStems);
  const pngs = new Set(pngStems);

  return [
    ...penStems
      .filter((stem) => !pngs.has(stem))
      .map((stem) => `designs/${stem}.pen has no export: export the board`),
    ...pngStems
      .filter((stem) => !pens.has(stem))
      .map(
        (stem) => `exports/${stem}.png has no designs/${stem}.pen it was exported from`,
      ),
  ];
}

/**
 * A tier board's drawing against its tile map. The map is what the console crops
 * by; a tile drawn since the last export, or one deleted since, makes it lie.
 *
 * @param {string} stem
 * @param {readonly string[]} drawn  Tile names in designs/<stem>.pen.
 * @param {readonly string[]} exported  Tile names in exports/<stem>.tiles.json.
 * @returns {string[]}
 */
export function syncProblems(stem, drawn, exported) {
  const inMap = new Set(exported);
  const onBoard = new Set(drawn);

  return [
    ...drawn
      .filter((name) => !inMap.has(name))
      .map(
        (name) =>
          `${stem}.pen draws ${name}, which ${stem}.tiles.json lacks: export ${stem}.pen again`,
      ),
    ...exported
      .filter((name) => !onBoard.has(name))
      .map(
        (name) =>
          `${stem}.tiles.json has ${name}, which ${stem}.pen no longer draws: export ${stem}.pen again`,
      ),
  ];
}

/** The exports git does not hold as they are on disk: refused, for the same cache
 *  reason as an untracked board. */
export const exportProblems = ({ deleted, untracked }) => [
  ...deleted.map(
    (name) =>
      `designs/exports/${name} is deleted but still tracked: \`git rm\` it or restore it`,
  ),
  ...untracked.map(
    (name) =>
      `designs/exports/${name} is not tracked: \`git add\` it or delete it; ` +
      `an untracked export is never checked, and the cache cannot tell it apart`,
  ),
];
