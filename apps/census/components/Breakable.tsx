/** Where each kind of name may take a new line: after a slash; or between a selector's parts. */
const BREAKS = { path: /(?<=\/)/, selector: /(?<=[>.])|(?=__)/ };

/** A name with no spaces, each of its parts whole on a line until one is longer than the line. */
export function Breakable({
  text,
  as = 'path',
}: {
  text: string;
  as?: keyof typeof BREAKS;
}) {
  return text.split(BREAKS[as]).map((part, i) => (
    <span key={i} className="census-part">
      {part}
    </span>
  ));
}
