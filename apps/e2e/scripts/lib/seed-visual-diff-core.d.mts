/**
 * `seed-visual-diff-core.mjs`, declared for the suite that reads it: this
 * workspace does not set `allowJs`, so a `.mjs` import would be implicitly `any`.
 */

export const PINNED_LABELS: readonly string[];
export const MIN_SET_BYTES: number;
export const SHOT_PX: number;
export const USAGE: string;

export class SeedError extends Error {}

export interface SetEntry {
  label: string;
  [field: string]: unknown;
}

export interface Shots {
  variants: string[];
  drifted: string[];
}

export interface GraftVariant {
  key: string;
  bucket: string;
  overlapDiffPixels: number;
  [field: string]: unknown;
}

export interface Graft {
  report: string;
  warnings: string[];
  variants: GraftVariant[];
}

export interface Overlay {
  sets: SetEntry[];
  history: Record<string, unknown>[];
  worktrees: unknown;
  shots: Shots;
  graft: Graft;
  baselineEnv: unknown;
}

export interface Counts {
  unchanged: number;
  [bucket: string]: number;
}

export function crc32(bytes: Uint8Array): number;
export function shotPng(seed: string): Buffer;
export function shotSeed(label: string, key: string, drifted: readonly string[]): string;
export function readOverlay(dir: string): Overlay;
export function worstFirst(
  left: Pick<GraftVariant, 'key' | 'overlapDiffPixels'>,
  right: Pick<GraftVariant, 'key' | 'overlapDiffPixels'>,
): number;
export function graftReport(target: string, graft: Graft): void;
export function writeShotTrees(target: string, sets: SetEntry[], shots: Shots): void;
export function writeBaselines(target: string, shots: Shots, baselineEnv: unknown): void;
export function verifySets(target: string, sets: SetEntry[]): void;
export function verifyShots(shots: Shots): void;
export function verifyHistory(target: string): void;
export function verifyCounts(
  reportId: string,
  summary: { counts: Counts; variants: unknown[] },
): void;
export function verifyReport(target: string, graft: Graft): void;
export function verify(target: string, overlay: Overlay, mutating: boolean): void;

export interface SeedArgs {
  target: string;
  mutating: boolean;
  empty: boolean;
}

export function parseArgs(argv: readonly string[]): SeedArgs;
export function seedWorld(
  options: SeedArgs & { fixtures: string; overlayDir: string },
): string;
