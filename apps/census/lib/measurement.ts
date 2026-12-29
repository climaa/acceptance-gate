/**
 * The measurement and history files, as data. `pnpm census:measure` writes both,
 * the pages read both, and neither is ever typed by hand, so this module is the
 * one place their shape is stated. A breaking change bumps `schema`.
 *
 * Shape only. The rules that relate one field to another (a percentage that has
 * to recompute, a gap that has to name a workspace that exists) live in
 * `validate.ts`, which runs these schemas first.
 *
 * Imports between `lib/` modules carry their `.ts` extension: the measure step is
 * a plain `node` script and loads `lib/` through Node's type stripping, with no
 * build. Nothing here may use syntax type stripping cannot erase.
 */
import { z } from 'zod';

/** The four things a measurement covers (CONTEXT.md, _dimension_). */
export const DIMENSIONS = ['code', 'visual', 'acceptance', 'health'] as const;
export type Dimension = (typeof DIMENSIONS)[number];

/** The three groups a workspace belongs to (CONTEXT.md, _category_). */
export const CATEGORIES = ['packages', 'apps', 'scripts'] as const;
export type Category = (typeof CATEGORIES)[number];

/** What every measurement files (lib/gaps.ts). */
const CENSUS_GAP_KINDS = [
  'unmeasured-workspace',
  'uncovered-file',
  'component-incomplete',
  'story-missing',
  'route-state-missing',
  'app-unvisited',
  'board-incomplete',
] as const;

/** What only a measurement with a level files: Health's findings and a missing suite. */
export const AUDIT_GAP_KINDS = [
  'over-ceiling',
  'dead-file',
  'unused-dependency',
  'duplicate-block',
  'cycle',
  'acceptance-missing',
] as const;

// Appended, never inserted: a gap's id starts with its kind, and the measure
// step prints the counts in this order.
export const GAP_KINDS = [
  ...CENSUS_GAP_KINDS,
  ...AUDIT_GAP_KINDS,
  'tile-mismatch',
  'layout-shift',
  'metadata-missing',
  'metadata-base-missing',
  'slow-paint',
  'scenario-not-run',
  'route-unvisited',
] as const;
export type GapKind = (typeof GAP_KINDS)[number];

const count = z.number().int().nonnegative();
/** 0–100 with at most one decimal: what the pages print, so nothing rounds twice. */
const percent = z
  .number()
  .min(0)
  .max(100)
  .refine((n) => Number.isInteger(n * 10), 'at most one decimal');
const commit = z.string().regex(/^[0-9a-f]{40}$/, 'a 40-hex commit');
const isoDate = z.iso.datetime();
/** Repo- or workspace-relative POSIX: never absolute, never a backslash, never `..`. */
const relativePath = z
  .string()
  .min(1)
  .refine(
    (p) => !p.startsWith('/') && !p.includes('\\') && !p.split('/').includes('..'),
    'a relative POSIX path',
  );

const lineCount = z.object({ covered: count, total: count, pct: percent });
const stateCount = z.object({ own: count, inherited: count, none: count });

const fileValue = z.object({
  path: relativePath,
  group: z.string().min(1).optional(),
  lines: lineCount,
  maintainability: z.number().optional(),
  crap: z.number().nonnegative().optional(),
  /**
   * A child process its tests ran loaded it, so the zero covered lines vitest
   * measured are not a missing test. Only ever written on a file with none
   * covered; optional, so a measurement written before it existed still parses.
   */
  testedAsProcess: z.literal(true).optional(),
});

const reasoned = <D extends Dimension>(dimension: D) => [
  z.object({
    dimension: z.literal(dimension),
    state: z.literal('unmeasured'),
    reason: z.string().min(1),
  }),
  z.object({
    dimension: z.literal(dimension),
    state: z.literal('not-applicable'),
    reason: z.string().min(1),
  }),
];

/**
 * One thing the Visual dimension judges, by name: a `packages/ui` component or an
 * app's screen story. `story` is the one its links open; `board` the design board
 * its tile is on, when it has one. Optional on the value, since a measurement
 * written before the list was recorded has none.
 */
