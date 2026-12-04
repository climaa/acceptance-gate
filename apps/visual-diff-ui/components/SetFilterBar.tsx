import {
  type FilterCount,
  type FilterKey,
  THEME_CHOICES,
  THEME_SEGMENTS,
  type ShotSection,
  type SectionCounts,
  sectionAxes,
  VIEWPORT_CHOICES,
  VIEWPORT_SEGMENTS,
} from '@/lib/set-view';
import type { SetFilter } from '@/lib/set-filter';
import { SetFilterUrl } from './SetFilterUrl';
import { SetJumpLinks } from './SetJumpLinks';

/** Every cell of the filter matrix, in a stable order. */
export const FILTER_KEYS: readonly FilterKey[] = THEME_CHOICES.flatMap((theme) =>
  VIEWPORT_CHOICES.map((viewport): FilterKey => `${theme}|${viewport}`),
);

/**
 * One figure per filter combination, of which CSS reveals the matching one.
 *
 * Shared by the bar's count, the tier jump links and the tier headings — a
 * heading reading "37 stories" over three of them is the page disagreeing with
 * itself, and the disagreement is what a reviewer would trust least.
 */
export function Filtered({
  counts,
  render,
}: {
  counts: Record<FilterKey, FilterCount>;
  render: (count: FilterCount) => string;
}) {
  return (
    <>
      {FILTER_KEYS.map((key) => (
        <span className="vd-filtered" data-for={key} key={key}>
          {render(counts[key])}
        </span>
      ))}
    </>
  );
}

/**
 * The set viewer's pinned bar: where to jump, what to show, and how much of it
 * is showing.
 *
 * A SERVER component with no state, and that is the whole design. The inputs
 * below are real radios, and `set.css` reads `:checked` through `:has()` to hide
 * what a filter excludes — so the filtering itself needs no client JavaScript at
 * all. A filtered view is still a link: the page checks the radios `?theme=` and
 * `?viewport=` name, and `SetFilterUrl` — a listener that renders nothing —
 * writes a reader's pick back into the URL.
 *
 * It is a SIBLING of the page header, never inside it. `position: sticky` is
 * clipped by its own parent's box, so a bar nested in a header that scrolls away
 * scrolls away with it.
 *
 * Not `SegmentedControl`, which is the obvious reuse and the wrong one: that atom
 * is a client button group with a required `onChange`, and its doc comment says
 * the e2e contract depends on `role="button"` + `aria-pressed`. Radios that look
 * like a strip cost nothing and need no hydration.
 */

/** Fixed ids, because CSS selects the checked input by id and there is exactly
 *  one bar on the page. `useId` would be correct for a repeated component and
 *  useless here — a generated id cannot be written into a stylesheet. */
const ID = (axis: string, value: string) => `vd-${axis}-${value}`;

interface StripProps {
  axis: 'theme' | 'viewport';
  choices: readonly string[];
  /** The segment checked on first paint — the one the link names. */
  checked: string;
}

/**
 * One axis, drawn as a connected strip.
 *
 * A `<fieldset>` so the group carries its own name for a screen reader, and
 * native radios so arrow keys, Space and the checked state all come free. Every
 * visual state is read off `:checked` in CSS rather than from a modifier class —
 * the argument `TriStateCheckbox.css` already makes: what the control looks like
 * and what it IS cannot drift apart if only one of them exists.
 */
function Strip({ axis, choices, checked }: StripProps) {
  return (
    <fieldset className="vd-strip">
      <legend className="vd-strip__legend">{axis}</legend>
      {choices.map((choice) => (
        <span className="vd-strip__segment" key={choice}>
          <input
            className="vd-strip__input"
            defaultChecked={choice === checked}
            id={ID(axis, choice)}
            name={`vd-${axis}`}
            type="radio"
            value={choice}
          />
          <label className="vd-strip__label" htmlFor={ID(axis, choice)}>
            {choice}
          </label>
        </span>
      ))}
    </fieldset>
  );
}

/** The two attributes the nav's hide rules select on, from what the section holds. */
const axes = (section: ShotSection) => {
  const { themes, viewports } = sectionAxes(section);

  return {
    'data-shot-themes': themes.join(' '),
    'data-shot-viewports': viewports.join(' '),
  };
};

export interface SetFilterBarProps {
  sections: readonly ShotSection[];
  counts: Record<FilterKey, FilterCount>;
  /** Per section, so a jump link says how much of ITS section survives the filter. */
  perSection: SectionCounts;
  /** What the link asked to see. */
  filter: SetFilter;
}

/**
 * The "you jumped here" mark, one rule per section the set holds.
 *
 * CSS relates elements, it does not compute over them: no selector can say "the
 * link whose href names the heading that is `:target`", so each pair is spelled
 * out. Spelled out HERE, from the sections, rather than in set.css — written by
 * hand there they were one list per tier that no app section was ever in. Still
 * no JavaScript: the rules are rendered on the server with the page. The ids are
 * the sections' own anchors, never anything a URL carries.
 */
/** A link `SetJumpLinks` jumped through. Its jump records the fragment with
 *  `replaceState`, which moves no `:target`, so the link carries the mark itself
 *  and a `:target` the page loaded with stands down. */
const CURRENT = ".vd-set__jump[aria-current='location']";

export function jumpMarkCss(sections: readonly ShotSection[]): string {
  if (sections.length === 0) return '';

  const selectors = sections.map(
    ({ section: { anchor } }) =>
      `.vd-set-view:not(:has(${CURRENT})):has(#${anchor}:target) .vd-set__jump[href='#${anchor}']`,
  );

  return `${[...selectors, CURRENT].join(',\n')} {
  border-color: var(--color-accent);
  background: var(--color-accent-subtle);
}`;
}

export function SetFilterBar({
  sections,
  counts,
  perSection,
  filter,
}: SetFilterBarProps) {
  return (
    <div className="vd-set__bar">
      <style>{jumpMarkCss(sections)}</style>
      <nav aria-label="sections" className="vd-set__nav">
        {sections.map(({ section, ...entry }) => (
          <a
            key={section.key}
            className="vd-set__jump vd-mono"
            /* What the section HOLDS, so set.css can drop the link when a filter
               empties the section it points at. Per axis and plural, matching
               the section's own hide rules; a cell's singular `data-shot-theme`
               says what one screenshot IS. */
            {...axes({ section, ...entry })}
            href={`#${section.anchor}`}
          >
            {section.label}{' '}
            {/* A jump link says how much of ITS section survives, not how much
                the set holds — otherwise it offers a section no longer there. */}
            <Filtered
              counts={perSection[section.key]}
              render={(count) => `${count.stories} · ${count.shots}`}
            />
          </a>
        ))}
      </nav>

      <Strip axis="theme" choices={THEME_SEGMENTS} checked={filter.theme} />
      <Strip axis="viewport" choices={VIEWPORT_SEGMENTS} checked={filter.viewport} />
      <SetFilterUrl />
      <SetJumpLinks />

      {/* All nine answers, one revealed. CSS can hide a screenshot but it cannot
          count what is left, so the alternative to rendering these was a client
          island — see this file's header for why that trade went the other way.
          `aria-live` is deliberately absent: nothing here changes asynchronously,
          and the visible text is already the answer. */}
      <p className="vd-set__counts vd-mono">
        <Filtered
          counts={counts}
          render={(count) =>
            `showing ${count.shots} of ${counts['both|both'].shots} screenshots · ${count.stories} stories`
          }
        />
      </p>
    </div>
  );
}
