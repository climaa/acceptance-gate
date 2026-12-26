/**
 * Where each App Router route takes its metadata from (its title, its description
 * and its link preview), read from the source of its pages and layouts alone.
 *
 * It says that a page states metadata, never which fields come out: most pages
 * build them in a helper or in `generateMetadata`, whose result only a served page
 * shows. A route is `own` when its page exports `metadata` or `generateMetadata`,
 * `inherited` when only a layout above it does, and `none` otherwise.
 *
 * A page that never draws, since it always redirects or misses, is left out: no
 * reader and no crawler sees its title.
 *
 * Not seen: a name passed on by `export * from`, and a `metadataBase` a layout
 * takes from another module. The first reads as no metadata, the second as unset.
 */
import ts from 'typescript';

import type { PageMetadata, RouteMetadata } from '../measurement.ts';
import { type RoutePage, routePages } from './routes.ts';

const LAYOUT = /^layout\.(tsx|ts|jsx|js)$/;
const EXPORTS = new Set(['metadata', 'generateMetadata']);
/** Next's functions that end a render, and the same names in next-intl's navigation. */
const LEAVES = new Set(['redirect', 'permanentRedirect', 'notFound']);
/** An MDX page's prose is not TypeScript, so its export is found by its line. */
const MDX_EXPORT =
  /^export\s+(?:const\s+metadata|(?:async\s+)?function\s+generateMetadata|const\s+generateMetadata)\b/m;

const parse = (file: string, source: string) =>
  ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

const has = (node: ts.Node, kind: ts.SyntaxKind) =>
  ts.canHaveModifiers(node) &&
  (ts.getModifiers(node) ?? []).some((modifier) => modifier.kind === kind);

/** The names a statement exports as values, declared or passed on. */
function exportedNames(statement: ts.Statement): string[] {
  if (ts.isExportDeclaration(statement)) {
    const { exportClause, isTypeOnly } = statement;
    if (isTypeOnly || !exportClause || !ts.isNamedExports(exportClause)) return [];
    return exportClause.elements.filter((e) => !e.isTypeOnly).map((e) => e.name.text);
  }
  if (!has(statement, ts.SyntaxKind.ExportKeyword)) return [];
  if (ts.isFunctionDeclaration(statement)) return [statement.name?.text ?? ''];
  if (!ts.isVariableStatement(statement)) return [];
  return statement.declarationList.declarations.map(({ name }) => name.getText());
}

/** Whether a page's or a layout's source states metadata of its own. */
export function statesMetadata(file: string, source: string): boolean {
  if (file.endsWith('.mdx')) return MDX_EXPORT.test(source);
  return parse(file, source)
    .statements.flatMap(exportedNames)
    .some((name) => EXPORTS.has(name));
}

type Render = ts.FunctionDeclaration | ts.FunctionExpression | ts.ArrowFunction;

const asRender = (node: ts.Node | undefined): Render | undefined =>
  node &&
  (ts.isFunctionDeclaration(node) ||
    ts.isFunctionExpression(node) ||
    ts.isArrowFunction(node))
    ? node
    : undefined;

/** The function declared as `name` at the top of the file. */
function declared(file: ts.SourceFile, name: string): Render | undefined {
  for (const statement of file.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name?.text === name)
      return statement;
    if (!ts.isVariableStatement(statement)) continue;
    const found = statement.declarationList.declarations.find(
      (declaration) => declaration.name.getText() === name,
    );
    if (found) return asRender(found.initializer);
  }
  return undefined;
}

/** The page's component, where the file writes it out. */
function defaultRender(file: ts.SourceFile): Render | undefined {
  for (const statement of file.statements) {
    if (has(statement, ts.SyntaxKind.DefaultKeyword)) return asRender(statement);
    if (!ts.isExportAssignment(statement)) continue;
    const { expression } = statement;
    return ts.isIdentifier(expression)
      ? declared(file, expression.text)
      : asRender(expression);
  }
  return undefined;
}

