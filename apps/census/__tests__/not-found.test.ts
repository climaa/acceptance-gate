import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import NotFound, {
  metadata,
  NOT_FOUND_ACTION,
  NOT_FOUND_NOTE,
  NOT_FOUND_TITLE,
} from '@/app/not-found';

describe('app/not-found', () => {
  const html = renderToStaticMarkup(createElement(NotFound));

  it('keeps census’s title as the page’s one heading', () => {
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain(
      '<h1 class="ds-text ds-text--heading-1 census-title">Census</h1>',
    );
  });

  it('says nothing is here and what to do next', () => {
    expect(html).toContain(NOT_FOUND_TITLE);
    expect(html).toContain(NOT_FOUND_NOTE);
  });

  it('offers one way out, to the overview', () => {
    const links = [...html.matchAll(/<a [^>]*href="([^"]*)"[^>]*>([^<]*)</g)].map(
      ([, href, text]) => [href, text],
    );

    expect(links).toEqual([['/', NOT_FOUND_ACTION]]);
  });

  it('titles the tab with the miss, not with a page’s name', () => {
    expect(metadata.title).toBe(NOT_FOUND_TITLE);
  });
});
