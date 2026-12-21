import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { visualHeadline } from '@/lib/assemble.ts';
import { mayShift } from '@/lib/collect/may-shift.ts';
import { deriveGaps } from '@/lib/gaps.ts';
import { sample } from './sample';

/** The `[line, cause]` of each row found in one file. */
const found = (source: string, file = 'app/page.tsx') =>
  mayShift([file], () => source).map(({ line, cause }) => [line, cause]);
const inMdx = (source: string) => found(source, 'content/post.mdx');

const IMAGE = 'image-without-size';
const SUSPENSE = 'suspense-without-fallback';

describe('an <img>', () => {
  it.each([
    ['states both dimensions', '<img src="a.png" width={2} height="1" />', []],
    ['states no dimension', '<img src="a.png" />', [[1, IMAGE]]],
    ['states its width alone', '<img src="a.png" width={2} />', [[1, IMAGE]]],
    ['states its height alone', '<img src="a.png" height={1} />', [[1, IMAGE]]],
    ['spreads its props', '<img src="a.png" {...props} />', []],
    ['is another library’s', '<motion.img src="a.png" />', []],
    ['is only named by a longer tag', '<imgs /> ', []],
  ])('that %s', (_, tag, rows) => {
    // Act
    const read = [found(`const a = ${tag};`), inMdx(tag)];

    // Assert
    expect(read).toEqual([rows, rows]);
  });

  it('over several lines is named by the line it opens on', () => {
    // Arrange
    const tag = '<img\n  src="a.png"\n  alt="a > b"\n  width={2}\n/>';

    // Act
    const read = [found(`const a = (\n  ${tag}\n);`), inMdx(`Text.\n\n${tag}\n`)];

    // Assert
    expect(read).toEqual([[[2, IMAGE]], [[3, IMAGE]]]);
  });

  it('is read past an arrow function in its attributes', () => {
    // Arrange
    const source = '<img onLoad={() => done()} width={2} height={1} />';

    // Act
    const read = [found(`const a = ${source};`), inMdx(source)];

    // Assert
    expect(read).toEqual([[], []]);
  });

  it('in a comment or a string is no tag', () => {
    // Arrange
    const source = [
      '/** An `<img>` here. */',
      '// <img src="a.png" />',
      "const text = '<img>';",
      'const a = <p>{/* <img src="a.png" /> */}</p>;',
      'const b = <img src="b.png" />;',
    ].join('\n');

    // Act
    const rows = found(source);

    // Assert
    expect(rows).toEqual([[5, IMAGE]]);
  });
});

describe('an <img> in MDX', () => {
  it.each([
    ['a fence', '```html\n<img src="a.png" />\n```'],
    ['an empty fence', '```\n```'],
    ['an empty fence before a full one', '```js\n```\n\n```\n<img />\n```'],
    ['a fence with Windows line ends', '```\r\n<img />\r\n```\r'],
    ['a fence in a quote', '> ```\n> <img />\n> ```'],
    ['a fence that holds the other kind', '```\n~~~\n<img />\n```'],
    ['a fence that holds an opening one', '```md\n```js\n<img />\n```'],
    ['a code span of three backticks', '```<img />``` is the tag.'],
    ['the frontmatter', '---\ntitle: "<img />"\n---'],
    ['an empty frontmatter', '---\n---'],
    ['a fence of tildes', '~~~\n<img src="a.png" />\n~~~'],
    ['a longer fence that holds a shorter one', '````\n```\n<img />\n```\n<img />\n````'],
    ['a fence in a list', '- ```html\n  <img src="a.png" />\n  ```'],
    ['a code span', 'The `<img src="a.png" />` tag.'],
    ['a code span that holds a backtick', 'The ``<img alt="`" />`` tag.'],
    ['a comment', '{/* <img src="a.png" />\n<img /> */}'],
    ['an escape', 'The \\<img /> tag.'],
  ])('inside %s is not read, and the one after it keeps its line', (_, unread) => {
    // Arrange
    const line = unread.split('\n').length + 2;

    // Act
    const rows = inMdx(`${unread}\n\n<img src="b.png" />\n`);

    // Assert
    expect(rows).toEqual([[line, IMAGE]]);
  });

  it('is not read in a fence nothing closes', () => {
    // Act
    const rows = inMdx('Text.\n\n```\n<img src="a.png" />\n');

    // Assert
    expect(rows).toEqual([]);
  });

  it('is read between two stray backticks of different paragraphs', () => {
    // Act
    const rows = inMdx('One ` here.\n\n<img src="a.png" />\n\nAnother ` there.');

    // Assert
    expect(rows).toEqual([[3, IMAGE]]);
  });

  it('is read among prose that is no TypeScript', () => {
    // Act
    const rows = inMdx(
      "It's 1 < 2 {x}.\n\n<img src='a.png' />\n\nDon't {/* stop */} it's.",
    );

    // Assert
    expect(rows).toEqual([[3, IMAGE]]);
  });
});

