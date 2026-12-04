import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

/**
 * place-tiles.js is a Pencil MCP snippet: it runs inside Pen, against the
 * globals `Get`, `Move`, `Delete`, `Update`, `Print`, `Export` and
 * `GetVariables`, after tiles-from-dom.mjs prepends its `DATA` line. These run
 * it in a VM against a fake document Pen's way: the root `document` holds only
 * pages (since version 2.26) or, in an older file, the boards themselves; a
 * visitor gets the node's depth, parent context and page, and `Move` refuses
 * to put anything but a page under a `document` that holds pages.
 */
const SNIPPET = readFileSync(resolve(__dirname, '../pen/place-tiles.js'), 'utf8');

type FakeNode = {
  id: string;
  type: string;
  name: string;
  content?: string;
  fill?: string;
  children?: FakeNode[];
  [prop: string]: unknown;
};
type Ctx = {
  node: FakeNode;
  page?: string;
  parentCtx?: Ctx;
  depth: number;
  skipChildren: () => void;
};
type Visit = (n: FakeNode, c: Ctx) => unknown;

const ROOT = '__document__';
const LIGHT = 'atoms__desktop__light__atoms-badge--accent';
const DARK = 'atoms__desktop__dark__atoms-badge--accent';
const LIGHT_2 = 'atoms__desktop__light__atoms-badge--muted';
const DARK_2 = 'atoms__desktop__dark__atoms-badge--muted';
const INK = '$color-ink';

function walk(
  node: FakeNode,
  parentCtx: Ctx | undefined,
  depth: number,
  page: string | undefined,
  visit: Visit,
  out: unknown[],
) {
  let skip = false;
  const onPage = node.type === 'page' ? node.id : page;
  const ctx: Ctx = {
    node,
    page: onPage,
    parentCtx,
    depth,
    skipChildren: () => {
      skip = true;
    },
  };
  const value = visit(node, ctx);
  if (value !== undefined) out.push(value);
  if (!skip)
    for (const child of [...(node.children ?? [])])
      walk(child, ctx, depth + 1, onPage, visit, out);
}

function runSnippet(top: FakeNode[]) {
  const root: FakeNode = { id: ROOT, type: 'document', name: '', children: top };
  const printed: string[] = [];
  const exported: string[] = [];
  const locate = (id: string, at: FakeNode = root): [FakeNode, FakeNode] | undefined => {
    for (const child of at.children ?? []) {
      if (child.id === id) return [child, at];
      const hit = locate(id, child);
      if (hit) return hit;
    }
    return undefined;
  };
  const node = (id: string) => (id === ROOT ? root : locate(id)![0]);
  const Get = (...args: unknown[]) => {
    if (typeof args[0] === 'function') {
      const out: unknown[] = [];
      for (const n of root.children ?? [])
        walk(n, undefined, 0, undefined, args[0] as Visit, out);
      return out;
    }
    const target = node(args[0] as string);
    if (typeof args[1] !== 'function') return target;
    const out: unknown[] = [];
    walk(target, undefined, 0, undefined, args[1] as Visit, out);
    return out;
  };
  const Move = (id: string, parent: string) => {
    const [moved, from] = locate(id)!;
    const paged = root.children!.some((c) => c.type === 'page');
    if (parent === ROOT && paged && moved.type !== 'page')
      throw new Error(`the document only holds pages, not ${moved.type} ${id}`);
    from.children = from.children!.filter((c) => c !== moved);
    const to = node(parent);
    to.children = [...(to.children ?? []), moved];
  };
  const Delete = (id: string) => {
    const [gone, from] = locate(id)!;
    from.children = from.children!.filter((c) => c !== gone);
  };
  const Update = (id: string, props: Record<string, unknown>) => {
    Object.assign(node(id), props);
  };
  const GetVariables = () => ({
    variables: {
      'color-ink': {
        type: 'color',
        value: [
          { value: '#112233', theme: { mode: 'light' } },
          { value: '#445566', theme: { mode: 'dark' } },
        ],
      },
    },
  });
  runInNewContext(SNIPPET, {
    DATA: { palette: [['#112233', '#445566']], styles: {} },
    OUT: './out',
    document: ROOT,
    Get,
    Move,
    Delete,
    Update,
    GetVariables,
    Print: (...values: unknown[]) => printed.push(values.join(' ')),
    Export: (ids: string[]) => exported.push(...ids),
  });
  return { root, printed, exported, node };
}

function paste(id: string, key: string, nested: FakeNode[] = []): FakeNode {
  return {
    id,
    type: 'frame',
    name: 'Frame',
    children: [
      { id: `${id}-marker`, type: 'text', name: 'marker', content: `TILE:${key}` },
      { id: `${id}-shape`, type: 'rectangle', name: 'path', fill: '#000001' },
      ...nested,
    ],
  };
}

