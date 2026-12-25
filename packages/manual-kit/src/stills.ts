import {
  calloutNumber,
  stillId,
  type Locale,
  type Product,
  type Theme,
  type TourStep,
} from './product';

/**
 * The stills a product's tours show, as `pnpm manual:stills` wrote them: one
 * committed file per product, `apps/manual/content/stills/<product>.json`,
 * the WebP files themselves under the app's public folder.
 */
export interface StillsManifest {
  schema: 1;
  /** `Product.slug`. */
  product: string;
  /** ISO 8601 UTC. */
  takenAt: string;
  /** 40-hex, the checkout the run was taken from. */
  commit: string;
  /** The world the stills were taken in: `sample` for this repository. */
  world: string;
  tools: { playwright: string; sharp: string };
  stills: Still[];
}

/** A rectangle in CSS px, in the viewport. */
export interface StillBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where a callout's element was measured, by the number it shows. */
export interface StillCallout {
  n: number;
  box: StillBox;
}

/** One tour step's still, in one locale and both themes. */
export interface Still {
  /** `<tour>/<n>`, as `stillId` makes it. */
  id: string;
  locale: Locale;
  /** The address it was taken at. */
  path: string;
  viewport: { width: number; height: number };
  /** Public paths, `/stills/<product>/<tour>/<n>-<theme>.webp`. */
  files: Record<Theme, string>;
  bytes: Record<Theme, number>;
  /** Measured in light. */
  callouts: StillCallout[];
}

/** One thing wrong with a stills manifest, said where it is. A refusal of a
 *  tour step (it has no still) names the tour and step and no still. */
export interface StillRefusal {
  rule:
    | 'product'
    | 'missing'
    | 'orphan'
    | 'duplicate'
    | 'callouts'
    | 'box'
    | 'dark-box'
    | 'viewport'
    | 'budget';
  still?: { id: string; locale: Locale };
  tour?: string;
  step?: number;
  field?: string;
  message: string;
}

/** How far a dark box may sit from its light one: a theme moves colours, not
 *  layout, and a pixel covers sub-pixel rounding. */
const DARK_TOLERANCE_PX = 1;

const THEMES: readonly Theme[] = ['light', 'dark'];

type Found = Pick<StillRefusal, 'rule' | 'field'> & { says: string };

const keyOf = (id: string, locale: Locale): string => `${id}@${locale}`;

const sized = ({ width, height }: { width: number; height: number }): string =>
  `${width} × ${height}`;

const placed = (box: StillBox): string => `${sized(box)} at (${box.x}, ${box.y})`;

interface StepWithStill {
  tour: string;
  index: number;
  step: TourStep;
}

/** Every step that has a still, by still id. */
function stepsWithStills(product: Product): Map<string, StepWithStill> {
  const steps = new Map<string, StepWithStill>();

  for (const tour of product.tours) {
    tour.steps.forEach((step, index) => {
      if (step.path !== undefined)
        steps.set(stillId(tour, index), { tour: tour.slug, index, step });
    });
  }

  return steps;
}

/** A still is said by its id and locale. */
function refusalOf(still: Still, { rule, field, says }: Found): StillRefusal {
  const where = `Still "${still.id}" (${still.locale})`;

  return {
    rule,
    still: { id: still.id, locale: still.locale },
    ...(field === undefined ? {} : { field }),
    message:
      field === undefined ? `${where}: ${says}` : `${where}, field ${field}: ${says}`,
  };
}

function boxRefusal(box: StillBox, viewport: Still['viewport']): string | undefined {
  if (box.width <= 0) return `${placed(box)} is 0 wide.`;
  if (box.height <= 0) return `${placed(box)} is 0 high.`;

  const inside =
    box.x >= 0 &&
    box.y >= 0 &&
    box.x + box.width <= viewport.width &&
    box.y + box.height <= viewport.height;

  return inside
    ? undefined
    : `${placed(box)} is not inside the ${sized(viewport)} viewport.`;
}

function boxRefusals(still: Still): Found[] {
  return still.callouts.flatMap((callout, index) => {
    const says = boxRefusal(callout.box, still.viewport);

    return says === undefined
      ? []
      : [{ rule: 'box' as const, field: `callouts[${index + 1}].box`, says }];
  });
}

function calloutRefusals(still: Still, step: TourStep): Found[] {
  const listed = still.callouts.map((callout) => callout.n).join(', ');
  const expected = step.callouts.map((_, index) => calloutNumber(index)).join(', ');

  if (listed === expected) return [];

  return [
    {
      rule: 'callouts',
      field: 'callouts',
      says: `numbers ${listed}, where the step has ${expected}.`,
    },
  ];
}

function viewportRefusals(product: Product, still: Still): Found[] {
  const want = product.stillViewport;
  const { viewport } = still;

  if (viewport.width === want.width && viewport.height === want.height) return [];

  return [
    {
      rule: 'viewport',
      field: 'viewport',
      says: `${sized(viewport)} is not the product's ${sized(want)}.`,
    },
  ];
}

function budgetRefusals(still: Still, budget: number): Found[] {
  return THEMES.filter((theme) => still.bytes[theme] > budget).map((theme) => ({
    rule: 'budget' as const,
    field: `bytes.${theme}`,
    says: `${still.bytes[theme]} bytes is over the budget of ${budget}.`,
  }));
}

