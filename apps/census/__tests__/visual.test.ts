import { describe, expect, it } from 'vitest';

import {
  appComponents,
  appModules,
  appVisual,
  indexDocs,
  indexStories,
  shotsOf,
  storyIdsOf,
  storyImports,
  storyParts,
  uiVisual,
  type Story,
} from '@/lib/collect/visual.ts';

const INDEX = {
  v: 5,
  entries: {
    'atoms-badge--neutral': {
      type: 'story',
      id: 'atoms-badge--neutral',
      importPath: '../../packages/ui/src/atoms/Badge/Badge.stories.tsx',
      tags: ['dev'],
    },
    'atoms-badge--docs': {
      type: 'docs',
      id: 'atoms-badge--docs',
      importPath: 'x.mdx',
      tags: [],
    },
    'screens-blog-home--latest': {
      type: 'story',
      id: 'screens-blog-home--latest',
      importPath: '../blog/app/_screens/home.stories.tsx',
      tags: ['dev', 'visual-diff:skip'],
    },
  },
};

describe('indexStories', () => {
  it('keeps stories, drops docs pages, and makes import paths repo-relative', () => {
    // Act
    const stories = indexStories(INDEX);

    // Assert
    expect(stories).toEqual([
      {
        id: 'atoms-badge--neutral',
        file: 'packages/ui/src/atoms/Badge/Badge.stories.tsx',
        skipped: false,
      },
      {
        id: 'screens-blog-home--latest',
        file: 'apps/blog/app/_screens/home.stories.tsx',
        skipped: true,
      },
    ]);
  });

  it('refuses a file that is not a Storybook index', () => {
    // Act & Assert
    expect(() => indexStories({ entries: 'none' })).toThrow(/index/);
  });
});

describe('indexDocs', () => {
  it('keeps the docs entry ids, and no story', () => {
    // Act
    const docs = indexDocs(INDEX);

    // Assert
    expect([...docs]).toEqual(['atoms-badge--docs']);
  });

  it('refuses a file that is not a Storybook index', () => {
    // Act & Assert
    expect(() => indexDocs(null)).toThrow(/index/);
  });
});

describe('shotsOf', () => {
  it('picks the desktop light screenshot of each story', () => {
    // Act
    const shots = shotsOf([
      'atoms__mobile__dark__atoms-badge--neutral.png',
      'atoms__desktop__dark__atoms-badge--neutral.png',
      'atoms__desktop__light__atoms-badge--neutral.png',
    ]);

    // Assert
    expect(shots).toEqual(
      new Map([['atoms-badge--neutral', 'atoms__desktop__light__atoms-badge--neutral']]),
    );
  });

  it('falls back to the first other baselined variant in sorted order', () => {
    // Act
    const shots = shotsOf([
      'atoms__mobile__light__atoms-badge--neutral.png',
      'atoms__desktop__dark__atoms-badge--neutral.png',
    ]);

    // Assert
    expect(shots.get('atoms-badge--neutral')).toBe(
      'atoms__desktop__dark__atoms-badge--neutral',
    );
  });

  it('names a screen story by its screens key', () => {
    // Act
    const shots = shotsOf(['screens__desktop__light__screens-blog-home--latest.png']);

    // Assert
    expect(shots.get('screens-blog-home--latest')).toBe(
      'screens__desktop__light__screens-blog-home--latest',
    );
  });
});

describe('storyIdsOf', () => {
  it('takes the story id from the end of each variant key', () => {
    // Act
    const ids = storyIdsOf([
      'atoms__desktop__light__atoms-badge--neutral.png',
      'screens__mobile__dark__screens-blog-home--latest',
    ]);

    // Assert
    expect([...ids].sort()).toEqual([
      'atoms-badge--neutral',
      'screens-blog-home--latest',
    ]);
  });
});

