import { useId } from 'react';

import { GOOGLE_G_SVG } from './googleG';

/** The suffix Figma gave every id in the file; each «G» on a page gets its own. */
const FILE_ID_SUFFIX = '1298_12516';

/**
 * The committed file as markup for an HTML page. Its ids are renamed, so a
 * second «G» on the page masks with its own mask rather than the first one's;
 * its `xmlns` attributes are dropped, since inline SVG takes its namespaces from
 * the HTML parser and the markup then names no URL at all; and the root is
 * hidden from assistive technology, so the button's name stays its label.
 */
function inlineMarkup(suffix: string): string {
  return GOOGLE_G_SVG.replaceAll(FILE_ID_SUFFIX, suffix)
    .replace(/ xmlns="[^"]*"/g, '')
    .replace('<svg ', '<svg aria-hidden="true" focusable="false" ');
}

export interface GoogleMarkProps {
  className?: string;
}

/**
 * Google's «G», drawn by the bytes of `google-g.svg` rather than a transcription
 * of them. The branding guidelines forbid changing its size or colour; inlining
 * the committed string, checked equal to the file by the tests, is what keeps a
 * hand edit from doing either. Setting a constant as HTML is safe here: nothing
 * in it comes from a caller.
 */
export function GoogleMark({ className }: GoogleMarkProps) {
  const suffix = useId().replace(/[^\w-]/g, '');

  return (
    <span
      className={className}
      dangerouslySetInnerHTML={{ __html: inlineMarkup(suffix) }}
    />
  );
}
