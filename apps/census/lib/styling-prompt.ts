/**
 * What the styling health pages' SuperClaude prompts ask for, laid out by
 * findings.ts. None of these breaks anything today, so each one keeps the pixels:
 * what looks like a tidy-up can change which rule wins.
 */
import type { Work, WorkOf } from './findings.ts';
import type { StylingKind } from './styling-pages.ts';

const improve = (
  verb: string,
  then: string,
  flags = '--type maintainability --safe ',
): Work => ({ command: '/sc:improve', flags, verb, then });

const VERIFY = '--type style --safe --interactive ';

const BLOCKS = improve(
  'write once',
  'the same declarations stand in each of these places; move them to one rule or one design-system component that all of them share, after checking the order of the cascade, keep apart the places that only match by chance, and let no pixel move',
);

const SELECTORS = improve(
  'simplify',
  'each of these selectors combines more parts than it needs; give the element a class of its own or drop the parts that change nothing, after checking which rules it wins against, and let no pixel move',
);

export const STYLING_WORK: WorkOf<StylingKind> = {
  'token-drift': {
    low: improve(
      'replace with its design token',
      'the raw value stands where a design token exists; use the token, and let no pixel move',
      '--type style --safe ',
    ),
    verify: improve(
      'verify',
      'the raw value is close to a design token and may be on purpose, as an em that follows the size around it; use the token only if every place draws the same with it, and otherwise say why in a comment',
      VERIFY,
    ),
  },
  'duplicate-blocks': {
    medium: BLOCKS,
    low: BLOCKS,
    verify: { ...BLOCKS, flags: '--type maintainability --safe --interactive ' },
  },
  'complex-selectors': {
    medium: SELECTORS,
    low: SELECTORS,
    verify: { ...SELECTORS, flags: '--type maintainability --safe --interactive ' },
  },
  important: {
    low: improve(
      'remove the !important from',
      'find the rule it has to win against and win by order or by a class instead, and let no pixel move',
      '--type style --safe ',
    ),
    verify: improve(
      'verify the !important in',
      'an accessibility rule or a reset needs it to win over everything; keep it if this is one, and otherwise win by order or by a class',
      VERIFY,
    ),
  },
  'unused-classes': {
    verify: {
      command: '/sc:cleanup',
      flags: '--type code --safe --interactive ',
      verb: 'verify',
      then: 'no file names the class whole, but code may build its name from parts; look for what sets it, and delete its rule only if nothing does',
    },
  },
};
