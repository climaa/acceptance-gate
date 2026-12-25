import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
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
const SNIPPET_PATH = resolve(__dirname, '../pen/place-tiles.js');
const SNIPPET = readFileSync(SNIPPET_PATH, 'utf8');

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

type Variable = {
  type: string;
  value: string | { value: string; theme?: { mode: string } }[];
};
type RunOptions = {
  palette?: [string | null, string | null][];
  styles?: number[];
  variables?: Record<string, Variable>;
};

const themed = (light: string, dark: string): Variable => ({
  type: 'color',
  value: [
    { value: light, theme: { mode: 'light' } },
    { value: dark, theme: { mode: 'dark' } },
  ],
});
const INK_VARIABLE = { 'color-ink': themed('#112233', '#445566') };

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

function runSnippet(
  top: FakeNode[],
  {
    palette = [['#112233', '#445566']],
    styles = [0],
    variables = INK_VARIABLE,
  }: RunOptions = {},
) {
  const root: FakeNode = { id: ROOT, type: 'document', name: '', children: top };
  const printed: string[] = [];
  const exported: string[] = [];
  const exportCalls: unknown[][] = [];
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
  const globals = {
    DATA: { palette, styles },
    OUT: './out',
    document: ROOT,
    Get,
    Move,
    Delete,
    Update,
    GetVariables: () => ({ variables }),
    Print: (...values: unknown[]) => printed.push(values.join(' ')),
    Export: (ids: string[], ...rest: unknown[]) => {
      exported.push(...ids);
      exportCalls.push(rest);
    },
  };
  // Named, so an error's stack and V8's coverage point at the snippet's own lines.
  runInNewContext(SNIPPET, globals, { filename: pathToFileURL(SNIPPET_PATH).href });
  return { root, printed, exported, exportCalls, node };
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

/** A shape inside a paste, coloured by a sentinel: `#FFSSPP`, flag, style, palette slot + 1. */
const shape = (props: Partial<FakeNode>): FakeNode => ({
  id: 'S1',
  type: 'rectangle',
  name: 'path',
  ...props,
});

/** One tile's paste on the board's page, holding `nodes` besides its own shape. */
const pastedWith = (...nodes: FakeNode[]) => [onPage(board(), paste('F1', LIGHT, nodes))];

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
    const { printed, exportCalls } = runSnippet(document);

    // Assert
    expect(printed).toEqual([]);
    expect(exportCalls).toEqual([]);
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

  it('turns off a light-only node in the dark tile alone', () => {
    // Arrange
    const document = pastedWith(shape({ fill: '#010001' }));

    // Act
    const { node } = runSnippet(document);

    // Assert
    expect(node('S1')).toMatchObject({ name: 'light-only', fill: INK });
    expect(node('S1').enabled).toBeUndefined();
    expect(node('D1').descendants).toEqual({ S1: { enabled: false } });
  });

  it('turns off a dark-only node, and turns it on in the dark tile', () => {
    // Arrange
    const document = pastedWith(shape({ fill: '#020001' }));

    // Act
    const { node } = runSnippet(document);

    // Assert
    expect(node('S1')).toMatchObject({ name: 'dark-only', fill: INK, enabled: false });
    expect(node('D1').descendants).toEqual({ S1: { enabled: true } });
  });

  it('gives the dark tile no override for a node both themes draw', () => {
    // Arrange
    const document = pastedWith(shape({ fill: '#000001' }));

    // Act
    const { node } = runSnippet(document);

    // Assert
    expect(node('D1').descendants).toEqual({});
  });

  it('names a colour by the variable whose dark value matches too, not the first light match', () => {
    // Arrange
    const variables = {
      'color-same-light': themed('#112233', '#FFFFFF'),
      ...INK_VARIABLE,
    };

    // Act
    const { node } = runSnippet(pastedWith(), { variables });

    // Assert
    expect(node('F1-shape').fill).toBe(INK);
  });

  it.each([
    ['light', [null, '#445566'] as [null, string]],
    ['dark', ['#112233', null] as [string, null]],
  ])('names a colour with no %s value by the other one', (_, pair) => {
    // Arrange
    const document = pastedWith();

    // Act
    const { node } = runSnippet(document, { palette: [pair] });

    // Assert
    expect(node('F1-shape').fill).toBe(INK);
  });

  it('reads a variable with one value for both themes, in either case', () => {
    // Arrange
    const variables = {
      'color-flat': { type: 'color', value: '#aabbcc' },
      'color-unthemed': { type: 'color', value: [{ value: '#ddeeff' }] },
    };
    const palette: [string, string][] = [
      ['#AABBCC', '#AABBCC'],
      ['#DDEEFF', '#DDEEFF'],
    ];
    const document = pastedWith(shape({ fill: '#000002' }));

    // Act
    const { node } = runSnippet(document, { variables, palette });

    // Assert
    expect(node('F1-shape').fill).toBe('$color-flat');
    expect(node('S1').fill).toBe('$color-unthemed');
  });

  it('takes a channel two steps off its variable as the same colour', () => {
    // Arrange
    const palette: [string, string][] = [['#132035', '#445566']];

    // Act
    const { printed, node } = runSnippet(pastedWith(), { palette });

    // Assert
    expect(node('F1-shape').fill).toBe(INK);
    expect(printed).toEqual([`L1 ${LIGHT}`]);
  });

  it.each([
    ['red', '#142233'],
    ['green', '#112533'],
    ['blue', '#112236'],
  ])(
    'leaves a colour three steps off in %s raw, and prints its pair once',
    (_, light) => {
      // Arrange
      const palette: [string, string][] = [[light, '#445566']];
      const document = pastedWith(shape({ fill: '#000001' }));

      // Act
      const { printed, node } = runSnippet(document, { palette });

      // Assert
      expect(node('F1-shape').fill).toBe('#000001');
      expect(printed).toEqual([`L1 ${LIGHT}`, `UNMATCHED ${light} / #445566`]);
    },
  );

  it('never names a colour by a variable that is not a colour', () => {
    // Arrange
    const variables = {
      'not-a-colour': { ...INK_VARIABLE['color-ink'], type: 'string' },
    };

    // Act
    const { printed } = runSnippet(pastedWith(), { variables });

    // Assert
    expect(printed).toContain('UNMATCHED #112233 / #445566');
  });

  it('names a stroke when a node has no fill', () => {
    // Arrange
    const document = pastedWith(shape({ stroke: '#000001' }));

    // Act
    const { node } = runSnippet(document);

    // Assert
    expect(node('S1').stroke).toBe(INK);
    expect(node('S1').fill).toBeUndefined();
  });

  it('leaves a node with neither fill nor stroke as it was pasted', () => {
    // Arrange
    const document = pastedWith(shape({ name: 'group' }));

    // Act
    const { node } = runSnippet(document);

    // Assert
    expect(node('S1')).toEqual(shape({ name: 'group' }));
  });

  it('turns a sentinel’s alpha into opacity, on top of the opacity the node had', () => {
    // Arrange
    const document = pastedWith(
      shape({ fill: '#00000180' }),
      shape({ id: 'S2', fill: '#00000180', opacity: 0.5 }),
    );

    // Act
    const { node } = runSnippet(document);

    // Assert
    expect(node('S1')).toMatchObject({ fill: INK, opacity: 0.502 });
    expect(node('S2').opacity).toBe(0.251);
  });

  it('sets no opacity on an opaque node', () => {
    // Arrange
    const document = pastedWith(shape({ fill: '#000001FF' }));

    // Act
    const { node } = runSnippet(document);

    // Assert
    expect(node('S1').opacity).toBeUndefined();
  });

  it.each([
    ['three', '#001', undefined],
    ['four', '#0018', 0.533],
  ])('reads a sentinel Pen shortened to %s digits', (_, fill, opacity) => {
    // Arrange
    const palette = Array.from({ length: 17 }, (_unused, slot): [string, string] =>
      slot === 16 ? ['#112233', '#445566'] : ['#000000', '#000000'],
    );

    // Act
    const { node } = runSnippet(pastedWith(shape({ fill })), { palette });

    // Assert
    expect(node('S1').fill).toBe(INK);
    expect(node('S1').opacity).toBe(opacity);
  });

  it('gives a text the font variable holding its family, and its style’s letter spacing', () => {
    // Arrange
    const variables = {
      ...INK_VARIABLE,
      'font-body': { type: 'string', value: 'Inter' },
      'font-number': { type: 'number', value: 'Inter' },
      'label-family': { type: 'string', value: 'Inter' },
    };
    const text = shape({
      type: 'text',
      content: 'Words',
      fontFamily: 'Inter',
      fill: '#000101',
    });

    // Act
    const { node } = runSnippet(pastedWith(text), { variables, styles: [0, -0.4] });

    // Assert
    expect(node('S1')).toMatchObject({ fontFamily: '$font-body', letterSpacing: -0.4 });
  });

  it('leaves a family no variable holds, and adds no letter spacing for the plain style', () => {
    // Arrange
    const text = shape({
      type: 'text',
      content: 'Words',
      fontFamily: 'Comic Sans',
      fill: '#000001',
    });

    // Act
    const { node } = runSnippet(pastedWith(text));

    // Assert
    expect(node('S1').fontFamily).toBe('Comic Sans');
    expect(node('S1')).not.toHaveProperty('letterSpacing');
  });

  it('gives a shape no letter spacing, whatever its style', () => {
    // Arrange
    const document = pastedWith(shape({ fill: '#000101' }));

    // Act
    const { node } = runSnippet(document, { styles: [0, -0.4] });

    // Assert
    expect(node('S1')).not.toHaveProperty('letterSpacing');
  });

  it('takes the tile out of auto layout, so its page sits at its corner', () => {
    // Arrange
    const tiles = board();
    tiles.children![0]!.layout = 'vertical';

    // Act
    const { node } = runSnippet([onPage(tiles, paste('F1', LIGHT))]);

    // Assert
    expect(node('L1').layout).toBe('none');
  });

  it('places into a tile that holds nothing yet', () => {
    // Arrange
    const tiles = board();
    delete tiles.children![0]!.children;

    // Act
    const { node } = runSnippet([onPage(tiles, paste('F1', LIGHT))]);

    // Assert
    expect(node('L1').children!.map((c) => c.id)).toEqual(['F1']);
  });

  it('exports every placed tile in one call, as PNG at scale 1, for --verify to compare', () => {
    // Arrange
    const document = [onPage(board(), paste('F1', LIGHT), paste('F2', LIGHT_2))];

    // Act
    const { exported, exportCalls } = runSnippet(document);

    // Assert
    expect(exported).toEqual(['L1', 'D1', 'L2', 'D2']);
    expect(exportCalls).toEqual([['png', './out', { scale: 1 }]]);
  });

  it.each([
    ['holds a shape first', [shape({ fill: '#000001' })]],
    ['holds a text that is no marker', [shape({ type: 'text', content: 'Words' })]],
    ['holds an empty text', [shape({ type: 'text' })]],
    ['is empty', []],
  ])('refuses a pasted frame that %s, naming the frame', (_, children) => {
    // Arrange
    const stray: FakeNode = { id: 'F1', type: 'frame', name: 'Frame', children };

    // Act
    const run = () => runSnippet([onPage(board(), stray)]);

    // Assert
    expect(run).toThrow('no TILE: marker in pasted frame F1');
  });

  it.each([
    ['light', 'L1'],
    ['dark', 'D1'],
  ])('refuses a key whose %s tile the board lacks, naming the key', (_, missing) => {
    // Arrange
    const tiles = board();
    tiles.children = tiles.children!.filter((tile) => tile.id !== missing);

    // Act
    const run = () => runSnippet([onPage(tiles, paste('F1', LIGHT))]);

    // Assert
    expect(run).toThrow(`no light and dark tile named ${LIGHT}`);
  });

  it('leaves a marked frame inside an already placed Page alone', () => {
    // Arrange
    const tiles = board();
    tiles.children![0]!.children = [
      { id: 'OLD', type: 'frame', name: 'Page', children: [paste('F1', LIGHT)] },
    ];

    // Act
    const { printed, node } = runSnippet([onPage(tiles)]);

    // Assert
    expect(printed).toEqual([]);
    expect(node('OLD').children!.map((c) => c.id)).toEqual(['F1']);
  });

  it('leaves the pasted frame’s own fill alone', () => {
    // Arrange
    const pasted = { ...paste('F1', LIGHT), fill: '#000001' };

    // Act
    const { node } = runSnippet([onPage(board(), pasted)]);

    // Assert
    expect(node('F1')).toMatchObject({ name: 'Page', fill: '#000001' });
  });

  it('takes no node but a frame for a paste, whatever its name', () => {
    // Arrange
    const group: FakeNode = { id: 'G1', type: 'group', name: 'Frame', children: [] };

    // Act
    const { printed } = runSnippet([onPage(board(), group, paste('F1', LIGHT))]);

    // Assert
    expect(printed).toEqual([`L1 ${LIGHT}`]);
  });
});
