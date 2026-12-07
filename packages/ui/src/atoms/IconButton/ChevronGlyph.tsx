/**
 * The chevron an `IconButton` shows to fold or unfold what it controls: up while
 * it is open, down while it is folded. Shared by `Highlights` and `Sidebar`, so
 * the two draw one glyph; `IconButton`'s CSS sizes it.
 */
export function ChevronGlyph({ up }: { up: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={up ? 'm18 15-6-6-6 6' : 'm6 9 6 6 6-6'} />
    </svg>
  );
}
