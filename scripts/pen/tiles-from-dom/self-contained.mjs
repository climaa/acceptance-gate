// @ts-check
//
// `page.evaluate(fn)` sends the browser `String(fn)` and nothing else, so a function
// that calls an imported one would find it undefined there. This gives `fn` a source
// that carries those functions with it, so it can be split into modules and still be
// handed to `page.evaluate` as it is. Called in Node, `fn` is untouched.
//
// Each part travels under its own name: it must be a named function declaration,
// imported without renaming, that closes over nothing but the other parts.

/** @param {Function} fn @param {Function[]} parts every function `fn` needs from outside */
export function makeSelfContained(fn, parts) {
  const declarations = [...parts, fn].map(String).join('\n');
  const source = `function ${fn.name}(...args) {\n${declarations}\nreturn ${fn.name}(...args);\n}`;
  Object.defineProperty(fn, 'toString', { value: () => source });
}
