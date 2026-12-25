/**
 * The most one still's file may weigh, in bytes, in either theme: what
 * §5.3's validator holds every WebP under `public/stills/` to.
 *
 * Provisional. The plan sets it in the stills PR, at what that run measured,
 * in its own commit; until then it is the first measured run's largest file
 * with headroom, so the lane can be proven without inventing a number.
 */
export const STILLS_BUDGET_BYTES = 200_000;
