export interface ServedStorybook {
  filter: string;
  static: string;
  script?: string;
  devPort?: number;
  idPrefixes?: string[];
  viewport?: string;
}

export interface ServedConfigFile {
  schema: 1;
  differ: string;
  storybooks: ServedStorybook[];
  designs: string;
  tierBoards: Record<string, string>;
  boards: { stem: string; label: string }[];
}

export declare const CONFIG_FILE: string;
export declare const DIFFER_SUBPATHS: readonly string[];
export declare function readServedConfig(root: string): ServedConfigFile;
export declare function servedConfigEnv(root: string): string;
