import { isValidElement, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import type { MDXRemoteProps } from 'next-mdx-remote/rsc';
import rehypeAutolinkHeadings, {
  type Build,
  type Options as AutolinkOptions,
} from 'rehype-autolink-headings';
import rehypePrettyCode, { type Options as PrettyCodeOptions } from 'rehype-pretty-code';
import rehypeSlug from 'rehype-slug';
import remarkGfm from 'remark-gfm';
import githubDarkDimmed from 'shiki/themes/github-dark-dimmed.mjs';
import rosePineDawn from 'shiki/themes/rose-pine-dawn.mjs';
import { CodeBlock } from '@gate/ui-extend';
import { MermaidDiagram } from '../components/MermaidDiagram';
import { remarkReleaseReferences, remarkShiftHeadings } from './remark-release-body';
import { CODE_GROUND, withAccessibleTokens } from './shiki-contrast';

/**
 * The build-time markdown pipelines: highlighting, heading ids, heading anchors.
 *
 * Two of them, sharing the highlighter and disagreeing about everything else.
 * `mdxRemoteOptions` compiles posts, which are MDX this repository wrote.
 * `changelogMdxOptions` compiles release bodies, which are markdown written on
 * github.com — a different format, a different plugin set, and the differences
 * are argued where that constant is defined. They live in one file because the
 * highlighter's theme repair is expensive to state twice, not because they are
 * variations on one pipeline.
 *
 * Every plugin here runs once, at build time, and no client-side highlighter
 * exists to disagree with it. The one component that does reach the browser is
 * `MermaidDiagram` — deliberately, because a diagram themed from computed
 * design tokens cannot be baked at build time.
 */

/**
 * Two themes, one per site theme, each repaired for contrast before use.
 *
 * The slab is a light plate in light mode and a dark one in dark mode —
 * `--color-code-bg` no longer resolves to the same near-black step in both, so
 * a single baked-in palette can no longer serve both grounds. `rose-pine-dawn`
 * pairs with the light plate rather than `github-light`: its native background
 * (`#faf4ed`) sits in the same warm-cream family as `--c-cream-50`, so its
 * token colours read as designed for this ground rather than transplanted
 * from a cool white one.
 *
 * That reasoning is about hue, and hue was the wrong axis to stop on. Measured
 * against the plate the tokens actually land on, `rose-pine-dawn` failed WCAG AA
 * on four of its nine token colours — `#EA9D34` at 1.95:1 against a 4.5:1
 * requirement — and `github-dark-dimmed` on one, `#768390` at 4.34:1. The hue
 * argument still holds; it just never checked whether the result was readable.
 *
 * Swapping themes does not fix it: no light theme in Shiki's bundle clears 4.5:1
 * on this ground. So both themes keep their identity and have only their failing
 * colours moved, by the smallest step that clears AA — see `shiki-contrast.ts`.
 * Whether the rendered page is accessible stays axe's claim, asserted on real DOM
 * by the `An article with code blocks…` scenario in `apps/e2e/features/a11y.feature`.
 *
 * Passing an OBJECT here (rather than a single theme id) makes rehype-pretty-
 * code set Shiki's `defaultColor: false` internally, which emits every token
 * span as `style="--shiki-light:#..;--shiki-dark:#.."` with no plain `color`.
 * `CodeBlock.css` picks between the two with the same `[data-theme='dark']`
 * attribute selector the rest of the design system uses — never
 * `prefers-color-scheme`, which CODING_STANDARDS rules out because it is
 * invisible to Storybook and to the differ.
 */
const SHIKI_THEME = {
  light: withAccessibleTokens(rosePineDawn, CODE_GROUND.light),
  dark: withAccessibleTokens(githubDarkDimmed, CODE_GROUND.dark),
};

const prettyCodeOptions: PrettyCodeOptions = {
  theme: SHIKI_THEME,
  // The slab's ground is `--color-code-bg` on `.ds-code__pre`. Shiki's own
  // background would paint over the token and stop following the theme.
  keepBackground: false,
};

/**
 * A hast node the plugin accepts as anchor content. Derived from the plugin's
 * own `Build` signature rather than imported from `hast`, which is not a
 * dependency of this app.
 */
type HeadingContent = Extract<ReturnType<Build>, unknown[]>[number];

/** Concatenated text of a heading, used to name its anchor. */
function textOf(node: HeadingContent): string {
  if (node.type === 'text') return node.value;
  if (node.type === 'element') return node.children.map(textOf).join('');
  return '';
}

// "#" alone announces as "number sign, link", and every heading on the page
// would announce identically. The visible symbol is decoration; the hidden
// label carries the destination.
const anchorContent: Build = (heading) => [
  {
    type: 'element',
    tagName: 'span',
    properties: { ariaHidden: 'true' },
    children: [{ type: 'text', value: '#' }],
  },
  {
    type: 'element',
    tagName: 'span',
    properties: { className: ['ds-visually-hidden'] },
    children: [{ type: 'text', value: `Link to ${textOf(heading)}` }],
  },
];

const autolinkOptions: AutolinkOptions = {
  behavior: 'append',
  // Naming `properties` drops the plugin's `{ariaHidden: true, tabIndex: -1}`
  // default, which is what makes the anchor a real, reachable link.
  properties: { className: ['heading-anchor'] },
  content: anchorContent,
};

type MdxCompileOptions = NonNullable<
  NonNullable<MDXRemoteProps['options']>['mdxOptions']
>;

/**
 * Order is load-bearing: `rehype-autolink-headings` only links headings that
 * already carry an id, so `rehype-slug` has to run first.
 */
export const rehypePlugins: NonNullable<MdxCompileOptions['rehypePlugins']> = [
  [rehypePrettyCode, prettyCodeOptions],
  rehypeSlug,
  [rehypeAutolinkHeadings, autolinkOptions],
];

type PreProps = ComponentPropsWithoutRef<'pre'> & { 'data-language'?: string };

/**
 * Concatenated text of an already-highlighted fence, over React nodes — the
 * sibling of `textOf` above, which walks hast. Lossless for every line that
 * carries content: shiki wraps each line's text in spans without rewriting a
 * character and leaves a `\n` text node between lines, so joining the text
 * nodes back up reproduces the fence body. The one exception is a blank line,
 * which rehype-pretty-code pads with whitespace to keep its height — harmless
 * to Mermaid, which ignores whitespace-only lines. `mermaid-extraction.test.ts`
 * pins both halves against any future bump of the exact-pinned highlighter.
 */
export function textOfNode(node: ReactNode): string {
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(textOfNode).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return textOfNode(node.props.children);
  }
  return '';
}