const inventoryItem = z.object({
  name: z.string().min(1),
  tier: z.string().min(1),
  story: z.string().min(1).optional(),
  tiled: z.boolean(),
  board: z.string().min(1).optional(),
  baselined: z.boolean(),
  /** The Storybook docs entry id (`<component id>--docs`), when the built index has one. */
  docs: z.string().min(1).optional(),
  /** The variant key of one baselined screenshot of `story`, desktop and light first. */
  shot: z.string().min(1).optional(),
});

const codeValue = z.discriminatedUnion('state', [
  z.object({
    dimension: z.literal('code'),
    state: z.literal('measured'),
    lines: lineCount,
    floor: percent.optional(),
    staticReachPct: percent,
    files: z.array(fileValue),
  }),
  ...reasoned('code'),
]);

/**
 * One design board a workspace owns, checked against what its export and the
 * console need: the PNG and its `.json` scale, the tile map when the board is
 * tiled, its place in the console's lists and, on a screens board, a screen story
 * behind every tile. `null` where a check does not apply to the board's kind.
 */
const boardRow = z.object({
  stem: z.string().min(1),
  png: z.boolean(),
  json: z.boolean(),
  tiles: z.boolean().nullable(),
  console: z.boolean().nullable(),
  screens: z.boolean().nullable(),
});

/**
 * How far one baselined screenshot sits from its tile (packages/visual-diff/src/tile.mjs):
 * 0 when the two put ink in the same places, 100 when they share none. A tile is
 * reference, never a side of a comparison, so this is a distance, not a verdict;
 * `sizeDelta` (`tile → screenshot`) when the two are not the same size.
 */
const tileDistance = z.object({
  key: z.string().min(1),
  board: z.string().min(1),
  distance: percent,
  sizeDelta: z.string().min(1).optional(),
});

/** Three decimals, enforced: the recorded value is the one that is judged, so it is rounded once. */
const shift = z
  .number()
  .nonnegative()
  .refine((v) => Math.round(v * 1000) / 1000 === v, 'at most three decimals');

/** Whole milliseconds. */
const milliseconds = z.number().int().nonnegative();

/**
 * How long an address's largest element took to paint (CONTEXT.md, _largest paint_), in
 * a load of its own with nothing held; `largest` is that element at the slower viewport.
 */
const paint = z.discriminatedUnion('state', [
  z.object({
    state: z.literal('measured'),
    mobile: milliseconds,
    desktop: milliseconds,
    largest: z.string().min(1).optional(),
  }),
  z.object({ state: z.literal('unmeasured'), reason: z.string().min(1) }),
]);

/**
 * One address on one side, by its path; `moved` is the element that moved, not what
 * pushed it. `paint` is absent where the clean load was not made: a skipped address, or
 * a measurement written before it was read.
 */
const measuredUrl = z.object({
  state: z.literal('measured'),
  url: z.string().min(1),
  mobile: shift,
  desktop: shift,
  moved: z.string().min(1).optional(),
  paint: paint.optional(),
});
const unmeasuredUrl = z.object({
  state: z.literal('unmeasured'),
  url: z.string().min(1),
  reason: z.string().min(1),
  paint: paint.optional(),
});
/** `absent` is a stated fact: that side does not have the address. */
const shiftUrl = z.discriminatedUnion('state', [
  measuredUrl,
  unmeasuredUrl,
  z.object({ state: z.literal('absent'), url: z.string().min(1) }),
]);

const shiftRoute = z.discriminatedUnion('state', [
  z.object({
    state: z.literal('asked'),
    route: z.string().min(1),
    urls: z.array(shiftUrl).min(1),
  }),
  /** A parameterised route nothing lists an address of. */
  z.object({
    state: z.literal('not-asked'),
    route: z.string().min(1),
    reason: z.string().min(1),
  }),
]);