const badge: Story = {
  id: 'atoms-badge--neutral',
  file: 'packages/ui/src/atoms/Badge/Badge.stories.tsx',
  skipped: false,
};
const card: Story = {
  id: 'molecules-card--default',
  file: 'packages/ui/src/molecules/Card/Card.stories.tsx',
  skipped: false,
};
const skipped: Story = {
  id: 'atoms-spinner--default',
  file: 'packages/ui/src/atoms/Spinner/Spinner.stories.tsx',
  skipped: true,
};

describe('storyParts', () => {
  it('names the tile and the baseline a story lacks', () => {
    // Act
    const parts = storyParts([card], new Set(), new Set());

    // Assert
    expect(parts).toEqual([
      { storyId: 'molecules-card--default', missing: ['tile', 'baseline'] },
    ]);
  });

  it('never asks a skipped story for a baseline', () => {
    // Act
    const parts = storyParts([skipped], new Set(['atoms-spinner--default']), new Set());

    // Assert
    expect(parts).toEqual([{ storyId: 'atoms-spinner--default', missing: [] }]);
  });
});

describe('uiVisual', () => {
  const files = [
    'packages/ui/src/atoms/Badge/Badge.tsx',
    'packages/ui/src/atoms/Badge/Badge.stories.tsx',
    'packages/ui/src/molecules/Card/Card.tsx',
    'packages/ui/src/molecules/Card/Card.stories.tsx',
    'packages/ui/src/organisms/Shell/Shell.tsx',
    'packages/ui/src/index.ts',
    'packages/ui-extend/src/tokens.css',
  ];

  it('counts each component folder, and which are storied, tiled and baselined', () => {
    // Arrange
    const tiled = new Set(['atoms-badge--neutral', 'molecules-card--default']);
    const baselined = new Set(['atoms-badge--neutral']);

    // Act
    const visual = uiVisual(files, [badge, card], tiled, baselined, new Map());

    // Assert
    expect(visual.value.components).toEqual({
      total: 3,
      storied: 2,
      tiled: 2,
      baselined: 1,
      matched: 1,
    });
  });

  it('counts a tiled, baselined component as not matched when its story has a tile-mismatch gap', () => {
    // Arrange
    const tiled = new Set(['atoms-badge--neutral', 'molecules-card--default']);
    const baselined = new Set(['atoms-badge--neutral', 'molecules-card--default']);
    const drifted = new Set(['molecules-card--default']);

    // Act
    const visual = uiVisual(
      files,
      [badge, card],
      tiled,
      baselined,
      new Map(),
      new Map(),
      undefined,
      drifted,
    );

    // Assert
    expect(visual.value.components).toMatchObject({ tiled: 2, baselined: 2, matched: 1 });
  });

  it('names a component folder no story lives in', () => {
    // Act
    const visual = uiVisual(files, [badge, card], new Set(), new Set(), new Map());

    // Assert
    expect(visual.unstoried).toEqual(['Shell']);
  });

  it("counts a folder with no story of its own as storied when another component's story imports it", () => {
    // Arrange
    const imports = new Map([
      [badge.file, new Set(['packages/ui/src/organisms/Shell/Shell'])],
    ]);

    // Act
    const visual = uiVisual(files, [badge, card], new Set(), new Set(), imports);

    // Assert
    expect(visual.unstoried).toEqual([]);
  });

  it('lists each component by name and tier, with its story, its board and its baseline', () => {
    // Arrange
    const tiled = new Set(['atoms-badge--neutral', 'molecules-card--default']);
    const boards = new Map([
      ['atoms-badge--neutral', '01-atoms'],
      ['molecules-card--default', '02-molecules'],
    ]);
    const baselined = new Set(['atoms-badge--neutral']);

    // Act
    const visual = uiVisual(files, [badge, card], tiled, baselined, new Map(), boards);

    // Assert
    expect(visual.value.state === 'measured' && visual.value.inventory).toEqual([
      {
        name: 'Badge',
        tier: 'atoms',
        story: 'atoms-badge--neutral',
        tiled: true,
        board: '01-atoms',
        baselined: true,
      },
      {
        name: 'Card',
        tier: 'molecules',
        story: 'molecules-card--default',
        tiled: true,
        board: '02-molecules',
        baselined: false,
      },
      { name: 'Shell', tier: 'organisms', tiled: false, baselined: false },
    ]);
  });
});