describe('a <Suspense>', () => {
  it.each([
    ['a null fallback', '<Suspense fallback={null}><A /></Suspense>', [[1, SUSPENSE]]],
    ['no fallback', '<Suspense><A /></Suspense>', [[1, SUSPENSE]]],
    [
      'no fallback, by React’s name',
      '<React.Suspense></React.Suspense>',
      [[1, SUSPENSE]],
    ],
    ['another library’s name', '<Other.Suspense></Other.Suspense>', []],
    ['a real fallback', '<Suspense fallback={<Skeleton />}><A /></Suspense>', []],
    ['spread props', '<Suspense {...props}><A /></Suspense>', []],
  ])('with %s', (_, tag, rows) => {
    // Act
    const read = [found(`const a = ${tag};`), inMdx(tag)];

    // Assert
    expect(read).toEqual([rows, rows]);
  });

  it('is read beside the images it holds and its fallback draws', () => {
    // Arrange
    const source = [
      'const a = (',
      '  <Suspense',
      '    fallback={<img src="a.png" />}',
      '  >',
      '    <Suspense fallback={null}>',
      '      <img src="b.png" />',
      '    </Suspense>',
      '  </Suspense>',
      ');',
    ].join('\n');

    // Act
    const rows = found(source);

    // Assert
    expect(rows).toEqual([
      [3, IMAGE],
      [5, SUSPENSE],
      [6, IMAGE],
    ]);
  });
});

describe('the files read', () => {
  it('are the ones a page is served from', () => {
    // Arrange
    const served = ['app/page.tsx', 'src/Old.jsx', 'content/post.mdx'];
    const left = [
      'lib/a.ts',
      'README.md',
      'app/_screens/Home.tsx',
      '__tests__/page.tsx',
      'src/Button.test.tsx',
      'src/Button.spec.jsx',
      'src/Button.stories.tsx',
      'src/Docs.stories.mdx',
    ];
    const read: string[] = [];

    // Act
    const rows = mayShift([...left, ...served], (file) => {
      read.push(file);
      return '<img />';
    });

    // Assert
    expect(read).toEqual(served);
    expect(rows.map((row) => row.file)).toEqual(served);
  });
});

describe('the blog’s posts', () => {
  it('state both dimensions of every <img>, so no late image moves the text', () => {
    // Arrange
    const dir = path.resolve(import.meta.dirname, '../../blog/content/posts');
    const posts = readdirSync(dir).filter((file) => file.endsWith('.mdx'));

    // Act
    const rows = mayShift(posts, (file) => readFileSync(path.join(dir, file), 'utf8'));

    // Assert
    expect(posts).not.toEqual([]);
    expect(rows.filter(({ cause }) => cause === IMAGE)).toEqual([]);
  });
});

describe('the rows in a measurement', () => {
  /** The sample with a line that may shift in every measured Visual. */
  function withRows() {
    const { measurement } = structuredClone(sample());
    const rows = [{ file: 'app/page.tsx', line: 1, cause: IMAGE }];
    const visuals = measurement.workspaces.map((ws) => ws.dimensions.visual);
    for (const visual of visuals.filter((v) => v.state === 'measured'))
      Object.assign(visual, { mayShift: rows });
    return measurement;
  }

  it('open no gap', () => {
    // Arrange
    const before = deriveGaps(sample().measurement.workspaces, {});

    // Act
    const gaps = deriveGaps(withRows().workspaces, {});

    // Assert
    expect(gaps).toEqual(before);
  });

  it('leave the Visual headline as it was', () => {
    // Arrange
    const before = visualHeadline(sample().measurement);

    // Act
    const headline = visualHeadline(withRows());

    // Assert
    expect(before).not.toBeNull();
    expect(headline).toBe(before);
  });
});
