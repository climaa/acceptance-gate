# This repository's own

What a pixel perfect session needs to know about this repository alone. `SKILL.md` and
`scripts/` are the same in every project that shares them; this file is each one's.

- **Console.** `http://127.0.0.1:3300`, served by `apps/visual-diff-ui`.
- **Token sheet.** `packages/ui-extend/src/tokens.css`.

## Where the CSS lives

| Tier                                           | Edit                                                                                                                             |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `atoms`, `molecules`, `organisms`, `templates` | The component's CSS in `packages/ui/src/<tier>/` or `packages/ui-extend/src/<tier>/`, beside the `source` the script printed     |
| `screens`                                      | The app's CSS: `apps/visual-diff-ui/app/styles/*.css` and `app/globals.css` for the console, for the component the story renders |

- **Weights need their family.** `packages/ui-extend/src/__tests__/tokens.test.ts` for the design
  system's sheets, and `apps/visual-diff-ui/__tests__/styles.test.ts` for the console's, read
  every rule that declares a `font-weight`. They require the weight to be a token and resolve
  the family from the **same rule**, assuming the sans when none is declared. A weight on a
  rule without its `font-family` fails if that family ships no face at that weight.

## Worked example

`atoms__desktop__light__atoms-badge--accent`, read from
`/set/baselines/shot/atoms__desktop__light__atoms-badge--accent`:

```text
ink rows, tile → shot (1 vs 1 runs)
   1  10–20      9–18       -1
```

- **Rows.** The label's ink starts at 9 in the shot against 10 in the tile, and ends at 18 against 20. The shot's ink is 10 rows tall to the tile's 11. A top-edge pair reads `+1` when aligned, so the shot sits two rows high, and its line is one row shorter.
- **Columns.** The ink spans 24 px in the shot against 25 in the tile.
- **Naming.** Two rows high at the top edge and a shorter line point at the badge's vertical padding and its line-height. A narrower word at the same rows points at a weight or a tracking. The tile's `padding`, `lineHeight`, `fontWeight` and `letterSpacing` decide which, set beside the tokens `packages/ui/src/atoms/Badge` uses.
- **Classifying.** The badge's `padding-top` is exempt in the token ledger as a "pill half-step". A tile value below it is listed for the owner, not fixed.