export const shiftSideSchema = z.discriminatedUnion('state', [
  z.object({
    state: z.literal('measured'),
    routes: z.array(shiftRoute),
    /** The addresses no known route answers, each with its figures or its reason. */
    unmatched: z.array(z.discriminatedUnion('state', [measuredUrl, unmeasuredUrl])),
  }),
  z.object({ state: z.literal('unmeasured'), reason: z.string().min(1) }),
]);

/** Whether the checkout has code the published commit does not. */
const unreleased = z.discriminatedUnion('state', [
  z.object({ state: z.literal('none') }),
  z.object({ state: z.literal('some') }),
  z.object({ state: z.literal('unknown'), reason: z.string().min(1) }),
]);

/**
 * How much an app's pages move while their responses arrive late (CONTEXT.md,
 * _layout shift_), as each side read it. What the two come to, per address and per
 * route, is worked out by `layout-shift.ts` and never stored: a copy could disagree.
 */
const layoutShift = z.object({
  /** Absent: the app states no published address. */
  production: z
    .object({
      url: z.string().min(1),
      version: z.string().min(1).optional(),
      commit: z.string().min(1).optional(),
      unreleased,
      /**
       * When `result` was read, and what it was read with. A run reads it again only
       * when that, or the published commit, is another, or a week later
       * (scripts/layout-shift/reuse.mjs).
       */
      read: z.object({ at: z.iso.datetime(), key: z.string().min(1) }).optional(),
      result: shiftSideSchema,
    })
    .optional(),
  /** Absent: not run, since nothing is unreleased. */
  local: shiftSideSchema.optional(),
  /** The addresses whose gap was open and that have not been measured since. */
  unconfirmed: z.array(z.object({ route: z.string().min(1), url: z.string().min(1) })),
  /** Route → a note that it is already being worked on. It closes nothing. */
  worked: z.record(z.string().min(1), z.string().min(1)).optional(),
});

/** A line of source that may make a page move: a risk read in the code, not a reading. */
const mayShiftRow = z.object({
  /** Relative to the workspace. */
  file: z.string().min(1),
  line: z.number().int().positive(),
  cause: z.enum(['image-without-size', 'suspense-without-fallback']),
});

/** Where one route takes its metadata from; `from`, the nearest layout that states some. */
const routeMetadata = z.discriminatedUnion('source', [
  z.object({ route: z.string().min(1), source: z.literal('own') }),
  z.object({
    route: z.string().min(1),
    source: z.literal('inherited'),
    /** Relative to the workspace: `app/[locale]/layout.tsx`. */
    from: relativePath,
  }),
  z.object({ route: z.string().min(1), source: z.literal('none') }),
]);

/** An App Router app's metadata, as its files state it (`collect/page-metadata.ts`). */
const pageMetadata = z.object({
  /** Whether a layout sets it, so that a relative image address resolves. */
  metadataBase: z.boolean(),
  /** The outermost layout, where `metadataBase` belongs, relative to the workspace. */
  layout: relativePath,
  routes: z.array(routeMetadata).min(1),
});

/** A router's route counts where it has no loading file. */
const errorRoutes = z.object({ total: count, error: stateCount, notFound: stateCount });

const visualValue = z.discriminatedUnion('state', [
  z.object({
    dimension: z.literal('visual'),
    state: z.literal('measured'),
    components: z.object({
      total: count,
      storied: count,
      tiled: count,
      baselined: count,
      /** Tiled and baselined, with no story carrying a tile-mismatch gap. */
      matched: count.optional(),
    }),
    /**
     * The components without a story that its repository declares so on purpose
     * (`FeatureMap.noStory`): never a gap. Absent when there is none, and in a
     * measurement written before they were recorded.
     */
    noStory: z
      .array(
        z.object({ component: z.string().min(1), reason: z.string().min(1).optional() }),
      )
      .optional(),
    screens: z
      .object({
        stories: count,
        tiled: count,
        baselined: count,
        matched: count.optional(),
      })
      .optional(),
    routes: z
      .object({
        total: count,
        loading: stateCount,
        error: stateCount,
        notFound: stateCount,
      })
      .optional(),
    /** A Pages Router app's routes: no loading file, error and not-found from the root. */
    pagesRoutes: errorRoutes.optional(),
    /** An Expo Router app's screens: no loading file. */
    expoRoutes: errorRoutes.optional(),
    /** A single-page app, by its build: screens declared in code, so no route is read. */
    spa: z.enum(['vite', 'cra']).optional(),
    inventory: z.array(inventoryItem).optional(),
    boards: z.array(boardRow).optional(),
    /** Every baselined variant of the workspace's stories with a tile, farthest first. */
    tileDistances: z.array(tileDistance).optional(),
    /** Absent: the app has no serve entry, or the stage did not run. */
    layoutShift: layoutShift.optional(),
    /** `[]`: looked and found none. Absent: written before it was looked for. */
    mayShift: z.array(mayShiftRow).optional(),
    /** Absent: no App Router route that draws, or written before it was read. */
    pageMetadata: pageMetadata.optional(),
  }),
  ...reasoned('visual'),
]);