/** The tour steps with a path and no still, one refusal per locale missing. */
function missingRefusals(product: Product, listed: ReadonlySet<string>): StillRefusal[] {
  return [...stepsWithStills(product)].flatMap(([id, { tour, index, step }]) =>
    product.locales
      .filter((locale) => !listed.has(keyOf(id, locale)))
      .map((locale) => ({
        rule: 'missing' as const,
        tour,
        step: index + 1,
        message: `Tour "${tour}", step ${index + 1} "${step.title}": has a path and no still in ${locale}.`,
      })),
  );
}

/** The ids listed more than once, each said once, at the position where it
 *  first appears: one still object may be listed twice. */
function duplicateRefusals(stills: readonly Still[]): Map<number, Found> {
  const counts = new Map<string, number>();
  for (const still of stills) {
    const key = keyOf(still.id, still.locale);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const found = new Map<number, Found>();
  const said = new Set<string>();
  for (const [index, still] of stills.entries()) {
    const key = keyOf(still.id, still.locale);
    const count = counts.get(key)!;
    if (count < 2 || said.has(key)) continue;
    said.add(key);
    found.set(index, { rule: 'duplicate', says: `is listed ${count} times.` });
  }

  return found;
}

/**
 * Every way a product's stills manifest is broken, empty when none is.
 *
 * - `product`: the manifest is another product's;
 * - `missing`: a step with a `path` has no still in one of the product's locales;
 * - `orphan`: a still whose id and locale name no step with a path;
 * - `duplicate`: two stills with one id and locale;
 * - `callouts`: a still's callouts do not match its step's one to one, in order;
 * - `box`: a box with zero width or height, or not inside the viewport;
 * - `viewport`: a viewport other than the product's `stillViewport`;
 * - `budget`: a file of more bytes than `budgetBytes`.
 *
 * The budget is the caller's, so the number lives where it was measured. A dark
 * box is not in the manifest, so it is checked as it is measured, by
 * `darkBoxDrift`; whether the listed files exist is `stillFileDrift`'s: the kit
 * reads no file.
 */
export function validateStills(
  product: Product,
  manifest: StillsManifest,
  budgetBytes: number,
): StillRefusal[] {
  const steps = stepsWithStills(product);
  const listed = new Set(manifest.stills.map((still) => keyOf(still.id, still.locale)));
  const duplicates = duplicateRefusals(manifest.stills);
  const refusals: StillRefusal[] = [];

  if (manifest.product !== product.slug) {
    refusals.push({
      rule: 'product',
      field: 'product',
      message: `Stills manifest, field product: "${manifest.product}" is not the product "${product.slug}".`,
    });
  }

  refusals.push(...missingRefusals(product, listed));

  for (const [index, still] of manifest.stills.entries()) {
    const owner = product.locales.includes(still.locale)
      ? steps.get(still.id)
      : undefined;
    const duplicate = duplicates.get(index);
    const found: Found[] = [
      ...(owner === undefined
        ? [{ rule: 'orphan' as const, says: 'no step of the product has a path for it.' }]
        : calloutRefusals(still, owner.step)),
      ...(duplicate === undefined ? [] : [duplicate]),
      ...viewportRefusals(product, still),
      ...budgetRefusals(still, budgetBytes),
      ...boxRefusals(still),
    ];
    refusals.push(...found.map((one) => refusalOf(still, one)));
  }

  return refusals;
}

const near = (a: number, b: number): boolean => Math.abs(a - b) <= DARK_TOLERANCE_PX;

/**
 * The callouts whose box, measured in dark, sits more than 1 px from the one
 * the manifest holds, measured in light, on any edge; and the callouts dark
 * has no box for. A theme moves colours, not layout.
 */
export function darkBoxDrift(
  still: Still,
  dark: readonly StillCallout[],
): StillRefusal[] {
  return still.callouts.flatMap((light, index) => {
    const field = `callouts[${index + 1}].box`;
    const match = dark.find((callout) => callout.n === light.n);

    if (match === undefined) {
      return [refusalOf(still, { rule: 'dark-box', field, says: 'has no box in dark.' })];
    }

    const a = light.box;
    const b = match.box;
    const close =
      near(a.x, b.x) &&
      near(a.y, b.y) &&
      near(a.width, b.width) &&
      near(a.height, b.height);

    if (close) return [];

    return [
      refusalOf(still, {
        rule: 'dark-box',
        field,
        says: `dark ${placed(b)} is more than ${DARK_TOLERANCE_PX} px from light ${placed(a)}.`,
      }),
    ];
  });
}

/**
 * What the kit cannot see, said from a file list the caller reads: `missing`
 * holds every file a manifest lists and the list lacks, `unlisted` every file
 * in the list no manifest names. Both are sorted public paths. The caller
 * passes every file under `public/stills/`, as public paths (`/stills/…`).
 */
export function stillFileDrift(
  manifests: readonly StillsManifest[],
  files: readonly string[],
): { missing: string[]; unlisted: string[] } {
  const listed = new Set(
    manifests.flatMap((manifest) =>
      manifest.stills.flatMap((still) => THEMES.map((theme) => still.files[theme])),
    ),
  );
  const present = new Set(files);

  return {
    missing: [...listed].filter((file) => !present.has(file)).sort(),
    unlisted: [...present].filter((file) => !listed.has(file)).sort(),
  };
}
