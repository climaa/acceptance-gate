import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Below 1280px census shows its Summary open whatever its state: its sheet
 * undoes, rule for rule, what Highlights does to a collapsed card. Those
 * selectors are Highlights' own, so a rule the molecule adds or changes would
 * leave census half collapsed on phones, and nothing but a baseline would say.
 * This holds the two sheets together: every property a collapsed rule sets is
 * set back by census, under the same selector.
 *
 * Structural, never appearance: which declarations exist where, not what they
 * render to.
 */

const ROOT = resolve(__dirname, '../../..');
const MOLECULE = 'packages/ui/src/molecules/Highlights/Highlights.css';
const CENSUS = 'apps/census/app/globals.css';
const NARROW = '@media (width < 1280px)';

/** Properties a collapsed rule may set that need no undoing: they change
 *  nothing once the text wraps again. */
const INERT = new Set(['min-width', 'text-overflow']);

const read = (path: string) =>
  readFileSync(resolve(ROOT, path), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The block that follows `opener`, without its braces. */
function block(css: string, opener: string): string {
  const start = css.indexOf(opener);
  if (start === -1) throw new Error(`${opener} not found`);
  let depth = 0;
  for (let i = css.indexOf('{', start); i < css.length; i++) {
    if (css[i] === '{') depth++;
    if (css[i] === '}' && --depth === 0) return css.slice(css.indexOf('{', start) + 1, i);
  }
  throw new Error(`${opener} never closes`);
}

/** Every flat rule in `css`, as selector → the properties it declares. */
function rules(css: string): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const [, selector = '', body = ''] of css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
    const props = [...body.matchAll(/([a-z-]+)\s*:/g)].map(([, prop = '']) => prop);
    out.set(selector.trim().replace(/\s+/g, ' '), new Set(props));
  }
  return out;
}

/** A molecule's collapsed rule, as census writes it on its Summary. */
const onSummary = (selector: string) => selector.replace(/^\./, '.census-summary.');

describe('the Summary below desktop width', () => {
  const molecule = [...rules(read(MOLECULE))].filter(([selector]) =>
    selector.startsWith('.ds-highlights--collapsed'),
  );
  const census = rules(block(read(CENSUS), NARROW));

  it('reads the collapsed rules it holds census to', () => {
    expect(molecule.length).toBeGreaterThan(0);
  });

  it.each(molecule)('sets back what %s does', (selector, props) => {
    const undone = census.get(onSummary(selector)) ?? new Set<string>();
    const missing = [...props].filter((prop) => !INERT.has(prop) && !undone.has(prop));

    expect(missing).toEqual([]);
  });

  it('hides the chevron, which could only collapse it', () => {
    expect(census.get('.census-summary .ds-highlights__toggle')?.has('display')).toBe(
      true,
    );
  });
});
