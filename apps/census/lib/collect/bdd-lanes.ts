/**
 * Which scenarios a repository's runners compile, read from its Playwright configs
 * without running them. A config that calls `defineBddConfig` is a lane: it names
 * the feature files it compiles and, with `tags`, the scenarios it keeps of them.
 *
 * A scenario no lane keeps is written and never run, so it is not counted. The
 * configs are read as text: a list built from a constant of the same file is
 * followed, and anything else (an import, a call, an environment variable) makes
 * the lane unknown. An unknown lane is said, never guessed at.
 *
 * Not read: tags a directory's name gives its features (`@smoke/`), which
 * playwright-bdd also applies.
 */
import parseTagExpression from '@cucumber/tag-expressions';
import ts from 'typescript';

export interface Lane {
  /** The config that states it, from the repository's root. */
  config: string;
  /** Globs from the repository's root; one that starts with `!` takes files away. */
  features: string[];
  /** A tag expression: `@web and not @wip`. Absent: every scenario of its features. */
  tags?: string;
}

/** Playwright's own config, and one per lane: `playwright.local.config.ts`. */
export const LANE_CONFIG = /(^|\/)playwright(\.[\w-]+)?\.config\.[cm]?[jt]s$/;

/** playwright-bdd compiles a scenario with one of these and never runs it. */
const NEVER_RUN = ['@skip', '@fixme'];

type Scope = ReadonlyMap<string, string>;

/** The strings an expression comes to, from literals and the file's own constants. */
function stringsOf(
  node: ts.Expression,
  constants: ReadonlyMap<string, ts.Expression>,
  scope: Scope = new Map(),
): string[] | undefined {
  const read = (inner: ts.Expression, bound = scope) =>
    stringsOf(inner, constants, bound);
  /** One string: what a template's hole or a callback's body must come to. */
  const one = (inner: ts.Expression, bound = scope) => {
    const found = read(inner, bound);
    return found?.length === 1 ? found[0] : undefined;
  };
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isParenthesizedExpression(node)
  )
    return read(node.expression);
  if (ts.isIdentifier(node)) {
    const bound = scope.get(node.text);
    if (bound !== undefined) return [bound];
    const constant = constants.get(node.text);
    return constant && read(constant, new Map());
  }
  if (ts.isTemplateExpression(node)) {
    const parts = node.templateSpans.map((span) => {
      const hole = one(span.expression);
      return hole === undefined ? undefined : hole + span.literal.text;
    });
    return parts.includes(undefined) ? undefined : [node.head.text + parts.join('')];
  }
  if (ts.isArrayLiteralExpression(node)) {
    const items = node.elements.map((element) =>
      read(ts.isSpreadElement(element) ? element.expression : element),
    );
    return items.includes(undefined) ? undefined : items.flatMap((item) => item ?? []);
  }
  return mapped(node, read, one);
}

/** `LIST.map((item) => …)`: the list, each item through the callback's one expression. */
function mapped(
  node: ts.Expression,
  read: (inner: ts.Expression) => string[] | undefined,
  one: (inner: ts.Expression, bound: Scope) => string | undefined,
): string[] | undefined {
  if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression))
    return undefined;
  const [callback] = node.arguments;
  if (node.expression.name.text !== 'map' || !callback || !ts.isArrowFunction(callback))
    return undefined;
  const [parameter] = callback.parameters;
  const { body } = callback;
  if (!parameter || !ts.isIdentifier(parameter.name) || ts.isBlock(body))
    return undefined;
  const name = parameter.name.text;
  const items = read(node.expression.expression);
  const results = items?.map((item) => one(body, new Map([[name, item]])));
  return results === undefined || results.includes(undefined)
    ? undefined
    : (results as string[]);
}

/** The file's top-level `const NAME = …`, by name. */
function constantsOf(file: ts.SourceFile): Map<string, ts.Expression> {
  const constants = new Map<string, ts.Expression>();
  for (const statement of file.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const { name, initializer } of statement.declarationList.declarations)
      if (ts.isIdentifier(name) && initializer) constants.set(name.text, initializer);
  }
  return constants;
}

