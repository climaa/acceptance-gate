// What this repository answers for its Sandcastle runs. Every other file in this
// directory is shared with the child projects and is the same in all of them, but
// for the three this one stands beside: `Dockerfile.project`, which adds to the
// image, `agent-docs/PROJECT_STANDARDS.md`, which adds to the review contract, and
// the gitignored `.env`.
//
// Imports only types: anything here may read it.
import type { ImageTool } from './sandcastle-image-freshness.mts';
import type { Landing } from './sandcastle-pr-queue.mts';

/**
 * How a PR reaches `main`. `auto-merge` arms GitHub's, which lands it once the
 * required checks pass, and updates a branch that falls behind. `direct` merges it
 * at once: for a private repository on a plan without rulesets, where auto-merge
 * is refused in silence and there is no check to wait for.
 */
export const LANDING: Landing = { how: 'auto-merge', method: 'squash' };

/** Whether a sandbox may be handed the Turbo remote-cache credentials. */
export const REMOTE_CACHE: boolean = true;

/** The Claude Code CLI the image installs: `latest`, or an exact `X.Y.Z`. */
export const CLAUDE_CODE_VERSION: string = 'latest';

/** What `Dockerfile.project` installs that a run cannot do without. */
export const IMAGE_TOOLS: readonly ImageTool[] = [];
