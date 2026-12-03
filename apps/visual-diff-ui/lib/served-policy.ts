import * as policy from '@gate/visual-diff/policy';
import { STORYBOOK_BUILDS, type ServedStorybook } from './served-config';

/**
 * The served policy's optional exports, with the defaults a repository that lacks
 * one gets (design §3, D9).
 *
 * `types/visual-diff/policy.d.ts` declares the parent's policy, and a served
 * repository's is aliased in its place: every child exports what the console
 * imports by name, but not all of these — jardinero-gerad has no `LOCALES`, torn
 * no `STORYBOOKS`. A missing named import fails the bundle, so they are read here
 * off the namespace, by a key the bundler cannot see through, and defaulted.
 */

/** One Storybook as the console links to it: the differ policy's shape, plus the
 *  several id prefixes a config entry may claim (inventory C5, torn's native
 *  Storybook holds `native-…` and `screens-mobile-…`). */
export interface StorybookRoot {
  static: string;
  devPort: number;
  published?: string;
  globals?: readonly string[];
  idPrefix?: string;
  idPrefixes?: readonly string[];
}

interface OptionalExports {
  LOCALES?: readonly string[];
  STORYBOOKS?: readonly StorybookRoot[];
}

function optional<K extends keyof OptionalExports>(name: K): OptionalExports[K] {
  return (policy as unknown as Readonly<Record<string, unknown>>)[name] as
    OptionalExports[K] | undefined;
}

/** The locales a listed story is captured in; none for a policy without them. */
export const LOCALES: readonly string[] = optional('LOCALES') ?? [];

/**
 * The Storybooks a story links into. The served policy's `STORYBOOKS` when it
 * declares them (the parent, pension-imss, mape-tournament…); otherwise the
 * config's `storybooks[]` entries that name a `devPort`, each a root whose
 * `viewport` becomes a Storybook global (torn). Neither: no root, no link.
 */
export function storybookRoots(
  declared: readonly StorybookRoot[] | undefined,
  storybooks: readonly ServedStorybook[],
): readonly StorybookRoot[] {
  if (declared) return declared;

  return storybooks.flatMap(({ static: dir, devPort, idPrefixes, viewport }) =>
    devPort === undefined
      ? []
      : [
          {
            static: dir,
            devPort,
            ...(idPrefixes ? { idPrefixes } : {}),
            ...(viewport ? { globals: [`viewport.value:${viewport}`] } : {}),
          },
        ],
  );
}

export const STORYBOOK_ROOTS: readonly StorybookRoot[] = storybookRoots(
  optional('STORYBOOKS'),
  STORYBOOK_BUILDS,
);
