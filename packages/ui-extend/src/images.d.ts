/**
 * A story imports its fixture stills as files. Storybook's framework,
 * `@storybook/nextjs-vite`, answers the import as Next's static image does: an
 * object whose `src` is the file's URL, never the URL itself. A story reads
 * `.src`; an `<img src>` handed the whole object requests `/[object Object]`
 * and draws only its alt text. Nothing outside a story imports an image.
 */
declare module '*.jpg' {
  const image: { src: string; width: number; height: number };
  export default image;
}