describe('uiVisual docs and shot', () => {
  const files = [
    'packages/ui/src/atoms/Badge/Badge.tsx',
    'packages/ui/src/molecules/Card/Card.tsx',
  ];

  it("records the component's docs page and its desktop light shot", () => {
    // Arrange
    const baselines = ['atoms__desktop__light__atoms-badge--neutral.png'];
    const links = { docs: indexDocs(INDEX), shots: shotsOf(baselines) };

    // Act
    const visual = uiVisual(
      files,
      [badge],
      new Set(),
      storyIdsOf(baselines),
      new Map(),
      new Map(),
      links,
    );

    // Assert
    expect(visual.value.state === 'measured' && visual.value.inventory?.[0]).toEqual({
      name: 'Badge',
      tier: 'atoms',
      story: 'atoms-badge--neutral',
      tiled: false,
      baselined: true,
      docs: 'atoms-badge--docs',
      shot: 'atoms__desktop__light__atoms-badge--neutral',
    });
  });

  it('records neither when the index has no docs page and the story no baseline', () => {
    // Arrange
    const links = { docs: indexDocs(INDEX), shots: shotsOf([]) };

    // Act
    const visual = uiVisual(
      files,
      [card],
      new Set(),
      new Set(),
      new Map(),
      new Map(),
      links,
    );

    // Assert
    expect(visual.value.state === 'measured' && visual.value.inventory?.[1]).toEqual({
      name: 'Card',
      tier: 'molecules',
      story: 'molecules-card--default',
      tiled: false,
      baselined: false,
    });
  });
});

describe('appComponents', () => {
  it('lists every PascalCase export of a component file', () => {
    // Act
    const components = appComponents([
      {
        path: 'apps/blog/components/PostCard.tsx',
        source:
          'export function PostCard() {}\nexport const PostMeta = () => null;\nexport function usePost() {}',
      },
      {
        path: 'apps/blog/components/Feed.tsx',
        source: 'export default function Feed() {}',
      },
    ]);

    // Assert
    expect(components).toEqual([
      { name: 'PostCard', file: 'apps/blog/components/PostCard.tsx' },
      { name: 'PostMeta', file: 'apps/blog/components/PostCard.tsx' },
      { name: 'Feed', file: 'apps/blog/components/Feed.tsx' },
    ]);
  });

  it('skips route files, screen stories, stories and tests', () => {
    // Act
    const components = appComponents(
      [
        'apps/blog/app/page.tsx',
        'apps/blog/app/layout.tsx',
        'apps/blog/app/_screens/home.tsx',
        'apps/blog/components/Feed.stories.tsx',
        'apps/blog/__tests__/Feed.test.tsx',
      ].map((path) => ({ path, source: 'export function Page() {}' })),
    );

    // Assert
    expect(components).toEqual([]);
  });

  it('skips metadata image routes, which render an image response, not a page', () => {
    // Act
    const components = appComponents(
      [
        'apps/visual-diff-ui/app/report/[id]/compare/[key]/opengraph-image.tsx',
        'apps/blog/app/twitter-image.tsx',
        'apps/blog/app/icon.tsx',
        'apps/blog/app/icon2.tsx',
        'apps/blog/app/apple-icon.tsx',
      ].map((path) => ({ path, source: 'export default async function Image() {}' })),
    );

    // Assert
    expect(components).toEqual([]);
  });

  it('skips a loading-skeletons module, whose placeholders owe no story', () => {
    // Act
    const components = appComponents([
      {
        path: 'apps/census/lib/loading-skeletons.tsx',
        source: 'export function HomeLoading() {}\nexport function WorkspaceLoading() {}',
      },
    ]);

    // Assert
    expect(components).toEqual([]);
  });

  it('still lists the exports of a component file beside a loading-skeletons module', () => {
    // Act
    const components = appComponents([
      {
        path: 'apps/census/lib/loading-skeletons.tsx',
        source: 'export function HomeLoading() {}',
      },
      {
        path: 'apps/census/lib/Frame.tsx',
        source: 'export function Frame() {}',
      },
    ]);

    // Assert
    expect(components).toEqual([{ name: 'Frame', file: 'apps/census/lib/Frame.tsx' }]);
  });

  it('still lists a file only named like one, such as loading-skeletons-table', () => {
    // Act
    const components = appComponents([
      {
        path: 'apps/blog/components/loading-skeletons-table.tsx',
        source: 'export function SkeletonTable() {}',
      },
    ]);

    // Assert
    expect(components).toEqual([
      { name: 'SkeletonTable', file: 'apps/blog/components/loading-skeletons-table.tsx' },
    ]);
  });
});

