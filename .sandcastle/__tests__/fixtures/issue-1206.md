### Context

Two latent defects in `packages/ui` that a child repository hit when it published a tour whose step marks a toolbar across the whole still, on a Spanish page. Fixed there first; this brings the same two changes here.

1. **`StillFigure` clips half a callout's circle when the box it marks touches an edge.** `packages/ui/src/molecules/StillFigure/StillFigure.tsx` places each marker at its box's corner as `left`/`top` percentages, and `.ds-still-figure__callout` centres the marker on that point (`translate: -50% -50%`). The figure is `overflow: hidden`, so for a box at `x: 0` or `y: 0`, or flush with the right or bottom edge, half the circle is cut off.
2. **`TourStep` hard-codes "Checked at merge by “…”" in English** (`packages/ui/src/organisms/TourStep/TourStep.tsx`, `CheckedBlock`). This repository's manual is English-only, so nothing reads wrong today. But the label is the one string in the component that a page cannot word.

### Task

- [ ] `StillFigure` passes each marker's corner as the custom properties `--ds-callout-x` and `--ds-callout-y`, in shares of the still, instead of `left`/`top`. `StillFigure.css` places the marker with `left: clamp(var(--ds-callout-inset), var(--ds-callout-x), calc(100% - var(--ds-callout-inset)))` and the same for `top`, where `--ds-callout-inset: calc(1.75rem / 2 + 3px)` is half the marker plus its widest ring (the current ring is 3px). The outline (`boxStyle`) is left as it is. The comment says why.
- [ ] Update the `StillFigure` test that reads `style.left`/`style.top` to read the custom properties. Add a case with a box flush with the left and top edges whose corner is passed as `0%`, for the stylesheet to hold inside.
- [ ] `TourStep` takes an optional `checkedBy?: (scenario: string) => string`. It defaults to the current English label and is passed down to `CheckedBlock`. No caller changes: the manual keeps the default.
- [ ] Add a `TourStep` test: a `checkedBy` given in another language is the summary's text, with the scenario's name unchanged.
- [ ] Run visual-diff on the stories this can move (`StillFigure`, `TourStep`, `TourCard`, and the manual's `/start` screen story). Accept only variants where a marker was clipped at an edge and is now whole, and say each one in the PR. Any other change is a bug in this change.
- [ ] Add a CHANGELOG line.

### Acceptance

- [ ] A callout whose box touches an edge of the still shows its whole circle.
- [ ] Every existing caller of `TourStep` renders the same label as before.
- [ ] `pnpm gate` is green.

### Do not touch

`apps/e2e/features/**`.
