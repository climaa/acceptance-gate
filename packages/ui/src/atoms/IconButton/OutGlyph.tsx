/**
 * lucide's `square-arrow-out-up-right`: the glyph an `IconButton` link shows when it
 * leaves for another tab or another site. Shared by the visual-diff console's shot
 * view (the published Storybook) and census's Tiles section (a shot in a new tab),
 * so the two draw one glyph; `IconButton`'s CSS sizes it.
 */
export function OutGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h6" />
      <path d="m21 3-9 9" />
      <path d="M15 3h6v6" />
    </svg>
  );
}
