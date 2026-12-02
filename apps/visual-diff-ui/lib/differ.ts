import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as ownArtifacts from '@gate/visual-diff/artifacts';
import * as ownCapture from '@gate/visual-diff/capture';
import * as ownCompare from '@gate/visual-diff/compare';
import * as ownLedger from '@gate/visual-diff/ledger';
import * as ownPolicy from '@gate/visual-diff/policy';
import { differExport } from '../scripts/served-differ.mjs';
import { type ServedRepo, servedRepo } from './served-repo';

/**
 * The served repository's differ, as the server runs it (D8, D9, FR-V3).
 *
 * `policy` reaches the bundles through next.config.mjs's alias, so every module
 * that imports it reads the served repository's. The four modules a compare runs —
 * `compare`, `ledger`, `artifacts`, `capture` — reach pngjs, pixelmatch and
 * playwright and are never bundled, so the alias cannot reach them: they are loaded
 * here, at request time, off the served differ's own `exports`, with their
 * dependencies resolved from the served repository's `node_modules`. `policy` is
 * loaded beside them, so what a compare parses a key with and what it compares
 * with are one repository's, whichever build is running.
 *
 * Unnamed — no `VISUAL_DIFF_SERVED_ROOT` — nothing is loaded: the console runs the
 * differ it was installed with, as it always has, which is how `pnpm dev`, the e2e
 * suite and a deployment keep working (NFR2).
 */
export interface Differ {
  policy: typeof ownPolicy;
  compare: typeof ownCompare;
  ledger: typeof ownLedger;
  artifacts: typeof ownArtifacts;
  capture: typeof ownCapture;
}

const OWN: Differ = {
  policy: ownPolicy,
  compare: ownCompare,
  ledger: ownLedger,
  artifacts: ownArtifacts,
  capture: ownCapture,
};

/** One module of the differ at `differDir`, by the subpath its `exports` names. The
 *  specifier is a computed file URL the bundler is told to leave alone: it is the
 *  served tree's file, loaded by Node as it is on disk. */
async function load<T>(differDir: string, subpath: string): Promise<T> {
  const url = pathToFileURL(differExport(differDir, subpath)).href;

  return (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url)) as T;
}

async function loadServed(differDir: string): Promise<Differ> {
  const [policy, compare, ledger, artifacts, capture] = await Promise.all([
    load<typeof ownPolicy>(differDir, './policy'),
    load<typeof ownCompare>(differDir, './compare'),
    load<typeof ownLedger>(differDir, './ledger'),
    load<typeof ownArtifacts>(differDir, './artifacts'),
    load<typeof ownCapture>(differDir, './capture'),
  ]);

  return { policy, compare, ledger, artifacts, capture };
}

/** Loaded once per differ directory: Node caches the modules anyway, and the
 *  promise keeps two concurrent requests from racing the first load. */
const loaded = new Map<string, Promise<Differ>>();

/**
 * The differ a compare of `repo`'s sets runs: the served repository's own when one
 * is named, the installed one otherwise. A named repository with no root never gets
 * here — the caller has already refused with NO_CHECKOUT — so a null `differDir`
 * reads as the installed differ rather than as a guess at another.
 */
export function differFor(repo: ServedRepo = servedRepo()): Promise<Differ> {
  if (!repo.named || !repo.differDir) return Promise.resolve(OWN);

  const dir = path.resolve(repo.differDir);
  let differ = loaded.get(dir);
  if (!differ) {
    differ = loadServed(dir);
    // A failed load is not remembered: a worktree mid-sync answers again later.
    differ.catch(() => loaded.delete(dir));
    loaded.set(dir, differ);
  }

  return differ;
}
