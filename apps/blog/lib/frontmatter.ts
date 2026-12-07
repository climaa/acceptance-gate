import { parse } from 'yaml';

/**
 * A post's leading `---` fence, YAML only. gray-matter also honoured `---js`, which
 * it `eval`ed (CVE-2026-78847, no fixed release); here any other fence is not front
 * matter at all, so the post fails its schema with its file name instead of running.
 */
const FENCE = /^﻿?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

export interface SplitPost {
  data: Record<string, unknown>;
  content: string;
}

function isMap(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A fence whose YAML is not a map (a list, a scalar) yields `{}`; the schema refuses it. */
export function splitFrontmatter(raw: string): SplitPost {
  const match = FENCE.exec(raw);
  if (!match) return { data: {}, content: raw };
  const parsed: unknown = parse(match[1] ?? '');
  return { data: isMap(parsed) ? parsed : {}, content: raw.slice(match[0].length) };
}
