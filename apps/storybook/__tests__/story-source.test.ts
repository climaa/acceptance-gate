import { describe, expect, it } from 'vitest';

import { renderOnlySource } from '../.storybook/story-source';

describe('renderOnlySource', () => {
  it('returns the JSX of a render-only story, dedented to the margin', () => {
    // Arrange
    const code = [
      '{',
      '  render: () => <Pair>',
      '      <Pair.Start>a</Pair.Start>',
      '      <Pair.End>b</Pair.End>',
      '    </Pair>',
      '}',
    ].join('\n');

    // Act
    const out = renderOnlySource(code);

    // Assert
    expect(out).toBe(
      [
        '<Pair>',
        '  <Pair.Start>a</Pair.Start>',
        '  <Pair.End>b</Pair.End>',
        '</Pair>',
      ].join('\n'),
    );
  });

  it('drops the parentheses around a multi-line render', () => {
    // Arrange
    const code = '{\n  render: () => (\n    <Surface>x</Surface>\n  ),\n}';

    // Act
    const out = renderOnlySource(code);

    // Assert
    expect(out).toBe('<Surface>x</Surface>');
  });

  it.each([
    ['args beside render', '{\n  args: { a: 1 },\n  render: () => <A />\n}'],
    ['a render that takes args', '{\n  render: args => <A {...args} />\n}'],
    ['an args-only story', '<Tag href="/tags/react">react</Tag>'],
  ])('leaves %s as it came', (_, code) => {
    // Arrange
    const input = code;

    // Act
    const out = renderOnlySource(input);

    // Assert
    expect(out).toBe(input);
  });
});
