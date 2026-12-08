import { afterEach, describe, expect, it } from 'vitest';
import { splitFrontmatter } from '../lib/frontmatter';

/**
 * gray-matter `eval`ed a `---js` fence (CVE-2026-78847, no fixed release), which is
 * why it was replaced. The first case is the regression: such a fence must neither
 * run nor be read as front matter.
 */
describe('splitFrontmatter', () => {
  afterEach(() => {
    delete (globalThis as { __pwned?: unknown }).__pwned;
  });

  it('never evaluates a ---js fence and reads no front matter from it', () => {
    // Arrange
    const raw = '---js\n{ title: (globalThis.__pwned = 1, "x") }\n---\nBody\n';

    // Act
    const { data, content } = splitFrontmatter(raw);

    // Assert
    expect((globalThis as { __pwned?: unknown }).__pwned).toBeUndefined();
    expect(data).toEqual({});
    expect(content).toBe(raw);
  });

  it('parses a YAML fence and returns the body after the closing line', () => {
    // Arrange
    const raw = "---\ntitle: 'Hello'\ntags: ['a', 'b']\ndraft: true\n---\n\nBody\n";

    // Act
    const { data, content } = splitFrontmatter(raw);

    // Assert
    expect(data).toEqual({ title: 'Hello', tags: ['a', 'b'], draft: true });
    expect(content).toBe('\nBody\n');
  });

  it('reads a fence written with CRLF line endings', () => {
    // Arrange
    const raw = "---\r\ntitle: 'Hello'\r\n---\r\nBody\r\n";

    // Act
    const { data, content } = splitFrontmatter(raw);

    // Assert
    expect(data).toEqual({ title: 'Hello' });
    expect(content).toBe('Body\r\n');
  });

  it('reads a fence behind a byte-order mark', () => {
    // Arrange
    const raw = "﻿---\ntitle: 'Hello'\n---\nBody";

    // Act
    const { data, content } = splitFrontmatter(raw);

    // Assert
    expect(data).toEqual({ title: 'Hello' });
    expect(content).toBe('Body');
  });

  it('returns empty data and the whole text when there is no fence', () => {
    // Arrange
    const raw = 'Just a body\n---\nnot front matter\n';

    // Act
    const { data, content } = splitFrontmatter(raw);

    // Assert
    expect(data).toEqual({});
    expect(content).toBe(raw);
  });

  it('returns empty data for a fence whose YAML is a list, not a map', () => {
    // Arrange
    const raw = '---\n- a\n- b\n---\nBody';

    // Act & Assert
    expect(splitFrontmatter(raw)).toEqual({ data: {}, content: 'Body' });
  });

  it('returns empty data for an empty fence', () => {
    // Arrange
    const raw = '---\n\n---\nBody';

    // Act & Assert
    expect(splitFrontmatter(raw)).toEqual({ data: {}, content: 'Body' });
  });
});
