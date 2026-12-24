// What the docs checks read off the pages: their titles, the links between them, and
// the sidebar order the preview states.
import * as fs from 'node:fs';
import * as path from 'node:path';

/** Every `.mdx` under `dir`, whatever its depth. */
export const mdxFilesIn = (dir: string) =>
  fs
    .readdirSync(dir, { recursive: true })
    .filter((entry): entry is string => typeof entry === 'string')
    .filter((entry) => entry.endsWith('.mdx'))
    .map((entry) => path.join(dir, entry));

const META_TITLE = /<Meta\s+title="([^"]+)"/;
const DOCS_LINK = /\?path=\/docs\/([a-z0-9-]+--docs)/g;

/** The sidebar path a docs page declares, or `undefined` when it declares none. */
export const docsTitleOf = (mdx: string): string | undefined => META_TITLE.exec(mdx)?.[1];

/** The ids of the docs pages `text` links to. */
export const docsLinksIn = (text: string): string[] =>
  [...text.matchAll(DOCS_LINK)].flatMap(([, id]) => id ?? []);

/** storySort nests as `'Folder', ['Child', ...]` — a child array follows its
 *  parent rather than nesting inside it, so a leaf is a string with no array
 *  after it. Only leaves are real pages; folders exist to hold them. */
export const leafPaths = (nodes: readonly unknown[], prefix: string[] = []): string[] =>
  nodes.flatMap((node, index) => {
    if (typeof node !== 'string') return [];

    const trail = [...prefix, node];
    const children = nodes[index + 1];

    return Array.isArray(children) ? leafPaths(children, trail) : [trail.join('/')];
  });
