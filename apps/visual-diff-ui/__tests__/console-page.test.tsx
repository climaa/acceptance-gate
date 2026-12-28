// Imported explicitly rather than relying on `globals: true` — tsconfig's
// `**/*.tsx` include means tsc typechecks this file.
import { isValidElement, Suspense, type ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { Skeleton, type SkeletonProps } from '@gate/ui';
import ConsolePage from '../app/page';
import ReportPage from '../app/report/[id]/page';
import SetPage from '../app/set/[label]/page';
import { ConsoleContents } from '../components/ConsoleContents';
import { ReportContents } from '../components/ReportContents';
import { SetContents } from '../components/SetContents';

/**
 * The console's three first pages: each draws a skeleton while its read is in
 * flight, and hands that read what the route was asked for.
 *
 * Asserted on the element each returns rather than rendered, as shot-page does:
 * the reads are console-contents', report-contents' and set-contents'.
 */

type Children = { children: unknown };
type SuspenseElement = ReactElement<{ fallback: unknown; children: unknown }>;

/** The `<Suspense>` each page puts inside its `<Stack>`. */
const boundaryOf = (page: unknown) =>
  (page as ReactElement<Children>).props.children as SuspenseElement;

const fallbackOf = (page: unknown) => boundaryOf(page).props.fallback;
const contentsOf = (page: unknown) =>
  boundaryOf(page).props.children as ReactElement<Record<string, unknown>>;

type ReportProps = Parameters<typeof ReportPage>[0];
type SetProps = Parameters<typeof SetPage>[0];

describe('ConsolePage', () => {
  it('shows a six-line skeleton while the instance is still being read', () => {
    // Act
    const page = ConsolePage();

    // Assert
    const fallback = fallbackOf(page);
    expect(boundaryOf(page).type).toBe(Suspense);
    expect(isValidElement(fallback) && fallback.type).toBe(Skeleton);
    expect((fallback as ReactElement<SkeletonProps>).props.lines).toBe(6);
  });

  it('reads the console inside the boundary', () => {
    // Act
    const contents = contentsOf(ConsolePage());

    // Assert
    expect(contents.type).toBe(ConsoleContents);
  });
});

describe('ReportPage', () => {
  it('shows a four-line skeleton while the report is still being read', () => {
    // Arrange
    const props = {
      params: Promise.resolve({ id: 'a__b' }),
      searchParams: Promise.resolve({}),
    } as ReportProps;

    // Act
    const page = ReportPage(props);

    // Assert
    const fallback = fallbackOf(page);
    expect(boundaryOf(page).type).toBe(Suspense);
    expect(isValidElement(fallback) && fallback.type).toBe(Skeleton);
    expect((fallback as ReactElement<SkeletonProps>).props.lines).toBe(4);
  });

  it("hands the read the route's params, and nothing else", () => {
    // Arrange
    const props = {
      params: Promise.resolve({ id: 'a__b' }),
      searchParams: Promise.resolve({}),
    } as ReportProps;

    // Act
    const contents = contentsOf(ReportPage(props));

    // Assert
    expect(contents.type).toBe(ReportContents);
    expect(contents.props).toEqual({ params: props.params });
    expect(contents.props.params).toBe(props.params);
  });
});

describe('SetPage', () => {
  it('shows a four-line skeleton while the set is still being read', () => {
    // Arrange
    const props = {
      params: Promise.resolve({ label: 'main-2026-08-17' }),
      searchParams: Promise.resolve({}),
    } as SetProps;

    // Act
    const page = SetPage(props);

    // Assert
    const fallback = fallbackOf(page);
    expect(boundaryOf(page).type).toBe(Suspense);
    expect(isValidElement(fallback) && fallback.type).toBe(Skeleton);
    expect((fallback as ReactElement<SkeletonProps>).props.lines).toBe(4);
  });

  it("hands the read the route's params and its query", () => {
    // Arrange
    const props = {
      params: Promise.resolve({ label: 'main-2026-08-17' }),
      searchParams: Promise.resolve({ theme: 'dark' }),
    } as SetProps;

    // Act
    const contents = contentsOf(SetPage(props));

    // Assert
    expect(contents.type).toBe(SetContents);
    expect(contents.props.params).toBe(props.params);
    expect(contents.props.searchParams).toBe(props.searchParams);
  });
});
