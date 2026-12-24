import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';

import { repoOf, type StorybookUnderTest } from './app';

/**
 * What the `.pen` files under `designs/` actually are, and what `.gitattributes`
 * is allowed to say about them.
 *
 * This app is the only workspace that consumes `designs/` — it serves
 * `designs/exports` and its docs name the `.pen` as the source of truth — so the fact lands here rather than in a
 * workspace that has never opened one.
 *
 * The `binary` marking is right and stays. What these cases pin is the reason
 * given for it. `.gitattributes` used to call the source an encrypted binary; it
 * is UTF-8 JSON in the clear, and anyone who clones this repo can read every
 * board in it with `cat`. That is fine for this project, but it has to be a
 * known fact rather than an assumed non-fact — outside this repo the Pencil MCP
 * server tells agents `.pen` files are encrypted and must never be read
 * directly, and this line was the repo-side corroboration of that.
 */
export function checkBoards(storybook: StorybookUnderTest) {
  const repo = repoOf(storybook);
  const gitattributes = fs.readFileSync(path.join(repo, '.gitattributes'), 'utf8');

  // The rule and the comment block immediately above it, whatever they say.
  const [, comment = '', attributes = ''] =
    /((?:^#.*\n)*)^designs\/\*\*\/\*\.pen (.+)$/m.exec(gitattributes) ?? [];

  // Every board file, and every template starter where the repository carries them:
  // one `.pen` per board in each.
  const homes = ['', 'template'].filter((dir) =>
    fs.existsSync(path.join(repo, 'designs', dir)),
  );
  const boards = homes.flatMap((dir) =>
    fs
      .readdirSync(path.join(repo, 'designs', dir))
      .filter((entry) => entry.endsWith('.pen'))
      .map((entry) => path.join(dir, entry)),
  );

  describe('the rule in .gitattributes', () => {
    it('exists', () => {
      expect(attributes).not.toBe('');
    });

    it('matches a source that is actually committed', () => {
      expect(boards).not.toEqual([]);
    });

    // `binary` is git's built-in macro for `-diff -merge -text`. `-merge` is the
    // half that matters most: a three-way textual merge of two Pencil saves can
    // land a document Pencil will not reopen, and no gate here would catch it.
    it('marks the source binary, which is what suppresses the line merge', () => {
      expect(attributes.split(/\s+/)).toContain('binary');
    });

    // A canary for the exact claim that was here, not a proof about prose — the
    // cases below are what actually read the bytes. It matches the assertion form
    // ("are encrypted binaries") and not the denial the comment now makes, so
    // stating the true fact does not red it.
    it('does not assert that the source is encrypted', () => {
      expect(comment).not.toMatch(/\b(?:is|are)\s+(?:an?\s+)?encrypted\b/i);
      expect(comment).not.toMatch(/\bencrypted\s+binar/i);
    });
  });

  describe.each(boards)('designs/%s', (name) => {
    const bytes = fs.readFileSync(path.join(repo, 'designs', name));

    // Decoded and re-encoded rather than sniffed: a byte sequence that survives
    // the round trip is UTF-8, and one that does not comes back with U+FFFD and a
    // different length. An encrypted or compressed payload fails here.
    it('is text — UTF-8 that survives a decode/encode round trip', () => {
      const text = bytes.toString('utf8');

      expect(Buffer.from(text, 'utf8').equals(bytes)).toBe(true);
      expect(text).not.toContain('�');
    });

    it('is a Pencil document in the clear, parseable with any JSON reader', () => {
      const document: unknown = JSON.parse(bytes.toString('utf8'));

      expect(document).toMatchObject({ version: expect.any(String) });
    });
  });
}
