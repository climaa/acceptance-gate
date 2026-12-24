// The plugin Storybook's own init installs. Its addon rule finds none to check here:
// they are listed in @gate/storybook-kit, whose `checks/workspace.ts` holds each one
// to this app's package.json.
import tsParser from '@typescript-eslint/parser';
import storybook from 'eslint-plugin-storybook';

const config = [
  // `eslint .` lints everything not ignored. These are build output, never sources.
  { ignores: ['storybook-static/**', '.turbo/**'] },
  ...storybook.configs['flat/recommended'],
  // The plugin's configs reach `.storybook/main.ts` and, later, `*.stories.tsx`;
  // the default parser reads neither.
  { files: ['**/*.{ts,tsx}'], languageOptions: { parser: tsParser } },
];

export default config;
