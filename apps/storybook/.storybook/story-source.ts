/**
 * The Docs page's "Show code" for a story written as `{ render: () => <JSX/> }` is
 * that object as written, braces and arrow included, which is not code a reader
 * can paste. This returns the JSX alone, dedented so its closing tag sits at the
 * margin. A story with anything beside `render` (args, a name, parameters), or a
 * render that takes arguments, is returned as it came: its source is not one
 * element, and args-driven stories get Storybook's own dynamic snippet anyway.
 */
const RENDER_ONLY = /^\{\s*render:\s*\(\)\s*=>\s*([\s\S]*?),?\s*\}\s*$/;

function stripParens(body: string): string {
  const trimmed = body.trim();
  return trimmed.startsWith('(') && trimmed.endsWith(')')
    ? trimmed.slice(1, -1).trim()
    : trimmed;
}

function dedent(jsx: string): string {
  const lines = jsx.split('\n');
  const last = lines.at(-1) ?? '';
  const margin = last.length - last.trimStart().length;
  if (lines.length < 2 || margin === 0) return jsx;
  const head = lines[0] ?? '';
  const rest = lines
    .slice(1)
    .map((line) => line.slice(Math.min(margin, line.length - line.trimStart().length)));
  return [head, ...rest].join('\n');
}

export function renderOnlySource(code: string): string {
  const match = RENDER_ONLY.exec(code);
  if (match === null) return code;
  return dedent(stripParens(match[1] ?? ''));
}