/** Every `defineBddConfig({ … })` in the file, wherever it is called. */
function bddCalls(file: ts.SourceFile): ts.CallExpression[] {
  const calls: ts.CallExpression[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'defineBddConfig'
    )
      calls.push(node);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return calls;
}

const propertyOf = (options: ts.ObjectLiteralExpression, name: string) =>
  options.properties.find(
    (property): property is ts.PropertyAssignment =>
      ts.isPropertyAssignment(property) && property.name.getText() === name,
  )?.initializer;

/** A glob of the config's, from the repository's root: playwright-bdd reads it from the config's folder. */
function fromRoot(config: string, glob: string): string {
  const dir = config.split('/').slice(0, -1).join('/');
  const negated = glob.startsWith('!');
  const path = [dir, negated ? glob.slice(1) : glob].filter(Boolean).join('/');
  return negated ? `!${path}` : path;
}

export type ReadLanes =
  { state: 'read'; lanes: Lane[] } | { state: 'unknown'; config: string; why: string };

/** The lanes one config states; none for a config that compiles no feature. */
export function lanesIn(config: string, source: string): ReadLanes {
  const file = ts.createSourceFile(config, source, ts.ScriptTarget.Latest, true);
  const constants = constantsOf(file);
  const lanes: Lane[] = [];
  for (const call of bddCalls(file)) {
    const [options] = call.arguments;
    const unknown = (why: string) => ({ state: 'unknown' as const, config, why });
    if (!options || !ts.isObjectLiteralExpression(options))
      return unknown('its options are not written out');
    const stated = propertyOf(options, 'features');
    const features = stated && stringsOf(stated, constants);
    if (features === undefined) return unknown('its features cannot be read');
    const tagged = propertyOf(options, 'tags');
    const tags = tagged && stringsOf(tagged, constants);
    if (tagged && tags?.length !== 1) return unknown('its tags cannot be read');
    lanes.push({
      config,
      features: features.map((glob) => fromRoot(config, glob)),
      ...(tags ? { tags: tags[0]! } : {}),
    });
  }
  return { state: 'read', lanes };
}

/** A glob as a pattern: `**` any folders, `*` anything but a slash, `?` one character. */
function patternOf(glob: string): RegExp {
  const escaped = glob
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*\/|\*\*|\*|\?/g, (wild) =>
      wild === '**/'
        ? '(?:.*/)?'
        : wild === '**'
          ? '.*'
          : wild === '*'
            ? '[^/]*'
            : '[^/]',
    );
  return new RegExp(`^${escaped}$`);
}

/** Whether the lane compiles this feature file. */
export function compiles({ features }: Lane, file: string): boolean {
  const matches = (glob: string) => patternOf(glob).test(file);
  const taken = features.filter((glob) => glob.startsWith('!'));
  return (
    features.some((glob) => !glob.startsWith('!') && matches(glob)) &&
    !taken.some((glob) => matches(glob.slice(1)))
  );
}

/** Whether the lane keeps a scenario of a file it compiles, by the scenario's tags. */
export function keeps({ tags }: Lane, scenario: readonly string[]): boolean {
  if (scenario.some((tag) => NEVER_RUN.includes(tag))) return false;
  return tags === undefined || parseTagExpression(tags).evaluate([...scenario]);
}

/** How many of a file's scenarios, given by their tags, at least one lane runs. */
export function scenariosRun(
  lanes: readonly Lane[],
  file: string,
  scenarios: readonly (readonly string[])[],
): number {
  const own = lanes.filter((lane) => compiles(lane, file));
  return scenarios.filter((tags) => own.some((lane) => keeps(lane, tags))).length;
}

/** The names, once each, of a file's scenarios that no lane runs; none for a file no lane compiles. */
export function scenariosNotRun(
  lanes: readonly Lane[],
  file: string,
  scenarios: readonly { name: string; tags: readonly string[] }[],
): string[] {
  const own = lanes.filter((lane) => compiles(lane, file));
  if (own.length === 0) return [];
  const left = scenarios
    .filter(({ tags }) => !own.some((lane) => keeps(lane, tags)))
    .map(({ name }) => name);
  return [...new Set(left)];
}
