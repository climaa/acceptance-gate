// The join between the tier boards' tiles and the variants Storybook plans: one tile
// per variant, on its own tier's board.
import {
  APPS,
  LOCALES,
  appOf,
  parseVariantKey,
  variantKey,
} from '../../packages/visual-diff/src/policy.mjs';
import {
  planCaptures,
  readIndex,
} from '../../packages/visual-diff/src/storybook-index.mjs';

/** The board each tier's tiles live on. A board that outgrows one export pages
 *  as `<stem>-1`, `<stem>-2`, … and is still that board. */
export const TIER_BOARDS = {
  atoms: '01-atoms',
  molecules: '02-molecules',
  organisms: '03-organisms',
  templates: '04-templates',
  // A child whose differ captures its app's pages as a `screens` tier.
  screens: '05-screens',
};

const PAGE_SUFFIX = /-\d+$/;

/** A project whose `screens` tier spans more than one app tiles each app's screens
 *  on `05-screens-<app>`, paged as `05-screens-<app>-1`, … (designs/STANDARD.md, "One
 *  app's screens"). Only the apps the policy names are joined: an app whose screens
 *  are drawn before the app is wired into the policy keeps its board unjoined. */
const APP_SCREENS = new Set(APPS.map((app) => `${TIER_BOARDS.screens}-${app}`));
const TIER_STEMS = new Set([...Object.values(TIER_BOARDS), ...APP_SCREENS]);

/** The tier board a stem belongs to, or null for a board that is never joined. */
export const tierBoardOf = (stem) => {
  const board = stem.replace(PAGE_SUFFIX, '');
  return TIER_STEMS.has(board) ? board : null;
};

/** The board a variant's tile belongs on: a screen's own app's screens board when
 *  the project draws one, else its tier's board. */
const homeOf = (variant, boards) => {
  const own =
    variant.tier === 'screens' ? `${TIER_BOARDS.screens}-${appOf(variant.id)}` : null;
  return own !== null && boards.has(own) ? own : TIER_BOARDS[variant.tier];
};

/** A variant as a reader names it in a failure: the story, then where it is. */
const named = ({ id, viewport, theme }) => `${id} (${viewport}, ${theme})`;

/**
 * Every way the tier boards' tiles and the planned variants fail to join, one
 * sentence each, naming the story and the board.
 *
 * A child project lists in `designs/shared-stories.json` the stories it shares
 * with acceptance-gate. Those are drawn on the parent's boards, never the
 * child's (its boards are product-only), so a shared story needs no tile here.
 *
 * A project whose boards were drawn before its stories were written lists those
 * stories in `designs/drawn-ahead-stories.json`: their tiles may stand before
 * Storybook plans them. The list only shrinks. A story is struck off once
 * Storybook plans it, and an entry no board draws any more is stale.
 *
 * The reverse, stories written before their tiles are drawn, are listed in
 * `designs/undrawn-stories.json`: Storybook plans them and no tile is asked of
 * them yet. That list only shrinks too. A story is struck off once a board
 * draws it, and an entry Storybook no longer plans is stale.
 *
 * @param {Record<string, readonly string[]>} tileNames  Tile names by board stem.
 * @param {readonly string[]} planned  Every planned variant key.
 * @param {readonly string[]} [shared]  Story ids drawn in the parent instead.
 * @param {readonly string[]} [drawnAhead]  Story ids drawn before they are written.
 * @param {readonly string[]} [undrawn]  Story ids written before they are drawn.
 * @returns {string[]}
 */
export function joinProblems(
  tileNames,
  planned,
  shared = [],
  drawnAhead = [],
  undrawn = [],
) {
  const aheadIds = new Set(drawnAhead);
  const undrawnIds = new Set(undrawn);
  const tiled = tiledKeys(planned);
  const plannedKeys = new Set(tiled);
  const boards = new Set(Object.keys(tileNames).map(tierBoardOf).filter(Boolean));
  const drawnOn = new Map();

  const problems = [];
  for (const [stem, names] of Object.entries(tileNames)) {
    const board = tierBoardOf(stem);
    if (!board) continue;
    for (const name of names) {
      const variant = parseVariantKey(name);
      problems.push(
        ...tileProblems({
          stem,
          board,
          name,
          variant,
          boards,
          plannedKeys,
          aheadIds,
          drawnOn,
        }),
      );
      if (variant) drawnOn.set(name, stem);
    }
  }

  const askedNoTile = new Set([...shared, ...undrawnIds]);
  const plannedIds = new Set(tiled.map((key) => parseVariantKey(key)?.id));
  const drawnIds = new Set([...drawnOn.keys()].map((key) => parseVariantKey(key)?.id));
  return [
    ...problems,
    ...missingTileProblems(tiled, drawnOn, askedNoTile, boards),
    ...drawnAheadProblems(aheadIds, plannedIds, drawnIds),
    ...undrawnProblems(undrawnIds, plannedIds, drawnIds),
  ];
}

