/**
 * The token contract's rules, each a function from the sheets to what breaks it. Kept
 * apart from the cases that run them, so a test can hand each one a sheet that is wrong.
 */
import { existsSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';

import type { Declaration, Rule } from 'postcss';

import { colourLiteralIn } from './colour';
import {
  declarationsOf,
  sourceUrls,
  themeSelector,
  tokenReferenced,
  type TokenSheets,
  unquote,
} from './token-sheets';

const isRole = (decl: Declaration) => decl.prop.startsWith('--color-');

/**
 * A role opts out of the themes' remap with a trailing comment on its own line saying
 * `theme-invariant`. The trailing comment and not the preceding one: tokens.css heads
 * each group with a block comment, so keying off that would exempt every role under it.
 */
const isMarkedThemeInvariant = (decl: Declaration): boolean => {
  const next = decl.next();
  return (
    next?.type === 'comment' &&
    !(next.raws.before ?? '').includes('\n') &&
    next.text.includes('theme-invariant')
  );
};

const at = (sheet: string, decl: Declaration) => `${sheet}:${decl.source?.start?.line}`;

/** Every variable the rules and the components read without a fallback. */
export const variablesRead = ({ ruleSheets, components, read }: TokenSheets) => {
  const names = new Set<string>();
  for (const file of [...ruleSheets, ...components])
    for (const [, name = ''] of read(file).matchAll(/var\(\s*(--[\w-]*\w)\s*\)/g))
      names.add(name);
  return names;
};

/**
 * Those that nothing declares. The shared components state no token of their own: a role
 * the extend package drops leaves their rule reading nothing, and the browser says
 * nothing about it. A component may set a variable on its own element, and Shiki sets
 * its own on the code it colours.
 */
export const undeclaredVariables = (sheets: TokenSheets): string[] => {
  const declared = new Set(sheets.rootDecls.map((decl) => decl.prop));
  for (const sheet of sheets.ruleSheets)
    sheets.parseSheet(sheet).walkDecls(/^--/, (decl) => {
      declared.add(decl.prop);
    });
  const source = sheets.components.map(sheets.read).join('\n');
  const setInline = (name: string) =>
    name.startsWith('--shiki-') || source.includes(`'${name}'`);

  return [...variablesRead(sheets)]
    .filter((name) => !declared.has(name) && !setInline(name))
    .sort();
};

/** Raw `--c-*` steps read outside the token sheets. */
export const rawStepEscapes = ({ ruleSheets, components, read }: TokenSheets): string[] =>
  [...components, ...ruleSheets].flatMap((file) =>
    read(file)
      .split('\n')
      .flatMap((line, index) =>
        line.includes('--c-') ? [`${file}:${index + 1}: ${line.trim()}`] : [],
      ),
  );

/** Raw `--c-*` steps that no role reads in any theme. */
export const orphanSteps = ({ rootDecls, blockDecls }: TokenSheets): string[] => {
  const roleValues = [...rootDecls, ...[...blockDecls.values()].flat()]
    .filter(isRole)
    .map((decl) => decl.value)
    .join(' ');

  return rootDecls
    .map((decl) => decl.prop)
    .filter((prop) => prop.startsWith('--c-') && !roleValues.includes(`var(${prop})`));
};

/** Roles of `:root` that a theme's block neither remaps nor is excused from. */
export const unremappedRoles = (
  { rootDecls, blockDecls }: TokenSheets,
  theme: string,
): string[] => {
  const remapped = new Set((blockDecls.get(theme) ?? []).map((decl) => decl.prop));
  return rootDecls
    .filter(isRole)
    .filter((decl) => !remapped.has(decl.prop) && !isMarkedThemeInvariant(decl))
    .map((decl) => decl.prop);
};

/** The `[data-theme]` selectors the sheets hold that no theme accounts for. */
export const unknownThemeBlocks = ({ sheets, blockThemes }: TokenSheets): string[] => {
  const known = new Set(blockThemes.map(themeSelector));
  const selectors = new Set<string>();
  for (const sheet of sheets)
    sheet.walkRules(/data-theme/, (rule) => {
      selectors.add(rule.selector);
    });
  return [...selectors].filter((selector) => !known.has(selector));
};

/** Colours a rule sheet states for itself. */
export const colourLiterals = (sheets: TokenSheets, sheet: string): string[] => {
  const literals: string[] = [];
  sheets.parseSheet(sheet).walkDecls((decl) => {
    const literal = colourLiteralIn(decl.value);
    if (literal !== undefined)
      literals.push(`${at(sheet, decl)}: ${decl.prop}: ${literal}`);
  });
  return literals;
};

/** Font families a rule sheet writes out rather than reading from a token. */
export const familyLiterals = (sheets: TokenSheets, sheet: string): string[] => {
  const literals: string[] = [];
  sheets.parseSheet(sheet).walkDecls('font-family', (decl) => {
    if (tokenReferenced(decl.value) === undefined)
      literals.push(`${at(sheet, decl)}: ${decl.value}`);
  });
  return literals;
};

/** What is wrong with the weight one rule asks for, or undefined. */
const weightOffence = (
  sheets: TokenSheets,
  rule: Rule,
  inheritedFamily: (selector: string) => string,
): string | undefined => {
  const declarations = declarationsOf(rule);
  const weight = declarations.get('font-weight');
  if (weight === undefined) return undefined;

  const weightToken = tokenReferenced(weight);
  if (weightToken === undefined)
    return `${rule.selector}: font-weight: ${weight} is not a token`;

  const declaredFamily = declarations.get('font-family');
  const familyToken =
    declaredFamily === undefined
      ? inheritedFamily(rule.selector)
      : tokenReferenced(declaredFamily);
  if (familyToken === undefined)
    return `${rule.selector}: font-family: ${declaredFamily} is not a token`;

  const [family = ''] = sheets.familyStack(familyToken);
  const asked = sheets.resolveToken(sheets.baseTheme, weightToken);
  return sheets.weightsDeclaredBy(family).has(asked)
    ? undefined
    : `${rule.selector}: ${family} has no ${asked} face`;
};

/** Rules of a sheet that ask a family for a weight it ships no face for. */
export const unhostedWeights = (
  sheets: TokenSheets,
  sheet: string,
  inheritedFamily: (selector: string) => string,
): string[] => {
  const offenders: string[] = [];
  sheets.parseSheet(sheet).walkRules((rule) => {
    const restated =
      sheet !== 'overrides.css' &&
      rule.selectors.every((selector) => sheets.restatedWeights.has(selector));
    if (restated) return;
    const offence = weightOffence(sheets, rule, inheritedFamily);
    if (offence !== undefined) offenders.push(offence);
  });
  return offenders;
};

/**
 * Families that resolve to whatever face the machine happens to have. One of these in a
 * stack is the whole determinism problem: a local capture and a CI capture would then
 * disagree forever, whatever the baseline says.
 */
const SYSTEM_FAMILIES = new Set(
  [
    'system-ui',
    '-apple-system',
    'ui-sans-serif',
    'ui-monospace',
    'SFMono-Regular',
    'SF Mono',
    'Segoe UI',
    'Roboto',
    'Helvetica Neue',
    'Menlo',
    'Consolas',
    'Liberation Mono',
  ].map((family) => family.toLowerCase()),
);

/** System families in a token's stack. One this repository hosts itself is no longer
 *  the machine's to resolve. */
export const systemFamiliesIn = (
  { familyStack, hostedFamilies }: TokenSheets,
  token: string,
): string[] =>
  familyStack(token).filter(
    (family) => SYSTEM_FAMILIES.has(family.toLowerCase()) && !hostedFamilies.has(family),
  );

/** The sheets styles.css imports, as it writes them. */
export const manifestImports = ({ parseSheet }: TokenSheets): string[] => {
  const imported: string[] = [];
  parseSheet('styles.css').walkAtRules('import', (rule) => {
    imported.push(unquote(rule.params));
  });
  return imported;
};

/** Weights a `--weight-*` token asks for that no face is declared at. */
export const weightsWithNoFace = ({ rootDecls, faces }: TokenSheets): string[] => {
  const declared = new Set(faces.map((face) => face.weight));
  return rootDecls
    .filter((decl) => decl.prop.startsWith('--weight-'))
    .map((decl) => decl.value)
    .filter((weight) => !declared.has(weight));
};

/** Faces whose `src:` names a file that is not on disk. */
export const missingFontFiles = ({ faces, src }: TokenSheets): string[] =>
  faces.flatMap((face) =>
    sourceUrls(face)
      .filter((url) => !existsSync(resolve(src, url)))
      .map((url) => `${face.label}: ${url}`),
  );

/** The committed font files, without those of a folder exempt from the woff2 rule. */
export const boundFontFiles = (
  { fontFiles }: TokenSheets,
  exemptDirs: readonly string[],
): string[] => fontFiles.filter((entry) => !exemptDirs.includes(dirname(entry)));

/** Committed woff2 files that no face names. */
export const orphanFontFiles = ({ faces, fontFiles }: TokenSheets): string[] => {
  const referenced = new Set(faces.flatMap(sourceUrls).map((url) => basename(url)));
  return fontFiles.filter(
    (entry) => entry.endsWith('.woff2') && !referenced.has(basename(entry)),
  );
};
