/** Recorded layout shifts for the tests, in the fewest words that say what each is. */
import type { LayoutShift, ShiftSide, ShiftUrl } from '@/lib/measurement.ts';

/** A figure on the phone, or on both viewports; `'absent'`; or the reason there is none. */
export type Said = number | readonly [mobile: number, desktop: number] | string;

export function reading(url: string, said: Said): ShiftUrl {
  if (said === 'absent') return { state: 'absent', url };
  if (typeof said === 'string') return { state: 'unmeasured', url, reason: said };
  const [mobile, desktop] = typeof said === 'number' ? [said, 0] : said;
  return { state: 'measured', url, mobile, desktop };
}

/** A measured side: route → address → what it read, or why nothing lists an address. */
export const side = (
  routes: Record<string, Record<string, Said> | string>,
  unmatched: Record<string, Said> = {},
): ShiftSide => ({
  state: 'measured',
  routes: Object.entries(routes).map(([route, urls]) =>
    typeof urls === 'string'
      ? { state: 'not-asked', route, reason: urls }
      : {
          state: 'asked',
          route,
          urls: Object.entries(urls).map(([url, said]) => reading(url, said)),
        },
  ),
  unmatched: Object.entries(unmatched).map(
    ([url, said]) => reading(url, said) as Exclude<ShiftUrl, { state: 'absent' }>,
  ),
});

export const failed = (reason: string): ShiftSide => ({ state: 'unmeasured', reason });

type Unreleased = 'none' | 'some' | 'unknown';

export function shiftOf(
  production: ShiftSide | undefined,
  local: ShiftSide | undefined,
  unreleased: Unreleased = local === undefined ? 'none' : 'some',
  rest: Partial<LayoutShift> = {},
): LayoutShift {
  return {
    ...(production && {
      production: {
        url: 'https://example.com',
        unreleased:
          unreleased === 'unknown'
            ? { state: unreleased, reason: 'no version tag' }
            : { state: unreleased },
        result: production,
      },
    }),
    ...(local && { local }),
    unconfirmed: [],
    ...rest,
  };
}

export const SLUG = '/blog/[slug]';

/** One route's addresses as `[production, local]`, with unreleased code. */
export const slugShift = (
  urls: Record<string, readonly [Said, Said]>,
  rest?: Partial<LayoutShift>,
): LayoutShift => {
  const at = (i: 0 | 1) =>
    side({
      [SLUG]: Object.fromEntries(
        Object.entries(urls).map(([url, said]) => [url, said[i]]),
      ),
    });
  return shiftOf(at(0), at(1), 'some', rest);
};
