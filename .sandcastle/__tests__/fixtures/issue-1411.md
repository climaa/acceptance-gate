## Gap

`SetContents` in `apps/visual-diff-ui/app/set/[label]/page.tsx` chooses between the set, the corpus's empty state and a 404. No test reaches it: it is on the frozen CRAP list at 42. Read at `918ef15`, 27 Dec 2026.

## What the tests hold

Next refuses an export of its own from a `page.tsx`, so first move `SetContents` as it is, comments included, to `apps/visual-diff-ui/components/SetContents.tsx`, and import it from the page. Then, in `apps/visual-diff-ui/__tests__/set-contents.test.tsx`, await the component and read what it returns, with the four readers mocked:

- [x] a set with shots is handed to `SetTemplate` with its registry entry and the filter the query names
- [x] a set with no registry entry is handed over with `set: null`
- [x] the corpus's shots come with the corpus, and any other set's with `corpus: null`
- [x] `baselines` with no shots draws the empty state and does not call `notFound`
- [x] any other label with no shots calls `notFound`

## Traps

- `SetContents` stays inside the page's `<Suspense>`, and `params` and `searchParams` are awaited inside it, never in the page: otherwise the route loses its static shell.
- `generateMetadata` stays in the page.
- A bug found on the way is not fixed here: one test pins what the code does today, with a comment, and the PR's body names it.

## Done when

- [ ] The move changes no line of the function's body, and `pnpm build` still lists `/set/[label]` as partially prerendered.
- [ ] `SetContents` is gone from `scripts/gate/crap-frozen.json`, written by `node scripts/crap-gate.mjs --freeze` after `pnpm turbo run test` and `pnpm test:sandcastle`, never by hand. The commit names every entry that changed.
- [ ] Every case has `// Arrange`, `// Act` and `// Assert`.
- [ ] Each behaviour above was broken once in the source, turned a test red, and was restored.
- [ ] `pnpm gate` is green.

## Do not touch

Any other route, `apps/e2e/features/`, `packages/visual-diff/__baselines__/`.
