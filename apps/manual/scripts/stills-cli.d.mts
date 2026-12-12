/** `stills-cli.mjs`, declared for the unit test that imports it. */
export declare const USAGE: string;
export declare const DEFAULT_PRODUCT: string;
export declare class StillsArgsError extends Error {}
export interface StillsArgs {
  product: string;
  tour?: string;
  out?: string;
  port?: number;
}
export declare function parseStillsArgs(argv: readonly string[]): StillsArgs;
export declare function laneEnv(
  args: Pick<StillsArgs, 'product' | 'tour' | 'port'>,
  outRoot: string,
  commit: string,
): Record<string, string>;
export declare function outRootOf(
  args: Pick<StillsArgs, 'out'>,
  app: string,
  resolve: (path: string) => string,
): string;
export declare function laneCommands(): readonly (readonly string[])[];
