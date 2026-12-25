import { describe, expect, it, vi } from 'vitest';

import { accept, check } from '../commands.mjs';
import { EXIT, REVIEW_ONLY_TAG, SKIP_TAG, parseVariantKey } from '../policy.mjs';
import { ROOT, fakeGate, story } from './fixtures/fake-gate.mjs';

// A repository with looks of its own to review, whatever this one lists.
vi.mock('../project.mjs', async (original) => ({
  ...(await original()),
  REVIEW_THEMES: ['jungle', 'cave'],
}));

const BUTTON = story('atoms-button--primary');
const HELD = story('atoms-button--held', { tags: [REVIEW_ONLY_TAG] });

const idsOf = (variants) => [...new Set(variants.map((variant) => variant.id))];
const themesOf = (variants) => variants.map((variant) => variant.theme);

describe('a story held back for review', () => {
  it('is left out of the gate’s run, and named in a line of its own', async () => {
    // Arrange
    const gate = fakeGate({ stories: [BUTTON, HELD] });

    // Act
    const { summary } = await check(gate, { rootDir: ROOT });

    // Assert
    expect(idsOf(gate.captured)).toEqual([BUTTON.id]);
    expect(summary.warnings).toContain(
      `1 story(ies) review only (${REVIEW_ONLY_TAG}): ${HELD.id}`,
    );
  });

  it('is captured when a person asks for it', async () => {
    // Arrange
    const gate = fakeGate({ stories: [BUTTON, HELD] });

    // Act
    await check(gate, { rootDir: ROOT, includeReviewOnly: true });

    // Assert
    expect(idsOf(gate.captured)).toEqual([BUTTON.id, HELD.id]);
  });

  it('is captured by nothing when it is skipped too', async () => {
    // Arrange
    const both = story('atoms-button--both', { tags: [REVIEW_ONLY_TAG, SKIP_TAG] });
    const gate = fakeGate({ stories: [BUTTON, both] });

    // Act
    await check(gate, { rootDir: ROOT, includeReviewOnly: true });

    // Assert
    expect(idsOf(gate.captured)).toEqual([BUTTON.id]);
  });

  it('breaks a run it is all of, naming the tag that holds it', async () => {
    // Arrange
    const gate = fakeGate({ stories: [HELD] });

    // Act
    const { exitCode, message } = await check(gate, { rootDir: ROOT });

    // Assert
    expect(exitCode).toBe(EXIT.broken);
    expect(message).toContain(`${HELD.id} (${REVIEW_ONLY_TAG})`);
  });

  it('is never written by accept, asked for or not', async () => {
    // Arrange
    const asked = fakeGate({ stories: [BUTTON, HELD] });
    const unasked = fakeGate({ stories: [BUTTON, HELD] });

    // Act
    const refused = await accept(asked, { rootDir: ROOT, includeReviewOnly: true });
    const accepted = await accept(unasked, { rootDir: ROOT });

    // Assert
    expect(refused.exitCode).toBe(EXIT.broken);
    expect(asked.writes.size).toBe(0);
    expect(accepted.written.map((key) => parseVariantKey(key)?.id)).toEqual([
      BUTTON.id,
      BUTTON.id,
    ]);
  });

  it('is refused by accept when a planner hands it over anyway', async () => {
    // Arrange
    const gate = fakeGate({ stories: [BUTTON] });
    const plan = gate.planCaptures;
    gate.planCaptures = (...args) => ({ ...plan(...args), reviewOnly: [BUTTON.id] });

    // Act
    const { exitCode, message } = await accept(gate, { rootDir: ROOT });

    // Assert
    expect(exitCode).toBe(EXIT.broken);
    expect(message).toContain('never baselined');
    expect(gate.writes.size).toBe(0);
  });
});

describe('a review theme', () => {
  it('is no part of the gate’s run', async () => {
    // Arrange
    const gate = fakeGate({ stories: [BUTTON] });

    // Act
    await check(gate, { rootDir: ROOT });

    // Assert
    expect(themesOf(gate.captured)).toEqual(['light', 'dark']);
  });

  it('is shot on request, reported, and compared against nothing', async () => {
    // Arrange
    const gate = fakeGate({ stories: [BUTTON] });

    // Act
    const { summary } = await check(gate, { rootDir: ROOT, reviewThemes: ['jungle'] });

    // Assert
    expect(themesOf(gate.captured)).toEqual(['light', 'dark', 'jungle']);
    expect(themesOf(gate.compared)).toEqual(['light', 'dark']);
    expect(summary.warnings.join(' ')).toContain('review theme(s) jungle');
  });

  it('names a variant whose key reads back', () => {
    // Arrange & Act
    const variant = parseVariantKey('atoms__desktop__cave__atoms-button--primary');

    // Assert
    expect(variant?.theme).toBe('cave');
  });

  it('breaks the run when it is not one of the listed', async () => {
    // Arrange
    const gate = fakeGate({ stories: [BUTTON] });

    // Act
    const { exitCode, message } = await check(gate, {
      rootDir: ROOT,
      reviewThemes: ['sepia'],
    });

    // Assert
    expect(exitCode).toBe(EXIT.broken);
    expect(message).toContain('sepia is not a review theme (jungle, cave)');
  });

  it('is refused by accept, writing nothing', async () => {
    // Arrange
    const gate = fakeGate({ stories: [BUTTON] });

    // Act
    const { exitCode } = await accept(gate, { rootDir: ROOT, reviewThemes: ['cave'] });

    // Assert
    expect(exitCode).toBe(EXIT.broken);
    expect(gate.writes.size).toBe(0);
  });
});
