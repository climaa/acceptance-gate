/**
 * A story imports its fixture stills as files; Storybook's Vite builder answers
 * the import with the file's URL. Nothing outside a story imports an image.
 */
declare module '*.jpg' {
  const src: string;
  export default src;
}
