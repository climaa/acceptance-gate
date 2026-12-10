/**
 * fallow's refactoring recommendation, read once. A target row shows it short
 * and its copy button hands out a command built from it; both read this, so a
 * sentence fallow rewords changes the row and the prompt together, never one
 * without the other.
 *
 * Each kind keeps what its sentence measured: the count of unused exports, the
 * file a hidden coupling pairs with and how often, a file's size and dependents,
 * the count of untested complex functions. A sentence this module does not know
 * is kept whole, as `other`.
 */
export type Recommendation =
  | { kind: 'none' }
  | { kind: 'unused-exports'; count: number }
  | { kind: 'coupling'; partner: string; commits: number; share: string }
  | { kind: 'split'; lines: number; dependents: number }
  | { kind: 'untested'; functions: number }
  | { kind: 'other'; text: string };

type Reader = (m: RegExpMatchArray) => Recommendation;

const READERS: readonly [RegExp, Reader][] = [
  [/^Remove (\d+) unused exports?\b/, (m) => ({ kind: 'unused-exports', count: +m[1]! })],
  [
    /^Changes with (\S+) in (\d+) commits \(([\d.]+%) coupling\) without an import\b/,
    (m) => ({ kind: 'coupling', partner: m[1]!, commits: +m[2]!, share: m[3]! }),
  ],
  [
    /^Split high-impact file \((\d+) LOC\), (\d+) dependents\b/,
    (m) => ({ kind: 'split', lines: +m[1]!, dependents: +m[2]! }),
  ],
  [
    /^(\d+) complex functions? lacks? test coverage path\b/,
    (m) => ({ kind: 'untested', functions: +m[1]! }),
  ],
];

export function readRecommendation(sentence: string | undefined): Recommendation {
  if (sentence === undefined) return { kind: 'none' };
  for (const [pattern, read] of READERS) {
    const m = sentence.match(pattern);
    if (m) return read(m);
  }
  return { kind: 'other', text: sentence };
}
