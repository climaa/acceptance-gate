/** `serve-storybook.mjs`, declared for the unit test that imports it: this
 *  workspace does not set `allowJs`. */
export declare const STORYBOOK_STATIC: string;
export declare function portFrom(arg: string | undefined): number | null;
export declare function serveStorybook(
  port: number,
  root?: string,
): Promise<{ port: number; close: () => Promise<void> }>;