/** Every way one tile on a tier board fails to join, given the tiles drawn before it. */
function tileProblems({
  stem,
  board,
  name,
  variant,
  boards,
  plannedKeys,
  aheadIds,
  drawnOn,
}) {
  if (!variant) {
    return [
      `${stem} has a tile named "${name}", which is not a variant key: name it tier__viewport__theme__storyId, or move it off the tier board`,
    ];
  }
  const problems = [];
  const home = homeOf(variant, boards);
  if (home !== board) {
    problems.push(`${stem} draws ${named(variant)}, whose tier board is ${home}`);
  }
  if (!plannedKeys.has(name) && !aheadIds.has(variant.id)) {
    problems.push(
      `${stem} draws ${named(variant)}, a variant Storybook does not plan: delete the tile with the story, or rename it with the story`,
    );
  }
  if (drawnOn.has(name)) {
    problems.push(
      `${named(variant)} is drawn twice, on ${drawnOn.get(name)} and ${stem}`,
    );
  }
  return problems;
}

/** Every planned variant no tier board draws, but for the stories asked no tile. */
function missingTileProblems(planned, drawnOn, askedNoTile, boards) {
  return planned
    .filter((key) => !drawnOn.has(key))
    .map(parseVariantKey)
    .filter((variant) => variant && !askedNoTile.has(variant.id))
    .map(
      (variant) =>
        `${named(variant)} has no tile on ${homeOf(variant, boards)}: a new story ships with its tile (designs/STANDARD.md)`,
    );
}

/** Every drawn-ahead story that is written now, or that no tier board draws. */
function drawnAheadProblems(aheadIds, plannedIds, drawnIds) {
  return [...aheadIds].flatMap((id) => {
    if (plannedIds.has(id)) {
      return [`${id} is written now: strike it off designs/drawn-ahead-stories.json`];
    }
    if (!drawnIds.has(id)) {
      return [
        `designs/drawn-ahead-stories.json lists ${id}, which no tier board draws: strike it off`,
      ];
    }
    return [];
  });
}

/** Every undrawn story that a tier board draws now, or that Storybook does not plan. */
function undrawnProblems(undrawnIds, plannedIds, drawnIds) {
  return [...undrawnIds].flatMap((id) => {
    if (drawnIds.has(id)) {
      return [`${id} is drawn now: strike it off designs/undrawn-stories.json`];
    }
    if (!plannedIds.has(id)) {
      return [
        `designs/undrawn-stories.json lists ${id}, which Storybook does not plan: strike it off`,
      ];
    }
    return [];
  });
}

/**
 * Every variant the Storybook builds plan, read as the differ reads them: the first
 * build must list stories, and a later one may list none yet. A story id two builds
 * both list is refused, by `planCaptures`.
 *
 * @param {readonly string[]} indexTexts  Each build's `index.json`, in
 *   `PATHS.storybookStatics` order.
 */
export function plannedVariants(indexTexts) {
  const entries = indexTexts.flatMap((text, at) =>
    readIndex(text, undefined, { allowEmpty: at > 0 }),
  );

  return planCaptures(entries).variants;
}

/** The keys a board draws a tile for. A tile is named with four parts and drawn in the
 *  first of `LOCALES`: that variant of a story listed for the locale axis joins the
 *  four-part tile, and the other locales have none.
 *  @param {readonly string[]} planned
 *  @returns {string[]} */
function tiledKeys(planned) {
  return planned.flatMap((key) => {
    const variant = parseVariantKey(key);
    if (variant?.locale === undefined) return [key];

    return variant.locale === LOCALES[0]
      ? [variantKey({ ...variant, locale: undefined })]
      : [];
  });
}