/** Which of an app's routes some acceptance scenario opens (lib/collect/route-visits.ts). */
const routeVisits = z.discriminatedUnion('state', [
  z.object({
    state: z.literal('measured'),
    visited: z.array(z.string().startsWith('/')),
    unvisited: z.array(z.string().startsWith('/')),
  }),
  z.object({ state: z.literal('unmeasured'), reason: z.string().min(1) }),
]);
export type RouteVisits = z.infer<typeof routeVisits>;

const acceptanceValue = z.discriminatedUnion('state', [
  z.object({
    dimension: z.literal('acceptance'),
    state: z.literal('measured'),
    scenarios: count,
    features: z.array(z.string().min(1)),
    /** Scenarios written in a feature that visits this app and run by no lane, by file. */
    notRun: z
      .array(
        z.object({
          file: z.string().min(1),
          scenarios: z.array(z.string().min(1)).min(1),
        }),
      )
      .optional(),
    /** Absent: the app has no route read, or the suite was not run for them. */
    routes: routeVisits.optional(),
  }),
  ...reasoned('acceptance'),
]);

const penalties = z.array(
  z.object({ name: z.string().min(1), points: z.number().nonnegative() }),
);

const healthValue = z.discriminatedUnion('state', [
  z.object({
    dimension: z.literal('health'),
    state: z.literal('measured'),
    // Optional: fallow's 0–100 has no Python equivalent, so a Python workspace has neither.
    score: percent.optional(),
    grade: z.enum(['A', 'B', 'C', 'D', 'F']).optional(),
    overCeiling: count,
    deadFiles: count,
    deadExports: count,
    refactorTargets: count,
    // Optional: measurements written before these were recorded have none.
    penalties: penalties.optional(),
  }),
  ...reasoned('health'),
]);

const workspace = z.object({
  name: z.string().min(1),
  path: relativePath,
  category: z.enum(CATEGORIES),
  // Every key, always: a missing dimension is a fault, never "not applicable".
  dimensions: z.object({
    code: codeValue,
    visual: visualValue,
    acceptance: acceptanceValue,
    health: healthValue,
  }),
});

/** An export or a type nothing imports. Neither flag: its own use could not be read. */
const deadExport = z.object({
  path: relativePath,
  name: z.string().min(1),
  line: z.number().int().nonnegative(),
  /** Whether its own file still uses it, which leaves only the `export` to remove. */
  usedInFile: z.boolean().optional(),
  /** A line that passes on another module's export, and declares nothing. */
  reExport: z.boolean().optional(),
});

/** The dead code by path, with what tells its severity (lib/collect/dead-code.ts). */
const deadCode = z.object({
  files: z.array(
    z.object({
      path: relativePath,
      /** Every file of its kind in its folder is unused: a glob probably loads them. */
      wholeFolder: z.boolean().optional(),
      /** The first tracked file that imports it, itself unused, or that spells its name. */
      namedIn: relativePath.optional(),
    }),
  ),
  exports: z.array(deadExport),
  types: z.array(deadExport),
  unlistedDeps: z.array(
    z.object({
      name: z.string().min(1),
      importedFrom: z.array(
        z.object({ path: relativePath, line: z.number().int().nonnegative() }),
      ),
    }),
  ),
  cycles: z.array(z.object({ files: z.array(relativePath).min(1) })),
});