describe('storyImports', () => {
  it("resolves relative and '@/' specifiers to repo paths without extension", () => {
    // Arrange
    const source = [
      "import { Feed } from '@/components/Feed';",
      "import { Card } from '../../components/Card.tsx';",
      "import { Badge } from '@gate/ui';",
    ].join('\n');

    // Act
    const targets = storyImports('apps/blog/app/_screens/home.stories.tsx', source);

    // Assert
    expect([...targets].sort()).toEqual([
      'apps/blog/components/Card',
      'apps/blog/components/Feed',
    ]);
  });
});

describe('appVisual', () => {
  const screen: Story = {
    id: 'screens-blog-home--latest',
    file: 'apps/blog/app/_screens/home.stories.tsx',
    skipped: false,
  };
  const components = [
    { name: 'Feed', file: 'apps/blog/components/Feed.tsx' },
    { name: 'PostCard', file: 'apps/blog/components/PostCard.tsx' },
  ];
  const imports = new Map([
    ['apps/blog/app/_screens/home.stories.tsx', new Set(['apps/blog/components/Feed'])],
  ]);
  const routes = {
    total: 1,
    loading: { own: 0, inherited: 0, none: 1 },
    error: { own: 1, inherited: 0, none: 0 },
    notFound: { own: 1, inherited: 0, none: 0 },
  };

  it('counts app components by the stories that import them, and the screens', () => {
    // Act
    const visual = appVisual('apps/blog', {
      components,
      imports,
      stories: [screen],
      tiled: new Set(),
      baselined: new Set(['screens-blog-home--latest']),
      routes,
    });

    // Assert
    expect(visual.value).toEqual({
      dimension: 'visual',
      state: 'measured',
      components: { total: 2, storied: 1, tiled: 0, baselined: 1, matched: 0 },
      screens: { stories: 1, tiled: 0, baselined: 1, matched: 0 },
      routes,
      inventory: [
        {
          name: 'screens-blog-home--latest',
          tier: 'screens',
          story: 'screens-blog-home--latest',
          tiled: false,
          baselined: true,
        },
      ],
    });
  });

  it('lists a tiled screen with the board its tile is on', () => {
    // Act
    const visual = appVisual('apps/blog', {
      components,
      imports,
      stories: [screen],
      tiled: new Set(['screens-blog-home--latest']),
      boards: new Map([['screens-blog-home--latest', '05-screens-blog-1']]),
      baselined: new Set(),
    });

    // Assert
    expect(visual.value.state === 'measured' && visual.value.inventory).toEqual([
      {
        name: 'screens-blog-home--latest',
        tier: 'screens',
        story: 'screens-blog-home--latest',
        tiled: true,
        board: '05-screens-blog-1',
        baselined: false,
      },
    ]);
  });

  it("records a screen's shot by its screens key, and no docs page it lacks", () => {
    // Arrange
    const baselines = [
      'screens__mobile__light__screens-blog-home--latest.png',
      'screens__desktop__light__screens-blog-home--latest.png',
    ];

    // Act
    const visual = appVisual('apps/blog', {
      components,
      imports,
      stories: [screen],
      tiled: new Set(),
      baselined: storyIdsOf(baselines),
      links: { docs: indexDocs(INDEX), shots: shotsOf(baselines) },
    });

    // Assert
    expect(visual.value.state === 'measured' && visual.value.inventory).toEqual([
      {
        name: 'screens-blog-home--latest',
        tier: 'screens',
        story: 'screens-blog-home--latest',
        tiled: false,
        baselined: true,
        shot: 'screens__desktop__light__screens-blog-home--latest',
      },
    ]);
  });

  it('records the docs page of a screen whose index has one', () => {
    // Act
    const visual = appVisual('apps/blog', {
      components,
      imports,
      stories: [screen],
      tiled: new Set(),
      baselined: new Set(),
      links: { docs: new Set(['screens-blog-home--docs']), shots: new Map() },
    });

    // Assert
    expect(visual.value.state === 'measured' && visual.value.inventory?.[0]?.docs).toBe(
      'screens-blog-home--docs',
    );
  });

  it('names each app component no story imports', () => {
    // Act
    const visual = appVisual('apps/blog', {
      components,
      imports,
      stories: [screen],
      tiled: new Set(),
      baselined: new Set(),
      routes,
    });

    // Assert
    expect(visual.unstoried).toEqual(['PostCard']);
  });

  it('names a component once when two files export the same name', () => {
    // Act
    const visual = appVisual('apps/blog', {
      components: [
        ...components,
        { name: 'PostCard', file: 'apps/blog/components/old/PostCard.tsx' },
      ],
      imports,
      stories: [screen],
      tiled: new Set(),
      baselined: new Set(),
      routes,
    });

    // Assert
    expect(visual.unstoried).toEqual(['PostCard']);
  });
});

