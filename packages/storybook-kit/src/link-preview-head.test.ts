// @vitest-environment jsdom
//
// jsdom for the same reason analytics-head.test.ts gives: the subject emits
// HTML, so it is read back through a real parser rather than grepped.
import { describe, expect, it } from 'vitest';
import { linkPreviewHead, welcomeWords } from './link-preview-head';

const PUBLISHED = 'https://storybook.example.dev';

const WELCOME = `import { Meta } from '@storybook/addon-docs/blocks';

<Meta title="Docs/Welcome" />

# Welcome

This is a *design system* and [a blog](https://example.dev), and \`main\`
is what ships.

A second paragraph.
`;

/** A whole document, so the parser decides where each node belongs: anything
 *  that is not head content — text, an element `<head>` cannot hold — is moved
 *  into `<body>`, which is how a stray tag would show up on the page. */
const parseDocument = (head: string) =>
  new DOMParser().parseFromString(
    `<!DOCTYPE html><html><head>${head}</head><body></body></html>`,
    'text/html',
  );

const meta = (doc: Document, attribute: 'property' | 'name', key: string) =>
  doc.querySelector(`meta[${attribute}="${key}"]`)?.getAttribute('content');

describe('the words a link previews with', () => {
  it('are the landing page title the manager gives the welcome docs page', () => {
    // Arrange & Act
    const words = welcomeWords(WELCOME);

    // Assert
    // getDescription in storybook/dist/manager/runtime.js, applied to the
    // entry vercel.json's root redirect lands on.
    expect(words.title).toBe('Docs / Welcome - Docs ⋅ Storybook');
  });

  it("are the welcome page's lead, as a reader sees it", () => {
    // Arrange & Act
    const words = welcomeWords(WELCOME);

    // Assert
    expect(words.description).toBe(
      'This is a design system and a blog, and main is what ships.',
    );
  });

  it('refuse to guess when the welcome page has no lead to read', () => {
    // Arrange
    const read = () => welcomeWords('<Meta title="Docs/Welcome" />\n\n# Welcome\n');

    // Act & Assert
    expect(read).toThrow(/lead/);
  });

  it('refuse to guess when the welcome page has no heading to read a lead after', () => {
    // Arrange
    const read = () => welcomeWords('<Meta title="Docs/Welcome" />\n\nA lead.\n');

    // Act & Assert
    expect(read).toThrow(/lead/);
  });

  it('refuse to guess when the welcome page has no <Meta title> to read', () => {
    // Arrange
    const read = () => welcomeWords('# Welcome\n\nA lead.\n');

    // Act & Assert
    expect(read).toThrow(/Meta title/);
  });
});

describe('the manager head', () => {
  const doc = parseDocument(linkPreviewHead(WELCOME, PUBLISHED));

  it.each([
    ['og:title', 'Docs / Welcome - Docs ⋅ Storybook'],
    ['og:url', `${PUBLISHED}/`],
    ['og:site_name', 'Storybook'],
    ['og:type', 'website'],
  ])('carries %s', (property, expected) => {
    // Arrange & Act & Assert
    expect(meta(doc, 'property', property)).toBe(expected);
  });

  it('carries og:description, the lead', () => {
    // Arrange & Act & Assert
    expect(meta(doc, 'property', 'og:description')).toBe(
      welcomeWords(WELCOME).description,
    );
  });

  it('carries a summary twitter card, with no image', () => {
    // Arrange & Act & Assert
    expect(meta(doc, 'name', 'twitter:card')).toBe('summary');
    expect(doc.querySelector('meta[property="og:image"]')).toBeNull();
  });

  it('names a canonical equal to og:url', () => {
    // Arrange & Act
    const canonical = doc.querySelector('link[rel="canonical"]')?.getAttribute('href');

    // Assert
    expect(canonical).toBe(meta(doc, 'property', 'og:url'));
  });

  it('renders nothing outside <head>', () => {
    // Arrange & Act & Assert
    expect(doc.body.childNodes).toHaveLength(0);
  });

  it('cannot be broken out of by a quote in the words it reads', () => {
    // Arrange
    const head = linkPreviewHead(
      '<Meta title="Docs/Welcome" />\n\n# Welcome\n\nA "quoted" <b>lead</b> & more.\n',
      PUBLISHED,
    );

    // Act
    const parsed = parseDocument(head);

    // Assert
    expect(parsed.body.childNodes).toHaveLength(0);
    expect(meta(parsed, 'property', 'og:description')).toBe(
      'A "quoted" <b>lead</b> & more.',
    );
  });
});
