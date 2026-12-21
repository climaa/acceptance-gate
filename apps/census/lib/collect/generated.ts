/**
 * Generated source, told apart from written source from tracked files alone,
 * running nothing of the repository. A file a tool writes (an `openapi-ts`
 * client, a router's route tree, a protobuf module) is rewritten on the next
 * run, so nobody can act by hand on its complexity or its repeated blocks.
 *
 * A file is generated when its name says so (`*.gen.ts`, `*.generated.ts`,
 * `*_pb2.py`), or when a comment in its first lines does (`@generated`,
 * `auto-generated`, `DO NOT EDIT`).
 *
 * Census sets these files aside from what it records, never from what fallow
 * reads: a function over the ceiling, a refactoring target and a duplicated
 * block are read as if the files were not there. A block repeated between a
 * generated file and a written one is therefore no gap: the written copy is the
 * only one left. Their dead files and dependencies are kept, since a generated
 * file nothing imports is still dead, and fallow's own score still counts them:
 * re-scoring would need an ignore list written into the checkout, which an audit
 * never writes.
 */
import type { FallowReports } from './health.ts';
import type { PythonReports } from './python-health.ts';

/** A tracked file's text, or `undefined` when it cannot be read. */
export type ReadTracked = (path: string) => string | undefined;

/** What was set aside, repo-relative paths with their line counts. */
export interface Generated {
  files: ReadonlySet<string>;
  lines: number;
}

const CODE = /\.(?:[cm]?[jt]s|[jt]sx|py)$/;
const GENERATED_NAME =
  /(?:\.gen|\.generated|_pb2|_pb2_grpc)\.(?:[cm]?[jt]s|[jt]sx|pyi?)$/;
/** How far into a file a generator's notice is looked for. */
const HEADER_LINES = 10;
const COMMENT = /^\s*(?:\/\/|\/\*|\*|#|""")/;
const NOTICE =
  /@generated\b|\bauto-?generated\b|\bautomatically generated\b|\bdo not edit\b/i;

/** Whether a comment in the file's first lines says a tool wrote it. */
function hasNotice(text: string): boolean {
  return text
    .split('\n', HEADER_LINES)
    .some((line) => COMMENT.test(line) && NOTICE.test(line));
}

/** The lines a file holds, a last newline closing the last one. */
function lineCount(text: string): number {
  if (text === '') return 0;
  return text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
}

/** The tracked code files a tool wrote, by their name or their header. */
export function generatedFiles(tracked: readonly string[], read: ReadTracked): Generated {
  const files = new Set<string>();
  let lines = 0;
  for (const path of tracked) {
    if (!CODE.test(path)) continue;
    const text = read(path);
    if (text === undefined) continue;
    if (GENERATED_NAME.test(path) || hasNotice(text)) {
      files.add(path);
      lines += lineCount(text);
    }
  }
  return { files, lines };
}

type CloneGroup = FallowReports['dupesMild']['clone_groups'][number];

/** A clone group's written instances; it is gone when fewer than two remain. */
function writtenGroup(group: CloneGroup, files: ReadonlySet<string>): CloneGroup[] {
  const instances = group.instances.filter((i) => !files.has(i.file));
  return instances.length < 2 ? [] : [{ ...group, instances }];
}

/** fallow's reports with the generated files' complexity, targets and clones set aside. */
export function withoutGenerated(
  reports: FallowReports,
  generated: Pick<Generated, 'files'>,
): FallowReports {
  const { files } = generated;
  if (files.size === 0) return reports;
  const written = ({ path }: { path: string }) => !files.has(path);
  return {
    ...reports,
    health: {
      ...reports.health,
      ...(reports.health.targets && { targets: reports.health.targets.filter(written) }),
    },
    complexity: { findings: reports.complexity.findings.filter(written) },
    dupesMild: {
      ...reports.dupesMild,
      clone_groups: reports.dupesMild.clone_groups.flatMap((g) => writtenGroup(g, files)),
    },
  };
}

/** The Python tools' reports with the generated modules' functions set aside. */
export function pythonWithoutGenerated(
  reports: PythonReports,
  generated: Pick<Generated, 'files'>,
): PythonReports {
  if (generated.files.size === 0) return reports;
  return {
    ...reports,
    functions: reports.functions.filter((f) => !generated.files.has(f.path)),
  };
}