describe('appVisual with a tile-mismatch gap', () => {
  it('counts the drifted screen, and the component it judges, as not matched', () => {
    // Arrange
    const shot = 'screens-blog-home--latest';
    const inputs = {
      components: [{ name: 'Feed', file: 'apps/blog/components/Feed.tsx' }],
      imports: new Map([
        [
          'apps/blog/app/_screens/home.stories.tsx',
          new Set(['apps/blog/components/Feed']),
        ],
      ]),
      stories: [
        { id: shot, file: 'apps/blog/app/_screens/home.stories.tsx', skipped: false },
      ],
      tiled: new Set([shot]),
      baselined: new Set([shot]),
      drifted: new Set([shot]),
    };

    // Act
    const visual = appVisual('apps/blog', inputs);

    // Assert
    expect(visual.value.state === 'measured' && visual.value.components).toMatchObject({
      tiled: 1,
      baselined: 1,
      matched: 0,
    });
    expect(visual.value.state === 'measured' && visual.value.screens).toEqual({
      stories: 1,
      tiled: 1,
      baselined: 1,
      matched: 0,
    });
  });
});

describe('appVisual without screens or routes', () => {
  it('leaves screens and routes out of the value', () => {
    // Act
    const visual = appVisual('apps/census', {
      components: [],
      imports: new Map(),
      stories: [],
      tiled: new Set(),
      baselined: new Set(),
    });

    // Assert
    expect(visual.value).toEqual({
      dimension: 'visual',
      state: 'measured',
      components: { total: 0, storied: 0, tiled: 0, baselined: 0, matched: 0 },
      inventory: [],
    });
  });
});