/** `redirect(…)`, awaited or in parentheses too. */
function leaves(expression: ts.Expression | undefined): boolean {
  if (!expression) return false;
  if (ts.isAwaitExpression(expression) || ts.isParenthesizedExpression(expression))
    return leaves(expression.expression);
  return (
    ts.isCallExpression(expression) &&
    ts.isIdentifier(expression.expression) &&
    LEAVES.has(expression.expression.text)
  );
}

/** Whether some `return` of this function, not of one inside it, hands back a screen. */
function returnsAScreen(node: ts.Node): boolean {
  if (ts.isReturnStatement(node)) return !leaves(node.expression);
  if (ts.isFunctionLike(node)) return false;
  return ts.forEachChild(node, returnsAScreen) ?? false;
}

/**
 * Whether a page always redirects or misses: it ends on that call, and returns
 * nothing else before it. One that does so only under a condition still draws.
 */
export function neverDraws(file: string, source: string): boolean {
  if (file.endsWith('.mdx')) return false;
  const body = defaultRender(parse(file, source))?.body;
  if (!body) return false;
  if (!ts.isBlock(body)) return leaves(body);
  const last = body.statements.at(-1);
  const ends =
    last !== undefined &&
    (ts.isExpressionStatement(last) || ts.isReturnStatement(last)) &&
    leaves(last.expression);
  return ends && !returnsAScreen(body);
}

/** Whether a layout's source sets `metadataBase`, in a `metadata` or in what builds one. */
export function setsMetadataBase(file: string, source: string): boolean {
  const sets = (node: ts.Node): boolean =>
    ((ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node)) &&
      node.name.getText() === 'metadataBase') ||
    (ts.forEachChild(node, sets) ?? false);
  return sets(parse(file, source));
}

interface Layout {
  /** Its directory under `app/`: `[locale]`, or `''` for the root. */
  dir: string;
  file: string;
}

const depth = ({ dir }: Layout) => (dir === '' ? 0 : dir.split('/').length);
const wraps = (layout: Layout, dir: string) =>
  layout.dir === '' || dir === layout.dir || dir.startsWith(`${layout.dir}/`);

/** Outermost first: Next merges a page's metadata over its layouts' in that order. */
function layoutsOf(files: readonly string[]): Layout[] {
  return files
    .filter((file) => LAYOUT.test(String(file.split('/').at(-1))))
    .map((file) => ({ dir: file.split('/').slice(0, -1).join('/'), file }))
    .sort((a, b) => depth(a) - depth(b) || (a.dir < b.dir ? -1 : 1));
}

/**
 * The metadata of an App Router app, or `undefined` when it has no route that
 * draws. `files` are relative to its `app/` directory, `at` is that directory
 * from the workspace (`app`, `src/app`), and `read` gives one file's source.
 */
export function pageMetadata(
  files: readonly string[],
  read: (file: string) => string,
  at = 'app',
): PageMetadata | undefined {
  const layouts = layoutsOf(files);
  const stating = layouts.filter(({ file }) => statesMetadata(file, read(file)));
  const metadataOf = ({ route, file, dir }: RoutePage): RouteMetadata => {
    if (statesMetadata(file, read(file))) return { route, source: 'own' };
    const above = stating.filter((layout) => wraps(layout, dir.join('/')));
    const nearest = above.at(-1);
    return nearest
      ? { route, source: 'inherited', from: `${at}/${nearest.file}` }
      : { route, source: 'none' };
  };
  const routes = routePages(files)
    .filter(({ file }) => !neverDraws(file, read(file)))
    .map(metadataOf);
  if (routes.length === 0) return undefined;
  return {
    metadataBase: layouts.some(({ file }) => setsMetadataBase(file, read(file))),
    layout: `${at}/${layouts[0]?.file ?? 'layout.tsx'}`,
    routes,
  };
}