function board(): FakeNode {
  const tile = (id: string, name: string): FakeNode => ({
    id,
    type: 'frame',
    name,
    children: [{ id: `${id}-old`, type: 'rectangle', name: 'old drawing' }],
  });
  return {
    id: 'B1',
    type: 'frame',
    name: '01-atoms — Atoms',
    children: [
      tile('L1', LIGHT),
      { id: 'D1', type: 'ref', name: DARK },
      tile('L2', LIGHT_2),
      { id: 'D2', type: 'ref', name: DARK_2 },
    ],
  };
}

const onPage = (...children: FakeNode[]): FakeNode => ({
  id: 'P1',
  type: 'page',
  name: 'Page 1',
  children,
});

describe('place-tiles', () => {
  it('places a frame pasted on a page, as Pen saves a document since version 2.26', () => {
    // Arrange
    const document = [onPage(board(), paste('F1', LIGHT))];

    // Act
    const { printed, exported, node } = runSnippet(document);

    // Assert
    expect(printed).toEqual([`L1 ${LIGHT}`]);
    expect(exported).toEqual(['L1', 'D1']);
    expect(node('L1').children!.map((c) => c.id)).toEqual(['F1']);
    expect(node('F1')).toMatchObject({ name: 'Page', x: 0, y: 0 });
    expect(node('F1-shape').fill).toBe(INK);
  });

  it('lifts a paste Pen dropped into another fresh paste onto its page, then places both', () => {
    // Arrange
    const document = [onPage(board(), paste('F1', LIGHT, [paste('F2', LIGHT_2)]))];

    // Act
    const { printed, node } = runSnippet(document);

    // Assert
    expect(printed.sort()).toEqual([`L1 ${LIGHT}`, `L2 ${LIGHT_2}`]);
    expect(node('L1').children!.map((c) => c.id)).toEqual(['F1']);
    expect(node('L2').children!.map((c) => c.id)).toEqual(['F2']);
    expect(node('F1').children!.map((c) => c.id)).toEqual(['F1-shape']);
  });

  it('places a frame pasted into a document without pages, as a 2.25 file reads', () => {
    // Arrange
    const document = [board(), paste('F1', LIGHT, [paste('F2', LIGHT_2)])];

    // Act
    const { printed, node } = runSnippet(document);

    // Assert
    expect(printed.sort()).toEqual([`L1 ${LIGHT}`, `L2 ${LIGHT_2}`]);
    expect(node('L1').children!.map((c) => c.id)).toEqual(['F1']);
    expect(node('L2').children!.map((c) => c.id)).toEqual(['F2']);
  });

  it('leaves a frame named Frame inside an already placed Page alone', () => {
    // Arrange
    const placed = board();
    const [tile] = placed.children!;
    tile!.children = [
      {
        id: 'OLD',
        type: 'frame',
        name: 'Page',
        children: [{ id: 'OLD-f', type: 'frame', name: 'Frame', children: [] }],
      },
    ];
    const document = [onPage(placed)];

    // Act
    const { printed, exported } = runSnippet(document);

    // Assert
    expect(printed).toEqual([]);
    expect(exported).toEqual([]);
  });

  it('gives the tile the height of the page it now holds', () => {
    // Arrange
    const pasted = { ...paste('F1', LIGHT), height: 2642 };
    const tiles = board();
    tiles.children![0]!.height = 7330;

    // Act
    const { node } = runSnippet([onPage(tiles, pasted)]);

    // Assert
    expect(node('L1').height).toBe(2642);
  });

  it('leaves the tile’s height alone when the paste carries none', () => {
    // Arrange
    const tiles = board();
    tiles.children![0]!.height = 7330;

    // Act
    const { node } = runSnippet([onPage(tiles, paste('F1', LIGHT))]);

    // Assert
    expect(node('L1').height).toBe(7330);
  });

  it('decodes the entities Pen’s paste leaves in a text, in its content and its name', () => {
    // Arrange
    const text: FakeNode = {
      id: 'F1-text',
      type: 'text',
      name: 'text',
      content: 'What this repository&apos;s tests &amp; stories cover',
      fill: '#000001',
    };

    // Act
    const { node } = runSnippet([onPage(board(), paste('F1', LIGHT, [text]))]);

    // Assert
    expect(node('F1-text')).toMatchObject({
      content: "What this repository's tests & stories cover",
      name: "What this repository's tests & s",
    });
  });

  it('leaves a text without entities as it was', () => {
    // Arrange
    const text: FakeNode = {
      id: 'F1-text',
      type: 'text',
      name: 'text',
      content: 'Plain words',
      fill: '#000001',
    };

    // Act
    const { node } = runSnippet([onPage(board(), paste('F1', LIGHT, [text]))]);

    // Assert
    expect(node('F1-text').content).toBe('Plain words');
  });
});
