/**
 * The cover's Play, carried to `/start` as in-app state rather than in the
 * address: §7.5's "Play is a press, never a mount". The press asks; the page
 * takes the ask once, as it mounts after the router's navigation. A reload or
 * a shared link carries no press, so neither plays.
 */
let asked = false;

/** The reader pressed Play somewhere that leads to the tour's page. */
export function requestPlayback(): void {
  asked = true;
}

/** Whether Play was pressed on the way here; asking again says no. */
export function takePlaybackRequest(): boolean {
  const was = asked;

  asked = false;

  return was;
}