describe('appModules', () => {
  it('lists the value imports and re-exports a module makes, and the components it renders', () => {
    // Arrange
    const source = [
      "import { Feed } from '@/components/Feed';",
      "import {\n  Card,\n  type CardProps,\n} from '../../components/Card.tsx';",
      "import type { Post } from '@/lib/post';",
      "import { type Tag } from '@/lib/tag';",
      "export { Shell } from './Shell';",
      "export type { Theme } from './theme';",
      "import { Badge } from '@gate/ui';",
      "const Scene = dynamic(() => import('./Scene'));",
      'export const Home = (p: Array<Post>) => <Feed posts={useState<Post>()}><Card /></Feed>;',
    ].join('\n');

    // Act
    const modules = appModules([{ path: 'apps/blog/app/_screens/home.tsx', source }]);

    // Assert
    const home = modules.get('apps/blog/app/_screens/home');
    expect([...(home?.imports ?? [])].sort()).toEqual([
      'apps/blog/app/_screens/Shell',
      'apps/blog/components/Card',
      'apps/blog/components/Feed',
    ]);
    expect([...(home?.renders ?? [])].sort()).toEqual(['Card', 'Feed']);
  });

  it('names a folder index module by its folder', () => {
    // Act
    const modules = appModules([
      { path: 'apps/blog/components/Feed/index.ts', source: "export * from './Feed';" },
    ]);

    // Assert
    expect([...(modules.get('apps/blog/components/Feed')?.imports ?? [])]).toEqual([
      'apps/blog/components/Feed/Feed',
    ]);
  });
});

