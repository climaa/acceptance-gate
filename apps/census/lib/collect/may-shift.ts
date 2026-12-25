/**
 * The lines of a workspace's source that may make a page move: an `<img>`
 * without both `width` and `height`, and a `<Suspense>` whose fallback draws
 * nothing. A risk read in the code, never a reading of a page: a size given by
 * CSS is not seen here, so a row may be a false alarm and opens no gap.
 *
 * A tag that spreads props is left out, since what it spreads cannot be known.
 * So are comments, MDX code, tests, stories and the screens under `_screens/`,
 * none of which a reader is served.
 *
 * Not seen: a fallback that draws nothing in another way than `{null}`
 * (`{undefined}`, `<></>`), and a `Suspense` imported under another name.
 */
import ts from 'typescript';

import type { MayShiftRow } from '../measurement.ts';

type Tag = ts.JsxOpeningElement | ts.JsxSelfClosingElement;

const PAGE_SOURCE = /\.(tsx|jsx|mdx)$/;
const NOT_SERVED = /(^|\/)(__tests__|_screens)\/|\.(test|spec|stories)\.\w+$/;

/** The opening line of an MDX code fence, in a quote or a list item too. */
const FENCE_OPENS = /^[ \t>]*(?:(?:[-*+]|\d+\.)[ \t]+)?(`{3,}(?=[^`]*$)|~{3,})/;
const FENCE_CLOSES = /^[ \t>]*(`{3,}|~{3,})\s*$/;
const FRONTMATTER = /^---[ \t]*\r?\n(?:[^]*?\n)?---[ \t]*(?=\r?\n|$)/;
const COMMENT = /\{\s*\/\*[^]*?\*\/\s*\}/;
/** Backticks to as many backticks, within one paragraph. */
const CODE_SPAN = /(?<!`)(`+)(?!`)(?:(?!\n[ \t]*\n)[^])*?(?<!`)\1(?!`)/;
const COMMENT_OR_SPAN = new RegExp(`${COMMENT.source}|${CODE_SPAN.source}`, 'g');

const blank = (text: string) => text.replace(/[^\n]/g, ' ');

/** The MDX with its fenced code blanked; a fence nothing closes runs to the end. */
function withoutFences(mdx: string): string {
  let open: string | undefined;
  return mdx
    .split('\n')
    .map((line) => {
      if (open === undefined) {
        open = FENCE_OPENS.exec(line)?.[1];
        return open === undefined ? line : blank(line);
      }
      if (FENCE_CLOSES.exec(line)?.[1]?.startsWith(open)) open = undefined;
      return blank(line);
    })
    .join('\n');
}

/**
 * The MDX with what is not JSX blanked, every offset and line kept. Only a
 * `{/* … *\/}` comment is: a tag in a `//` one, inside an `export`, still counts.
 */
const readable = (mdx: string) =>
  withoutFences(mdx.replace(FRONTMATTER, blank)).replace(COMMENT_OR_SPAN, blank);

type Attributes = ReadonlyMap<string, ts.JsxAttribute>;
type Cause = MayShiftRow['cause'];

/** Whether an attribute is written as `{null}`. */
const isNull = ({ initializer }: ts.JsxAttribute) =>
  initializer !== undefined &&
  ts.isJsxExpression(initializer) &&
  initializer.expression?.kind === ts.SyntaxKind.NullKeyword;

const unsized = (given: Attributes): Cause | undefined =>
  given.has('width') && given.has('height') ? undefined : 'image-without-size';

function withoutFallback(given: Attributes): Cause | undefined {
  const fallback = given.get('fallback');
  return fallback === undefined || isNull(fallback)
    ? 'suspense-without-fallback'
    : undefined;
}

/** Each tag looked for, by the name it is written with, and why it may shift the page. */
const RULES: ReadonlyMap<string, (given: Attributes) => Cause | undefined> = new Map([
  ['img', unsized],
  ['Suspense', withoutFallback],
  ['React.Suspense', withoutFallback],
]);

const NAMES = [...RULES.keys()].map((name) => name.replace('.', String.raw`\.`));
/** Where one of those tags opens, in MDX. */
const MDX_TAG = new RegExp(String.raw`(?<!\\)<(?:${NAMES.join('|')})(?=[\s/>])`, 'g');

/** Every JSX tag in a TSX or JSX source, in order. */
function tagsIn(source: string): { tag: Tag; at: number }[] {
  const file = ts.createSourceFile('source.tsx', source, ts.ScriptTarget.Latest);
  const tags: { tag: Tag; at: number }[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node))
      tags.push({ tag: node, at: node.getStart(file) });
    ts.forEachChild(node, visit);
  };
  visit(file);
  return tags;
}

/** The same in MDX, whose prose is no TypeScript: each tag is parsed from where it opens. */
function mdxTagsIn(source: string): { tag: Tag; at: number }[] {
  const text = readable(source);
  return [...text.matchAll(MDX_TAG)].flatMap(({ index }) =>
    tagsIn(text.slice(index))
      .filter(({ at }) => at === 0)
      .map(({ tag }) => ({ tag, at: index })),
  );
}

/** `img`, `Suspense` or `React.Suspense`; a tag of any other object keeps its whole name. */
const nameOf = (name: ts.Node): string => {
  if (ts.isIdentifier(name)) return name.text;
  if (!ts.isPropertyAccessExpression(name)) return '';
  return `${nameOf(name.expression)}.${name.name.text}`;
};

/** Why a tag may shift the page, if it may. */
function causeOf(tag: Tag): Cause | undefined {
  const properties = tag.attributes.properties;
  const attributes = properties.filter(ts.isJsxAttribute);
  if (attributes.length < properties.length) return undefined;
  const given = new Map(attributes.map((a) => [nameOf(a.name), a]));
  return RULES.get(nameOf(tag.tagName))?.(given);
}

const lineAt = (source: string, at: number) => source.slice(0, at).split('\n').length;

/**
 * The rows of a workspace, by file and line. `files` are its tracked files,
 * relative to it; only the ones a page can be served from are read.
 */
export function mayShift(
  files: readonly string[],
  read: (file: string) => string,
): MayShiftRow[] {
  return files
    .filter((file) => PAGE_SOURCE.test(file) && !NOT_SERVED.test(file))
    .flatMap((file) => {
      const source = read(file);
      const tags = file.endsWith('.mdx') ? mdxTagsIn(source) : tagsIn(source);
      return tags.flatMap(({ tag, at }) => {
        const cause = causeOf(tag);
        return cause === undefined ? [] : [{ file, line: lineAt(source, at), cause }];
      });
    });
}
