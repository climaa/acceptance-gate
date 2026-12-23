'use client';

import { Table, type TableProps, type TableRow } from '@gate/ui';
import {
  CoverageList,
  type CoverageListProps,
  GapPills,
  type GapPillsProps,
} from '@gate/ui-extend';
import { createContext, type ReactNode, useContext, useState } from 'react';
import type { Dimension } from '@/lib/measurement.ts';

/**
 * The home's three readings of the same four dimensions, its coverage bars, its
 * gaps chart and its metrics table, share one active dimension: pointing at
 * Visual in any of them draws Visual on its band in all three. The cards stay
 * server components; only these leaves are client ones, and each reads the
 * shared dimension here and hands it to the presentational component as a prop.
 */
interface Link {
  active: Dimension | null;
  setActive: (dimension: Dimension | null) => void;
}

const DimensionLinkContext = createContext<Link | null>(null);

/** Holds the active dimension for every linked figure under it. */
export function DimensionLinkProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<Dimension | null>(null);
  return (
    <DimensionLinkContext.Provider value={{ active, setActive }}>
      {children}
    </DimensionLinkContext.Provider>
  );
}

/**
 * The link the nearest provider holds. Outside one a figure is drawn unlinked:
 * nothing active, no handlers, no tab stops.
 */
const useLink = () => useContext(DimensionLinkContext);

type Unlinked<P, K extends keyof P> = Omit<P, K>;

export function LinkedCoverageList(
  props: Unlinked<CoverageListProps, 'active' | 'onActiveChange'>,
) {
  const link = useLink();
  return (
    <CoverageList {...props} active={link?.active} onActiveChange={link?.setActive} />
  );
}

export function LinkedGapPills(
  props: Unlinked<GapPillsProps, 'active' | 'onActiveChange'>,
) {
  const link = useLink();
  return <GapPills {...props} active={link?.active} onActiveChange={link?.setActive} />;
}

/** A table row and the dimension it reads. */
export type LinkedRow = TableRow & { of: Dimension };

/** The keys of the rows that read `dimension`. */
export const rowsOf = (rows: readonly LinkedRow[], dimension: Dimension | null) =>
  dimension === null
    ? []
    : rows.filter((row) => row.of === dimension).map((row) => row.key);

/** The dimension the row keyed `key` reads, or none. */
export const dimensionOf = (rows: readonly LinkedRow[], key: string | null) =>
  rows.find((row) => row.key === key)?.of ?? null;

export function LinkedTable({
  rows,
  ...props
}: Unlinked<TableProps, 'rows' | 'activeRows' | 'onRowActive'> & {
  rows: readonly LinkedRow[];
}) {
  const link = useLink();
  return (
    <Table
      {...props}
      rows={rows}
      activeRows={rowsOf(rows, link?.active ?? null)}
      onRowActive={link ? (key) => link.setActive(dimensionOf(rows, key)) : undefined}
    />
  );
}
