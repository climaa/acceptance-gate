// @ts-check
//
// What a finished run leaves behind: its timings, and the receipt for HEAD.
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

import { formatDuration } from './lock.mjs';
import { NOTES_REF, noteFor, TIMINGS_ENV } from './receipt.mjs';

/**
 * Say how long the gate waited and ran, and hand both to the hook that asked.
 *
 * @param {import('./receipt.mjs').Timings} timings
 * @returns {void}
 */
export function reportTimings(timings) {
  process.stdout.write(
    `  waited ${formatDuration(timings.waitedMs)} for the machine's gate lock, ` +
      `ran ${formatDuration(timings.ranMs)}\n`,
  );

  const file = process.env[TIMINGS_ENV];

  if (file !== undefined && file !== '') writeFileSync(file, JSON.stringify(timings));
}

/**
 * Write a receipt for HEAD after a passing run, so a tier the hook never runs
 * can still leave evidence.
 *
 * ONLY WHEN THE WORKING TREE IS CLEAN, which is the whole condition. This runner
 * checks the working tree; HEAD's tree is a different object the moment anything
 * is uncommitted, and a receipt naming HEAD after checking something else would
 * be precisely the false claim the receipt exists to prevent. A dirty tree gets
 * the run and no note.
 *
 * @param {string} root  The checkout whose HEAD ran.
 * @param {'fast' | 'full'} tier
 * @param {import('./receipt.mjs').Timings} timings
 * @returns {void}
 */
export function recordReceipt(root, tier, timings) {
  const status = spawnSync('git', ['status', '--porcelain'], {
    cwd: root,
    encoding: 'utf8',
  });

  if (status.status !== 0) return;

  if (status.stdout.trim() !== '') {
    process.stdout.write(
      `  no receipt written: the working tree is dirty, so HEAD is not what ran\n`,
    );

    return;
  }

  const head = spawnSync('git', ['rev-parse', 'HEAD'], {
    cwd: root,
    encoding: 'utf8',
  });

  if (head.status !== 0) return;

  const sha = head.stdout.trim();

  const noted = spawnSync(
    'git',
    ['notes', `--ref=${NOTES_REF}`, 'add', '-f', '-m', noteFor(sha, tier, timings), sha],
    { cwd: root, encoding: 'utf8' },
  );

  // The checks passed either way, so this is said and not failed on.
  if (noted.status !== 0) {
    process.stdout.write(
      `  no receipt written: git notes failed\n  ${(noted.stderr ?? '').trim()}\n`,
    );

    return;
  }

  process.stdout.write(`  receipt written for ${sha.slice(0, 7)} (${tier})\n`);
}
