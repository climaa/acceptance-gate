import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { APPS } from '../policy.mjs';
import { OWN_LEDGER_EXEMPTIONS, REVIEW_THEMES, STORYBOOKS } from '../project.mjs';

/**
 * What this repository says of itself. `project.mjs` and this file are the two of the
 * package that are each repository's own; every other test here holds in all of them.
 */
describe('this repository', () => {
  // Every app that serves web routes: the console, which is the product here, the blog,
  // the manual and census. `apps/storybook` serves none and is here for what its docs
  // pages draw with. `apps/e2e` has nothing to draw.
  it('has a screen section for each app that serves routes, and the Storybook', () => {
    // Arrange & Act & Assert
    expect(APPS).toEqual(['visual-diff-ui', 'blog', 'manual', 'census', 'storybook']);
  });

  it('reads one Storybook, published', () => {
    // Arrange & Act
    const published = STORYBOOKS.map((storybook) => storybook.published);

    // Assert
    expect(published).toEqual(['https://storybook.carloslima.dev']);
  });

  it('has no look of its own to review and no padding of its own off the scale', () => {
    // Arrange & Act & Assert
    expect(REVIEW_THEMES).toEqual([]);
    expect(OWN_LEDGER_EXEMPTIONS).toEqual([]);
  });
});

describe('the workflow that posts the report comment', () => {
  const workflow = readFileSync(
    new URL('../../../../.github/workflows/pr.yml', import.meta.url),
    'utf8',
  );

  it('uploads the artifact before it posts the comment that links it', () => {
    // Arrange & Act
    // The ordering contract the workflow states in prose. `artifact-url` does not exist
    // until the upload has run, and the comment's `|| runUrl` fallback means the wrong
    // order degrades SILENTLY — every link pointing at the run, forever, nothing red.
    const upload = workflow.indexOf('id: report-artifact');
    const comment = workflow.indexOf('name: Post report comment');

    // Assert
    expect(upload).toBeGreaterThan(-1);
    expect(comment).toBeGreaterThan(-1);
    expect(upload).toBeLessThan(comment);
  });

  it('passes the retention it configures, so the copy cannot drift from the setting', () => {
    // Arrange & Act & Assert
    expect(workflow).toContain('REPORT_RETENTION_DAYS: 14');
    expect(workflow).toContain('retention-days: ${{ env.REPORT_RETENTION_DAYS }}');
    expect(workflow).toContain('RETENTION_DAYS: ${{ env.REPORT_RETENTION_DAYS }}');
  });
});
