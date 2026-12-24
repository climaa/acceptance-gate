// The `--rules-only` report: the values and variables rules alone, one line per board.
import { VARIABLES_SOURCE, readBoard, variableProblems } from './board-file.mjs';
import { ROOT, loadBoards } from './files.mjs';
import { HOLD_SIZES } from './project.mjs';
import { rawValueReport } from './raw-values.mjs';

/**
 * One board's line in `--rules-only` mode, then the problems beneath it (the first
 * 20, so one broken board cannot bury the others).
 *
 * @param {string} stem
 * @param {{ problems: string[], tally: Tally }} report  Its `rawValueReport`.
 * @param {{ count: number, differ: boolean }} variables  Its variables against 00's.
 * @returns {{ ok: boolean, lines: string[] }}
 */
export function rulesLine(stem, { problems, tally }, variables) {
  const ok = problems.length === 0 && !variables.differ;
  const counts =
    `colour ${tally.colour} · size ${tally.size} · exempt ${tally.exempt} · ` +
    `chrome ${tally.chrome} · variables ${variables.count}`;
  const lines = [
    `${ok ? 'ok  ' : 'FAIL'} ${`${stem}.pen`.padEnd(26)} ${counts}` +
      (variables.differ ? ` (differ from ${VARIABLES_SOURCE}.pen)` : ''),
    ...problems.slice(0, 20).map((problem) => `      ${problem}`),
  ];
  if (problems.length > 20) lines.push(`      … ${problems.length - 20} more`);
  return { ok, lines };
}

/** The `--rules-only` line of one readable board. */
function rulesLineOf(stem, documents, boards, source) {
  const report = rawValueReport(documents[stem], stem, { sizes: HOLD_SIZES });
  const variables = {
    count: Object.keys(documents[stem].variables ?? {}).length,
    differ: source !== undefined && boards[stem].fingerprint !== source,
  };
  return rulesLine(
    stem,
    { ...report, problems: [...boards[stem].problems, ...report.problems] },
    variables,
  );
}

/**
 * `--rules-only`: the values and variables rules, one line per board, and whether
 * every board passed. An untracked board is a `skip` line, not a failure.
 *
 * @param {string} [root]
 * @returns {{ ok: boolean, lines: string[] }}
 */
export function rulesOnlyReport(root = ROOT) {
  const { stems, documents, unreadable, untracked } = loadBoards(root);
  const boards = Object.fromEntries(
    stems.map((stem) => [stem, readBoard(documents[stem], stem)]),
  );
  const source = boards[VARIABLES_SOURCE]?.fingerprint;
  // With no source there is nothing to compare against, so no board is blamed for
  // drifting from it: the one missing-source line says what is wrong. A source
  // that is tracked but unreadable has its own line below.
  const missing =
    source === undefined && !(`${VARIABLES_SOURCE}.pen` in unreadable)
      ? variableProblems({})
      : [];
  const lines = [
    ...missing.map((problem) => `FAIL ${problem}`),
    ...Object.entries(unreadable).map(([name, why]) => `FAIL ${name.padEnd(26)} ${why}`),
  ];
  let ok = lines.length === 0;

  for (const stem of stems) {
    const line = rulesLineOf(stem, documents, boards, source);
    ok &&= line.ok;
    lines.push(...line.lines);
  }
  for (const name of untracked) {
    lines.push(`skip ${name.padEnd(26)} untracked: \`git add\` it to check it`);
  }

  return { ok, lines };
}