/**
 * Every fenced block renders as the design system's slab.
 *
 * rehype-pretty-code nests its token spans in its own `<code>`; `CodeBlock`
 * supplies one too, so the inner element is unwrapped rather than rendered —
 * `<code>` inside `<code>` would take the inline-chip styling twice. The line
 * breaks survive the unwrap: the highlighter leaves a `\n` text node between
 * every `<span data-line>`, and `<pre>` preserves it.
 *
 * A ```mermaid fence goes one step further: the raw source is recovered from
 * the highlighted tokens and handed to `MermaidDiagram`, with the highlighted
 * slab as its fallback. Intercepting here — after the highlighter, not with a
 * pipeline plugin — is deliberate: rehype-pretty-code has no language-exclusion
 * option, and the tokenized fence doubles as the graceful-degradation code
 * block for SSR, no-JS readers and diagrams that fail to parse.
 */
function Pre({ children, 'data-language': language }: PreProps) {
  const tokens = isValidElement<{ children?: ReactNode }>(children)
    ? children.props.children
    : children;
  const fallback = <CodeBlock language={language}>{tokens}</CodeBlock>;

  if (language === 'mermaid') {
    return <MermaidDiagram chart={textOfNode(tokens)}>{fallback}</MermaidDiagram>;
  }

  return fallback;
}

/**
 * rehype-pretty-code wraps every block in a `<figure>` with no caption in it.
 * The UA stylesheet gives that figure a 40px inline margin, which indents the
 * slab out of the prose column; `CodeBlock` is the wrapper the block needs.
 * Any other figure an author writes is left alone.
 */
function Figure({ children, ...props }: ComponentPropsWithoutRef<'figure'>) {
  if ('data-rehype-pretty-code-figure' in props) return <>{children}</>;

  return <figure {...props}>{children}</figure>;
}

/**
 * A pipe table is the one element an author can write whose width the prose
 * column does not get to decide: enough columns and it is wider than the
 * measure, and with nothing to scroll it, the overflow pushes the whole page
 * sideways rather than the table.
 *
 * The wrapper, not `overflow-x` on the table itself, for the reason recorded on
 * `.ds-scroll-x`: a table only scrolls once it is `display: block`, and that
 * costs every table that already fits.
 *
 * `tabIndex={0}` because a scroll container reachable only by mouse is not
 * reachable at all — this is the one WCAG 2.1.1 obligation the wrapper brings
 * with it. `role="region"` and the label follow from the tabstop: an unnamed
 * one is a stop with nothing to announce.
 */
function Table({ children, ...props }: ComponentPropsWithoutRef<'table'>) {
  return (
    <div className="ds-scroll-x" tabIndex={0} role="region" aria-label="Table">
      <table {...props}>{children}</table>
    </div>
  );
}

export const mdxComponents = {
  pre: Pre,
  figure: Figure,
  table: Table,
} satisfies MDXRemoteProps['components'];

// GFM (tables, strikethrough, task lists, autolinks) is not CommonMark — without
// this, a pipe table in a post silently renders as one run-on paragraph instead
// of failing loudly, which is exactly what happened before this was added.
const remarkPlugins: NonNullable<MdxCompileOptions['remarkPlugins']> = [remarkGfm];

export const mdxRemoteOptions: NonNullable<MDXRemoteProps['options']> = {
  mdxOptions: { remarkPlugins, rehypePlugins },
};

/**
 * The same pipeline, retuned for prose this repository did not write.
 *
 * Three differences from the post options above, each forced by where release
 * bodies come from:
 *
 * `format: 'md'` is the load-bearing one. Everything else here compiles MDX,
 * where `{` opens an expression and `<` opens a tag — fine for authored posts,
 * a build failure waiting for a release body written on github.com, which is
 * outside every check in this repo. Markdown format turns both back into
 * ordinary characters. Escaping the source instead was the alternative and it
 * is wrong: entities are decoded in prose but stay literal inside code spans,
 * so `` `<T>` `` would render as `&lt;T&gt;`.
 *
 * The reference and heading plugins are added, for the reasons named where they
 * are defined. And `rehypeSlug`/`rehypeAutolinkHeadings` are dropped: each body
 * is compiled on its own, so two releases whose bodies share a heading would
 * mint the same id twice on one page. Nothing links into a release body — the
 * anchor readers need is the release itself, which the page puts on the entry.
 */
export const changelogMdxOptions: NonNullable<MDXRemoteProps['options']> = {
  mdxOptions: {
    format: 'md',
    remarkPlugins: [...remarkPlugins, remarkReleaseReferences, remarkShiftHeadings],
    rehypePlugins: [[rehypePrettyCode, prettyCodeOptions]],
  },
};
