## Why

Census reports 69 unused files (measurement of commit 64d7a2c, 29 Dec 2026). 60 of them are Storybook stories and `.mdx` pages: Storybook and the blog load them through a glob, which no import states, so fallow cannot see them. The figure went up by 21 in 30 days without one dead file being added, and a real one would be lost among them.

It also makes false work: the refactor targets ask to "remove 11 unused exports" from `apps/census/app/_screens/Workspace.stories.tsx`, whose exports are its stories.

## Task

- [ ] Declare as `entry` in `.fallowrc.json`, each with its reason in the comment above the list, as the others there are:
  - the screen stories: `apps/*/app/_screens/**/*.stories.tsx`
  - the Storybook docs pages: `apps/storybook/src/docs/**/*.mdx`
  - the blog's posts: `apps/blog/content/posts/*.mdx`
- [ ] Use the narrowest glob the loader itself uses. Check each against what reads it (`packages/storybook-kit`'s story globs, the blog's post loader) instead of copying the three above on trust.
- [ ] Add `@fontsource/google-sans` to `ignoreDependencies`: it is the provenance record of a self-hosted face, as the other three `@fontsource` entries are. Extend the comment that names them.
- [ ] Leave every other unused file reported. About nine remain, among them `scripts/pen/*.js`, two CSS fixtures and `apps/e2e/playwright.docs.config.ts`. List what remains in the PR body, with one line each on whether something runs it.

Two versions of fallow read this file: the one in the root `package.json`, and the one census pins and runs through `npx` (3.36.0 in the measurement). Check the result with both.

## Acceptance criteria

- [ ] No `.stories.tsx` and no `.mdx` file is in `unused_files`, with both versions.
- [ ] Control: a new file under `apps/census/lib/` that nothing imports is still reported. Say so in the PR body; do not commit it.
- [ ] `pnpm health:check` and the tests of any config you touch are green.
- [ ] One line in `CHANGELOG.md` under `## Unreleased`.

## Out of scope

- Deleting any file or export.
- `ignorePatterns`, which would hide what those files import.
- Changing the version of fallow, or how census sorts its findings (`apps/census/lib/dead-code-view.ts`).
- `apps/census/measurement.json`: the next measurement updates it.