describe('appVisual through a screen story', () => {
  const STORY = 'apps/blog/app/_screens/home.stories.tsx';
  const screen: Story = { id: 'screens-blog-home--latest', file: STORY, skipped: false };
  const other: Story = {
    id: 'screens-blog-post--latest',
    file: 'apps/blog/app/_screens/post.stories.tsx',
    skipped: false,
  };
  const component = (name: string, file = `apps/blog/components/${name}.tsx`) => ({
    name,
    file,
  });
  const storied = (
    components: { name: string; file: string }[],
    files: { path: string; source: string }[],
    stories: Story[] = [screen],
    tiled: ReadonlySet<string> = new Set(),
  ) => {
    const imports = new Map(
      files
        .filter((f) => f.path.endsWith('.stories.tsx'))
        .map((f) => [f.path, storyImports(f.path, f.source)]),
    );
    return appVisual('apps/blog', {
      components,
      imports,
      modules: appModules(files),
      stories,
      tiled,
      baselined: new Set(),
    });
  };

  it('counts a component the story imports directly, as before', () => {
    // Act
    const visual = storied(
      [component('Feed')],
      [{ path: STORY, source: "import { Feed } from '@/components/Feed';" }],
    );

    // Assert
    expect(visual.unstoried).toEqual([]);
  });

  it('counts a component rendered by one the story renders', () => {
    // Act
    const visual = storied(
      [component('Feed'), component('PostCard')],
      [
        { path: STORY, source: "import { Feed } from '@/components/Feed';\n<Feed />" },
        {
          path: 'apps/blog/components/Feed.tsx',
          source:
            "import { PostCard } from './PostCard';\nexport const Feed = () => <PostCard />;",
        },
        {
          path: 'apps/blog/components/PostCard.tsx',
          source: 'export const PostCard = () => null;',
        },
      ],
    );

    // Assert
    expect(visual.unstoried).toEqual([]);
  });

  it('counts a component two components deep, through relative and @/ specifiers', () => {
    // Act
    const visual = storied(
      [
        component('Feed'),
        component('PostCard'),
        component('Tag', 'apps/blog/lib/ui/Tag.tsx'),
      ],
      [
        {
          path: STORY,
          source: "import { Feed } from '../../components/Feed';\n<Feed />",
        },
        {
          path: 'apps/blog/components/Feed.tsx',
          source: "import { PostCard } from '@/components/PostCard';\n<PostCard />",
        },
        {
          path: 'apps/blog/components/PostCard.tsx',
          source: "import { Tag } from '../lib/ui/Tag.tsx';\n<Tag label='x' />",
        },
        { path: 'apps/blog/lib/ui/Tag.tsx', source: 'export const Tag = () => null;' },
      ],
    );

    // Assert
    expect(visual.unstoried).toEqual([]);
  });

  it('follows a re-export', () => {
    // Act
    const visual = storied(
      [component('PostCard', 'apps/blog/components/cards/PostCard.tsx')],
      [
        {
          path: STORY,
          source: "import { PostCard } from '@/components/cards';\n<PostCard />",
        },
        {
          path: 'apps/blog/components/cards/index.ts',
          source: "export { PostCard } from './PostCard';",
        },
        {
          path: 'apps/blog/components/cards/PostCard.tsx',
          source: 'export const PostCard = () => null;',
        },
      ],
    );

    // Assert
    expect(visual.unstoried).toEqual([]);
  });

  it('ends on an import cycle', () => {
    // Act
    const visual = storied(
      [component('A'), component('Bee'), component('Cee')],
      [
        { path: STORY, source: "import { A } from '@/components/A';\n<A />" },
        {
          path: 'apps/blog/components/A.tsx',
          source: "import { Bee } from './Bee';\n<Bee />",
        },
        {
          path: 'apps/blog/components/Bee.tsx',
          source: "import { A } from './A';\n<A />",
        },
      ],
    );

    // Assert
    expect(visual.unstoried).toEqual(['Cee']);
  });

  it('does not count a component reached only through a type-only import', () => {
    // Act
    const visual = storied(
      [component('Feed'), component('PostCard')],
      [
        { path: STORY, source: "import { Feed } from '@/components/Feed';\n<Feed />" },
        {
          path: 'apps/blog/components/Feed.tsx',
          source: "import type { PostCard } from './PostCard';\n<PostCard />",
        },
      ],
    );

    // Assert
    expect(visual.unstoried).toEqual(['PostCard']);
  });

  it('does not count a component behind a dynamic import', () => {
    // Act
    const visual = storied(
      [component('Pyramid'), component('Scene')],
      [
        {
          path: STORY,
          source: "import { Pyramid } from '@/components/Pyramid';\n<Pyramid />",
        },
        {
          path: 'apps/blog/components/Pyramid.tsx',
          source: "const Scene = dynamic(() => import('./Scene'));\n<Scene />",
        },
      ],
    );

    // Assert
    expect(visual.unstoried).toEqual(['Scene']);
  });

  it('does not count a reached component no reached module renders', () => {
    // Act
    const visual = storied(
      [component('Feed'), component('Unused')],
      [
        { path: STORY, source: "import { Feed } from '@/components/Feed';\n<Feed />" },
        {
          path: 'apps/blog/components/Feed.tsx',
          source: "import { Unused } from './Unused';\nexport const Feed = () => null;",
        },
      ],
    );

    // Assert
    expect(visual.unstoried).toEqual(['Unused']);
  });

  it("does not walk another workspace's modules", () => {
    // Act
    const visual = storied(
      [component('PostCard')],
      [
        {
          path: STORY,
          source: "import { Thing } from '../../../manual/components/Thing';\n<Thing />",
        },
        {
          path: 'apps/manual/components/Thing.tsx',
          source:
            "import { PostCard } from '../../blog/components/PostCard';\n<PostCard />",
        },
      ],
    );

    // Assert
    expect(visual.unstoried).toEqual(['PostCard']);
  });

  it('does not walk from a test', () => {
    // Act
    const visual = storied(
      [component('Feed')],
      [
        {
          path: 'apps/blog/__tests__/feed.test.tsx',
          source: "import { Feed } from '@/components/Feed';\n<Feed />",
        },
      ],
    );

    // Assert
    expect(visual.unstoried).toEqual(['Feed']);
  });

  it('judges a component reached through several stories by all of them', () => {
    // Arrange
    const files = [
      { path: STORY, source: "import { Feed } from '@/components/Feed';\n<Feed />" },
      { path: other.file, source: "import { Feed } from '@/components/Feed';\n<Feed />" },
      {
        path: 'apps/blog/components/Feed.tsx',
        source: "import { PostCard } from './PostCard';\n<PostCard />",
      },
    ];

    // Act
    const visual = storied(
      [component('PostCard')],
      files,
      [screen, other],
      new Set([screen.id]),
    );

    // Assert
    expect(visual.value.state === 'measured' && visual.value.components).toEqual({
      total: 1,
      storied: 1,
      tiled: 0,
      baselined: 0,
      matched: 0,
    });
  });
});
