// `ui-extend` lints by this same config, through `@gate/ui/eslint`.
//
// Tier names are read from policy.mjs and never copied here: `UI_TIERS` is the
// capture matrix's tiers that are folders of `packages/ui/src` — all of `TIERS` but
// `screens`, which is the console's own pages — so adding a design-system tier
// there extends this rule with no edit in this file.
import { UI_TIERS } from '@gate/visual-diff/policy';
import tsParser from '@typescript-eslint/parser';
import boundaries from 'eslint-plugin-boundaries';
import reactHooks from 'eslint-plugin-react-hooks';

const barrelOf = (tier) => `${tier}-barrel`;

// Two element types per tier: one per component folder (`src/<tier>/<Name>/`), plus
// the tier root — `src/<tier>/index.ts`, the barrel — as an element of its own.
// Without that second descriptor the barrel matches no element at all and a barrel
// re-exporting across tiers goes unchecked, which is the violation most worth
// catching. Element patterns match folders, so the barrel is addressed by its
// directory rather than by a `*.ts` glob.
const elements = UI_TIERS.flatMap((tier) => [
  { type: tier, pattern: `src/${tier}/**/*` },
  { type: barrelOf(tier), pattern: `src/${tier}` },
]);

const allowFrom = (fromType, toTypes) => ({
  from: { element: { type: fromType } },
  allow: { to: { element: { types: { anyOf: toTypes } } } },
});

// atoms ← molecules ← organisms ← templates: a component may depend on its own
// tier and on the tiers before it in UI_TIERS, reached either directly or through
// those tiers' barrels. A later tier is an error via `default: 'disallow'` below,
// which is the direction the layering exists to forbid — a molecule can never
// import an organism.
//
// The same tier is allowed on purpose: composition within a tier is how the board
// draws it (a card molecule holding smaller molecules), so a rule forbidding it
// would make components the inventory names unbuildable. What stays a violation is
// reaching a sibling through the tier's own barrel — the barrel is allowed to
// re-export its tier, but that allowance is granted to the barrel element, never
// to a component importing from it.
const policies = UI_TIERS.flatMap((tier, index) => {
  const innerTypes = UI_TIERS.slice(0, index).flatMap((inner) => [
    inner,
    barrelOf(inner),
  ]);
  // The barrel and its components reach exactly the same set; only the direction
  // they may be reached *from* differs, which is what keeps sibling-via-barrel out.
  const reachableTypes = [tier, ...innerTypes];

  return [allowFrom(barrelOf(tier), reachableTypes), allowFrom(tier, reachableTypes)];
});

// The same direction for a component of `ui-extend`, which reaches the shared ones by
// package name: a specifier the resolver above cannot place, so `boundaries` never
// sees the edge. The package's own name is refused with the later tiers, since it is
// every tier at once.
const acrossPackages = UI_TIERS.map((tier, index) => ({
  files: [`src/${tier}/**/*.{ts,tsx}`],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          {
            regex: `^@[\\w-]+/ui(/(${['index', ...UI_TIERS.slice(index + 1)].join('|')}))?$`,
            message: `One of the ${tier} may import a shared component of its own tier or an earlier one, by that tier's path.`,
          },
        ],
      },
    ],
  },
}));

const config = [
  // `eslint .` lints everything not ignored. These are never sources.
  { ignores: ['node_modules/**', '.turbo/**', 'coverage/**'] },
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { parser: tsParser },
    plugins: { boundaries },
    settings: {
      // The default resolver only knows .js; without this every local import
      // resolves to nothing and the layering rule passes by never seeing an edge.
      'import/resolver': { node: { extensions: ['.ts', '.tsx'] } },
      'boundaries/elements': elements,
    },
    rules: {
      'boundaries/dependencies': ['error', { default: 'disallow', policies }],
    },
  },
  ...acrossPackages,
  {
    // Two rules by name, not the plugin's recommended set. That set adds the React
    // Compiler's rules, which report 9 problems here, in ThemeToggle, PanZoom and
    // Sidebar: each one asks for a refactor of code that works.
    //
    // Stories are left out because `rules-of-hooks` goes by name: to it the
    // `withThemeReset` decorator of ThemeToggle.stories.tsx is neither a component
    // nor a hook, so its effect is refused, though Storybook calls it in a render.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['**/*.stories.tsx'],
    languageOptions: { parser: tsParser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
];

export default config;
