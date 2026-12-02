export interface ServedConfigFile {
  schema: 1;
  differ: string;
  storybooks: { filter: string; static: string }[];
  designs: string;
  tierBoards: Record<string, string>;
  boards: { stem: string; label: string }[];
}

export declare const CONFIG_FILE: string;
export declare const DIFFER_SUBPATHS: readonly string[];
export declare function readServedConfig(root: string): ServedConfigFile;
export declare function servedConfigEnv(root: string): string;