const line = z.number().int().nonnegative();
const place = z.object({ path: relativePath, line });
/** fallow asks to verify it before changing it: probably on purpose. */
const verify = z.boolean().optional();

/** The styling findings by path, with what tells their priority (lib/collect/styling.ts). */
const stylingFindings = z.object({
  tokenDrift: z.array(
    place.extend({
      /** The declaration: `font-size: 0.875em`. */
      value: z.string().min(1),
      token: z.object({ name: z.string().min(1), value: z.string() }).optional(),
      verify,
    }),
  ),
  duplicateBlocks: z.array(
    z.object({ declarations: count, places: z.array(place).min(1), verify }),
  ),
  complexSelectors: z.array(place.extend({ complexity: count, verify })),
  important: z.array(
    place.extend({
      properties: z.array(z.string().min(1)).min(1),
      /** Its rule turns motion off for readers who ask for it. */
      reducedMotion: z.boolean().optional(),
      verify,
    }),
  ),
  unusedClasses: z.array(
    place.extend({
      name: z.string().min(1),
      /** The first tracked file that builds the start of its name. */
      builtIn: relativePath.optional(),
    }),
  ),
});

/**
 * The repository's Health. fallow measures every field of it; a repository with no
 * JavaScript or TypeScript is measured by the Python tools alone
 * (lib/collect/python-health.ts), which have no score, duplication, function
 * profiles, CRAP, types, unlisted dependencies or cycles to give, so those are
 * optional and absent there rather than written as zeros.
 */
const repositoryHealth = z.object({
  score: percent.optional(),
  grade: z.string().min(1).optional(),
  penalties,
  dead: z.object({
    files: count,
    exports: count,
    types: count.optional(),
    unlistedDeps: count.optional(),
    cycles: count.optional(),
    // Optional: measurements written before these were recorded have none.
    totalFiles: count.optional(),
    totalExports: count.optional(),
    boundaries: z.boolean().optional(),
  }),
  // Optional: measurements written before the paths were kept have only the counts.
  deadCode: deadCode.optional(),
  duplication: z
    .object({
      semanticPct: percent,
      mildPct: percent,
      lines: count,
      groups: count,
    })
    .optional(),
  styling: z
    .object({
      score: percent,
      grade: z.string().min(1),
      tokenDrift: count,
      duplicateBlocks: count,
      complexSelectors: count,
      important: count,
      // Optional: measurements written before these were recorded have none.
      unusedClasses: count.optional(),
      penalties: penalties.optional(),
      findings: stylingFindings.optional(),
    })
    .optional(),
  hotspots: z.array(
    z.object({ path: relativePath, churn: count, complexity: z.number().nonnegative() }),
  ),
  refactorTargets: z.array(
    z.object({
      path: relativePath,
      priority: z.number(),
      effort: z.string().min(1),
      // Optional: measurements written before this was recorded have none.
      recommendation: z.string().min(1).optional(),
    }),
  ),
  /**
   * The hidden couplings left out of `refactorTargets` because someone explained
   * them (`accepted-couplings.ts`). Absent when there is none, and in a measurement
   * written before they were recorded.
   */
  acceptedCouplings: z
    .array(
      z.object({
        paths: z.tuple([relativePath, relativePath]),
        reason: z.string().min(1),
      }),
    )
    .optional(),
  profiles: z
    .object({
      unitSize: z.array(percent).length(4),
      interfacing: z.array(percent).length(4),
    })
    .optional(),
  crapOver30: count.optional(),
  crapSource: z.enum(['estimated', 'measured']).optional(),
});

const gap = z.object({
  id: z.string().min(1),
  // Health only in an audit: elsewhere a Health value is shown, never a gap.
  dimension: z.enum(DIMENSIONS),
  workspace: z.string().min(1),
  kind: z.enum(GAP_KINDS),
  subject: z.string().min(1),
  title: z
    .string()
    .min(1)
    .refine((t) => !t.includes('\n'), 'one line'),
});

