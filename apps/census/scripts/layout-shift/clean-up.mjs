// One clean-up for a run that starts a server: it closes the browser and the
// proxies and stops the server's process group, however the run ends. Node runs
// no `finally` on a signal, and a signal to the process that spawned this one
// never reaches it, so the same clean-up also answers SIGINT, SIGTERM, SIGHUP and
// the loss of the parent process.
import { rmSync, writeFileSync } from 'node:fs';

import { closeProxies } from './proxy.mjs';
import { groupAlive, stopGroup } from './server.mjs';

export const SIGNALS = /** @type {const} */ (['SIGINT', 'SIGTERM', 'SIGHUP']);
/** The exit code of a run stopped by each signal: 128 and its number. */
const STOPPED_CODE = { SIGINT: 130, SIGTERM: 143, SIGHUP: 129 };
/** How often the parent process is looked for. */
const PARENT_POLL = 1000;

/**
 * @param {{ budget: number, groupFile?: string, log: (line: string) => void }} options
 *   `budget` is what closing may take before the group gets SIGKILL; `groupFile`,
 *   where the server's group id is written the moment it exists, so a caller that
 *   had to SIGKILL this process can still stop the group.
 */
export function createCleanUp({ budget, groupFile, log }) {
  let browser;
  let pgid;
  let running;

  const forget = () => {
    if (groupFile) rmSync(groupFile, { force: true });
  };

  async function closeAll() {
    closeProxies();
    const closing = browser?.close().catch(() => undefined);
    const stopping =
      pgid === undefined
        ? undefined
        : stopGroup(pgid, budget).then((how) => log(`Process group ${pgid} ${how}`));
    // A browser that never closes still lets the group be stopped, and the run end.
    let timer;
    const spent = new Promise((done) => (timer = setTimeout(done, budget)));
    await Promise.race([Promise.all([closing, stopping]), spent]);
    // Left running, it would keep the process alive for the whole budget.
    clearTimeout(timer);
    // The group, unlike the browser, has nobody else to stop it.
    if (pgid !== undefined && groupAlive(pgid)) await stopGroup(pgid, 0);
    if (pgid !== undefined) forget();
  }

  return {
    browser(opened) {
      browser = opened;
    },
    /** The group now running: the build's, then the server's. */
    group(id) {
      pgid = id;
      if (groupFile) writeFileSync(groupFile, `${id}\n`);
    },
    /** The group has ended by itself. */
    ended(id) {
      if (pgid !== id) return;
      pgid = undefined;
      forget();
    },
    /** Closes everything once; a second call waits for the first. */
    run() {
      running ??= closeAll().catch((cause) =>
        log(`The clean-up failed: ${cause.message}`),
      );
      return running;
    },
  };
}

/**
 * Runs the clean-up on any of {@link SIGNALS} and when the parent process is gone,
 * then exits: by then no child of this run is left. Returns what undoes it.
 * @param {{ run: () => Promise<unknown> }} cleanUp
 * @param {{ exit?: (code: number) => void, parent?: () => number, every?: number,
 *   log: (line: string) => void }} options `parent` gives the parent's pid now, and is
 *   asked `every` so many milliseconds.
 */
export function stopOn(
  cleanUp,
  { exit = process.exit, parent = () => process.ppid, every = PARENT_POLL, log },
) {
  const first = parent();
  const stop = async (why, code) => {
    log(`Stopping: ${why}`);
    await cleanUp.run();
    exit(code);
  };
  const handlers = SIGNALS.map((signal) => {
    const handler = () => void stop(signal, STOPPED_CODE[signal]);
    process.on(signal, handler);
    return [signal, handler];
  });
  const watch = setInterval(() => {
    if (parent() === first) return;
    clearInterval(watch);
    void stop('the parent process is gone', 1);
  }, every);
  watch.unref();
  return () => {
    clearInterval(watch);
    for (const [signal, handler] of handlers) process.off(signal, handler);
  };
}
