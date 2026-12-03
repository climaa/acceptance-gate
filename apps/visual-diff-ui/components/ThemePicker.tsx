'use client';

import { Stack, TriStateCheckbox } from '@gate/ui';
import { THEMES } from '@gate/visual-diff/policy';
import { themeLabel } from '@/lib/served-config';
import { REVIEW_THEMES } from '@/lib/served-policy';
import { Note } from './Note';

/**
 * Which review themes to capture beside the policy's own, ticked (inventory C3).
 *
 * A review theme is a look the gate never captures: the baselines are the
 * policy's `THEMES` alone. A ticked one is shot for every story this capture
 * covers, compared against nothing committed, and never baselined — `accept`
 * refuses it by any path. The list is the served policy's own `REVIEW_THEMES`,
 * and a repository that declares none — every one but trucutru — draws nothing
 * here at all. What each is called is the repository's `themeLabels`.
 *
 * Nothing ticked is the policy's own themes alone, stated on screen for the same
 * reason the filter picker states its own empty case.
 */

export interface ThemePickerProps {
  /** The review themes ticked, as `--theme` values. */
  value: readonly string[];
  onChange: (themes: string[]) => void;
  disabled: boolean;
  /** The served policy's review themes; the module's own list unless a story or
   *  test draws another. */
  themes?: readonly string[];
}

const named = (theme: string) => {
  const label = themeLabel(theme);

  return label ? `${theme} (${label})` : theme;
};

export function ThemePicker({
  value,
  onChange,
  disabled,
  themes = REVIEW_THEMES,
}: ThemePickerProps) {
  if (themes.length === 0) return null;

  // Kept in the policy's order whatever order they were ticked in, so the same
  // choice always sends the same request.
  const toggle = (theme: string, checked: boolean) =>
    onChange(
      themes.filter((other) => (other === theme ? checked : value.includes(other))),
    );

  const own = THEMES.join(' and ');

  return (
    <fieldset className="vd-filter" disabled={disabled}>
      <legend className="vd-field__label">--theme</legend>
      <Stack gap={2}>
        <Stack direction="row" gap={3} wrap>
          {themes.map((theme) => (
            <TriStateCheckbox
              key={theme}
              label={named(theme)}
              checked={value.includes(theme)}
              onChange={(checked) => toggle(theme, checked)}
            />
          ))}
        </Stack>
        <Note name="theme scope">
          {value.length === 0
            ? `nothing ticked — ${own} only, as the gate captures`
            : `${own}, plus ${value.join(', ')} — review only, compared against nothing and never baselined`}
        </Note>
      </Stack>
    </fieldset>
  );
}