export const measurementSchema = z.object({
  schema: z.literal(1),
  repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/, 'owner/name'),
  commit,
  measuredAt: isoDate,
  tools: z.record(z.string(), z.string()),
  /**
   * `unit` is every vitest case, as it has been since schema 1. `vitest` splits
   * those cases into unit and integration tests (`lib/collect/test-kinds.ts`);
   * it is absent from a measurement taken before the split, and from one whose
   * suites did not run.
   */
  pyramid: z.object({
    unit: count,
    visual: count,
    acceptance: count,
    vitest: z.object({ unit: count, integration: count }).optional(),
  }),
  health: repositoryHealth,
  workspaces: z.array(workspace).min(1),
  /**
   * The core packages and folders this repository keeps a copy of and leaves to its parent to
   * measure (`core-packages.ts`). Absent when it leaves none.
   */
  leftOut: z
    .array(z.object({ name: z.string().min(1), path: relativePath }))
    .min(1)
    .optional(),
  gaps: z.array(gap),
  /**
   * The audit level it was measured at (CONTEXT.md, _level_), and for a
   * repository this one does not own, what its discovery said it was. Optional:
   * a measurement written before levels has neither, and was level 4.
   */
  level: z.number().int().min(1).max(4).optional(),
  audit: z
    .object({
      repo: z.string().nullable(),
      commit,
      missing: z.array(z.object({ field: z.string().min(1), why: z.string().min(1) })),
      /** The generated source set aside from its gaps (lib/collect/generated.ts). */
      generated: z.object({ files: count, lines: count }).optional(),
    })
    .optional(),
});

const historyPoint = z.object({
  commit,
  measuredAt: isoDate,
  dimensions: z.object({
    code: percent.nullable(),
    visual: percent.nullable(),
    acceptance: percent.nullable(),
    health: percent.nullable(),
  }),
  /**
   * The Health figures. Named for fallow, which measured every one until Python:
   * a Python-only repository has no score, grade, duplication or CRAP, only the
   * functions over the ceiling and the dead files.
   */
  fallow: z.object({
    score: percent.optional(),
    grade: z.string().min(1).optional(),
    dupPct: percent.optional(),
    crapOver: count.optional(),
    overCeiling: count,
    // Optional: points written before the count was recorded have none.
    deadFiles: count.optional(),
  }),
});

export const historySchema = z.object({
  schema: z.literal(1),
  points: z.array(historyPoint),
});

export type Measurement = z.infer<typeof measurementSchema>;
export type Workspace = z.infer<typeof workspace>;
export type DimensionValue = Workspace['dimensions'][Dimension];
export type FileValue = z.infer<typeof fileValue>;
export type InventoryItem = z.infer<typeof inventoryItem>;
export type BoardRow = z.infer<typeof boardRow>;
export type TileDistance = z.infer<typeof tileDistance>;
export type MeasuredUrl = z.infer<typeof measuredUrl>;
export type UnmeasuredUrl = z.infer<typeof unmeasuredUrl>;
export type ShiftUrl = z.infer<typeof shiftUrl>;
export type Paint = z.infer<typeof paint>;
export type ShiftRoute = z.infer<typeof shiftRoute>;
export type ShiftSide = z.infer<typeof shiftSideSchema>;
export type LayoutShift = z.infer<typeof layoutShift>;
export type MayShiftRow = z.infer<typeof mayShiftRow>;
export type RouteMetadata = z.infer<typeof routeMetadata>;
export type PageMetadata = z.infer<typeof pageMetadata>;
export type DeadCode = z.infer<typeof deadCode>;
export type StylingFindings = z.infer<typeof stylingFindings>;
export type RepositoryHealth = z.infer<typeof repositoryHealth>;
export type Gap = z.infer<typeof gap>;
export type History = z.infer<typeof historySchema>;
export type HistoryPoint = z.infer<typeof historyPoint>;
