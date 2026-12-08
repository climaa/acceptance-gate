import { cacheLife } from 'next/cache';

import { readCommitted } from '@/lib/committed.ts';
import { visualDiffConsole } from '@/lib/console-url.ts';
import { workspaceParams, workspaceView, type WorkspaceView } from '@/lib/workspace.ts';

/**
 * A workspace page's view, or `null` when no workspace lives at `slug`. The
 * address is checked against the cached params first, so a made-up URL answers
 * `null` without leaving a cache entry of its own behind.
 */
export async function loadWorkspaceView(slug: string): Promise<WorkspaceView | null> {
  const known = (await loadWorkspaceParams()).some((p) => p.workspace === slug);
  return known ? cachedWorkspaceView(slug) : null;
}

/**
 * The view of the committed measurement, cached for the same reason and as long
 * as the home's (`home-view.ts`): every page reads the same file, and the frame
 * around it already asks for the home's view.
 */
async function cachedWorkspaceView(slug: string): Promise<WorkspaceView | null> {
  'use cache';
  cacheLife('days');
  const committed = readCommitted(process.cwd());
  return committed.state === 'measured'
    ? workspaceView(committed.measurement, slug, committed.map, visualDiffConsole())
    : null;
}

/** One page per workspace and pseudo-workspace the committed measurement lists. */
export async function loadWorkspaceParams(): Promise<{ workspace: string }[]> {
  'use cache';
  cacheLife('days');
  const committed = readCommitted(process.cwd());
  return committed.state === 'measured' ? workspaceParams(committed.measurement) : [];
}
