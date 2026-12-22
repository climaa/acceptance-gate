/**
 * The addresses and names of a Health card's second level: one page over all its
 * kinds of finding and one per kind under it. The frame reads these in the browser,
 * so nothing here knows a finding.
 *
 *     /dimension/health/dead-code          every kind
 *     /dimension/health/dead-code/exports  one kind
 */
import { dimensionHref } from './filter.ts';
import { DIMENSION_LABEL } from './trend.ts';

/** A kind's title, and the shorter crumb a phone's top bar has room for. */
export interface KindName {
  title: string;
  crumb: string;
}

export interface KindPages<K extends string> {
  title: string;
  href: string;
  kinds: readonly K[];
  names: Readonly<Record<K, KindName>>;
  /** A kind's own page. */
  hrefOf: (kind: K) => string;
  /** The kind a segment names, or `null` for one that names none. */
  kindOf: (segment: string) => K | null;
  /** The crumbs of the page at `pathname`, from Health down; `null` elsewhere. */
  crumbsAt: (pathname: string) => { label: string; href?: string }[] | null;
}

export function kindPages<K extends string>(
  slug: string,
  title: string,
  names: Readonly<Record<K, KindName>>,
): KindPages<K> {
  const health = dimensionHref('health');
  const href = `${health}/${slug}`;
  const kinds = Object.keys(names) as K[];
  const kindOf = (segment: string) => kinds.find((kind) => kind === segment) ?? null;
  return {
    title,
    href,
    kinds,
    names,
    hrefOf: (kind) => `${href}/${kind}`,
    kindOf,
    crumbsAt: (pathname) => {
      const root = { label: DIMENSION_LABEL.health, href: health };
      if (pathname === href) return [root, { label: title }];
      if (!pathname.startsWith(`${href}/`)) return null;
      const kind = kindOf(pathname.slice(href.length + 1));
      return kind === null
        ? null
        : [root, { label: title, href }, { label: names[kind].crumb }];
    },
  };
}
