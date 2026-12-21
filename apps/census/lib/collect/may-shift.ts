/**
 * The lines of a workspace's source that may make a page move: an `<img>`
 * without both `width` and `height`, and a `<Suspense>` whose fallback draws
 * nothing. A risk read in the code, never a reading of a page: a size given by
 * CSS is not seen here, so a row may be a false alarm and opens no gap.
 *
 * A tag that spreads props is left out, since what it spreads cannot be known.
 * So are comments, MDX code, tests, stories and the screens under `_screens/`,
 * none of which a reader is served.
 */
import ts from 'typescript';

import type { MayShiftRow } from '../measurement.ts';

type Tag = ts.JsxOpeningElement | ts.JsxSelfClosingElement;

const PAGE_SOURCE = /\.(tsx|jsx|mdx)$/;
const NOT_SERVED = /(^|\/)(__tests__|_screens)\/|\.(test|spec|stories)\.\w+$/;

/** An MDX fence to its closing line or the end, a `{/* comment *\/}`, or a code span within one paragraph. */
const MDX_UNREAD =
  /^[ \t>]*(?:(?:[-*+]|\d+\.)[ \t]+)?(`{3,}|~{3,})[^\n]*(?:\n[^]*?(?:\n[ \t>]*\1[`~]*[ \t]*(?=\n|$)|$(?![^]))|$(?![^]))|\{\s*\/\*[^]*?\*\/\s*\}|(?<!`)(`+)(?!`)(?:(?!\n[ \t]*\n)[^])*?(?<!`)\2(?!`)/gm;

/** The MDX with what is not JSX blanked, every offset and line kept. */
const readable = (mdx: string) =>
  mdx.replace(MDX_UNREAD, (unread) => unread.replace(/[^\n]/g, ' '));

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
  return [...text.matchAll(/(?<!\\)<(?:img|(?:React\.)?Suspense)(?=[\s/>])/g)].flatMap(
    ({ index }) =>
      tagsIn(text.slice(index))
        .filter(({ at }) => at === 0)
        .map(({ tag }) => ({ tag, at: index })),
  );
}

const nameOf = (name: ts.JsxTagNameExpression | ts.JsxAttributeName): string => {
  if (ts.isIdentifier(name)) return name.text;
  return ts.isPropertyAccessExpression(name) ? name.name.text : '';
};

/** Whether an attribute is written as `{null}`. */
const isNull = ({ initializer }: ts.JsxAttribute) =>
  initializer !== undefined &&
  ts.isJsxExpression(initializer) &&
  initializer.expression?.kind === ts.SyntaxKind.NullKeyword;

/** Why a tag may shift the page, if it may. */
function causeOf(tag: Tag): MayShiftRow['cause'] | undefined {
  const properties = tag.attributes.properties;
  const attributes = properties.filter(ts.isJsxAttribute);
  if (attributes.length < properties.length) return undefined;
  const given = new Map(attributes.map((a) => [nameOf(a.name), a]));
  const name = nameOf(tag.tagName);
  if (name === 'img')
    return given.has('width') && given.has('height') ? undefined : 'image-without-size';
  if (name !== 'Suspense') return undefined;
  const fallback = given.get('fallback');
  return fallback === undefined || isNull(fallback)
    ? 'suspense-without-fallback'
    : undefined;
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
