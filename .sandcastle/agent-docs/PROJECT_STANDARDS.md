# Project standards

What holds in this repository alone, beside the rules every repository shares
(`CODING_STANDARDS.md`). Where the two disagree, this file wins.

- Workspaces: `apps/{blog,census,e2e,manual,storybook,visual-diff-ui}` and
  `packages/{e2e-kit,links,logger,manual-kit,next-kit,storybook-kit,tsconfig,ui,ui-extend,visual-diff}`.
- This repository is **public** and keeps the core its child projects copy. Everything
  in it is English, and nothing in it names a private source.
- `packages/ui` is edited here. A new component goes in `packages/ui-extend` unless
  every child project needs it.
- The token sheet is `packages/ui-extend/src/tokens.css`. The contrast blocks in
  `packages/ui-extend/src/__tests__/tokens.test.ts` are an interim exception to "contrast
  is axe's", marked provisional there.
- The blog's pre-hydration script is `apps/blog/lib/theme.ts`.
- `src/fonts/og/` holds a TTF, the one exemption from woff2: the OG image renderer
  reads no woff2.
