// @ts-check
//
// `pnpm gate --verify [ref]`: what the receipts say about a tree.
import { findReceipt, treeOf } from './receipt.mjs';

/**
 * Was this tree ever verified?
 *
 * BY TREE, NOT BY COMMIT, and that is the whole of it. A receipt is written on
 * the branch tip that was pushed; a squash-merge then lands a NEW commit that no
 * note is attached to, so `git notes show main` answers "no note found" for a
 * tree the gate did check. Asking by tree finds the receipt that vouches for it.
 *
 * This does not re-run anything and cannot: it reports what a machine claimed,
 * which is what a receipt is. A tree with no receipt is a tree nothing here can
 * speak for — it may have been verified on someone else's machine and never
 * published, or pushed with `SC_SKIP_GATE=1`, or never checked at all.
 *
 * @param {string} ref
 * @param {'fast' | 'full' | undefined} demanded  The tier the receipt must have.
 * @returns {boolean} Whether a receipt answers for the ref.
 */
export function reportReceipt(ref, demanded) {
  const receipt = findReceipt(ref);

  if (receipt === null) {
    process.stdout.write(
      `✗ no receipt for ${ref} (tree ${treeOf(ref).slice(0, 12)})\n` +
        `  nothing here can say this tree was verified. \`git fetch origin ` +
        `'refs/notes/*:refs/notes/*'\` first if the receipt was written elsewhere.\n`,
    );

    return false;
  }

  const via = receipt.sha.slice(0, 7);

  // Asking for `full` and getting `fast` is a real answer, not a missing one:
  // the tree was checked, but not by the check that reads pixels.
  if (demanded === 'full' && receipt.tier !== 'full') {
    process.stdout.write(
      `✗ ${ref} verified at the ${receipt.tier} tier, not full — ` +
        `receipt on ${via}, ${receipt.at}\n` +
        `  the differ never ran for this tree. \`pnpm gate --tier full\` writes ` +
        `the stronger receipt.\n`,
    );

    return false;
  }

  process.stdout.write(
    `✓ ${ref} verified (${receipt.tier}) — receipt on ${via}, ${receipt.at}\n`,
  );

  return true;
}
