'use client';

import { useState, type ReactNode } from 'react';

import { Badge, Button, SegmentedControl, Table } from '@gate/ui';
import {
  ALL,
  type BoardViewRow,
  type FilterOption,
  foldInventory,
  INCOMPLETE,
  type InventoryRow,
  type WorkspaceView,
} from '@/lib/workspace.ts';
import { FIGURE, MARK, OPEN } from './columns';

type Of<K extends keyof WorkspaceView> = { data: NonNullable<WorkspaceView[K]> };

function Mark({ on, what }: { on: boolean | null; what: string }) {
  if (on === null) {
    return (
      <span className="census-mark census-mark--na">
        <span aria-hidden="true">—</span>
        <span className="ds-visually-hidden">{`no ${what} check applies`}</span>
      </span>
    );
  }
  return (
    <span className={`census-mark census-mark--${on ? 'yes' : 'no'}`}>
      <span aria-hidden="true">{on ? '✓' : '✕'}</span>
      <span className="ds-visually-hidden">{on ? `has a ${what}` : `no ${what}`}</span>
    </span>
  );
}

function Links({ name, links }: { name: string; links: InventoryRow['links'] }) {
  return (
    <span className="census-open">
      {links.map((link) => (
        <a key={link.label} href={link.href} aria-label={`${name}: ${link.label}`}>
          {link.label}
        </a>
      ))}
    </span>
  );
}

/** A section's heading row: the title and its badges, and the filter at the end. */
function Head({
  id,
  title,
  badges,
  filter,
}: {
  id: string;
  title: string;
  badges: ReactNode;
  filter: ReactNode;
}) {
  return (
    <div className="census-section__head">
      <h2 id={id} className="census-section__title">
        {title} {badges}
      </h2>
      {filter}
    </div>
  );
}

/** `✓ N/N complete`, or `N incomplete`: whether every row has all it should. */
function StateBadge({ complete, count }: { complete: number; count: number }) {
  const incomplete = count - complete;
  return (
    <Badge tone={incomplete === 0 ? 'success' : 'danger'}>
      {incomplete === 0 ? (
        <>
          <span aria-hidden="true">✓</span> {complete}/{count} complete
        </>
      ) : (
        `${incomplete} incomplete`
      )}
    </Badge>
  );
}

function Filter({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly FilterOption[] | null;
  value: string;
  onChange: (value: string) => void;
}) {
  if (options === null) return null;
  return (
    <SegmentedControl label={label} options={options} value={value} onChange={onChange} />
  );
}

const INVENTORY_COLUMNS = [
  { header: 'Visual' },
  { header: 'Tier', width: FIGURE },
  { header: 'Story', width: MARK },
  { header: 'Tile', width: MARK },
  { header: 'Baseline', width: MARK },
  { header: 'Open', width: OPEN },
] as const;

/**
 * The components or screens, filtered by tier or state in the browser; prerendered
 * on `All`, folded until the button below the table shows the rest.
 */
export function Inventory({ data }: Of<'inventory'>) {
  const [filter, setFilter] = useState(ALL);
  const [expanded, setExpanded] = useState(false);
  const { rows, more } = foldInventory(data.rows, filter, data.noun, expanded);
  const choose = (value: string) => {
    setFilter(value);
    setExpanded(false);
  };
  return (
    <section className="census-section" aria-labelledby="census-inventory-title">
      <Head
        id="census-inventory-title"
        title={data.heading}
        badges={
          <>
            <Badge>{data.count}</Badge>
            <StateBadge complete={data.complete} count={data.count} />
          </>
        }
        filter={
          <Filter
            label={`Show ${data.heading.toLowerCase()} of`}
            options={data.tiers}
            value={filter}
            onChange={choose}
          />
        }
      />
      <Table
        label={data.heading}
        className="census-inventory"
        columns={INVENTORY_COLUMNS}
        rows={rows.map((row) => ({
          key: row.key,
          cells: [
            <strong key="name">{row.name}</strong>,
            <Badge key="tier">{row.tier}</Badge>,
            <Mark key="story" on={row.story} what="story" />,
            <Mark key="tile" on={row.tiled} what="tile" />,
            <Mark key="baseline" on={row.baselined} what="baseline" />,
            <Links key="open" name={row.name} links={row.links} />,
          ],
        }))}
      />
      {more !== null && (
        <Button
          variant="secondary"
          size="sm"
          className="census-more-button"
          onClick={() => setExpanded(true)}
        >
          {`Show ${more}`}
        </Button>
      )}
    </section>
  );
}

const BOARD_COLUMNS = [
  { header: 'Board' },
  { header: 'PNG', width: MARK },
  { header: 'JSON', width: MARK },
  { header: 'Tiles', width: MARK },
  { header: 'Console', width: MARK },
  { header: 'Screens', width: MARK },
  { header: 'Open', width: OPEN },
] as const;

function boardCells(row: BoardViewRow) {
  return [
    <strong key="stem" className="census-board">
      {row.stem}
    </strong>,
    <Mark key="png" on={row.png} what="PNG" />,
    <Mark key="json" on={row.json} what="scale .json" />,
    <Mark key="tiles" on={row.tiles} what="tile map" />,
    <Mark key="console" on={row.console} what="place in the console" />,
    <Mark key="screens" on={row.screens} what="screen story behind every tile" />,
    <Links key="open" name={row.stem} links={row.links} />,
  ];
}

/** The boards the workspace owns, and whether each is wired all the way through. */
export function Boards({ data }: Of<'boards'>) {
  const [state, setState] = useState(ALL);
  const rows =
    state === INCOMPLETE ? data.rows.filter((row) => !row.complete) : data.rows;
  const tiered = data.rows.every((row) => row.screens === null);
  return (
    <section className="census-section" aria-labelledby="census-boards-title">
      <Head
        id="census-boards-title"
        title="Boards"
        badges={
          <>
            <Badge>{data.count}</Badge>
            <StateBadge complete={data.complete} count={data.count} />
          </>
        }
        filter={
          <Filter
            label="Show boards"
            options={data.states}
            value={state}
            onChange={setState}
          />
        }
      />
      <Table
        label="Boards"
        className="census-inventory census-boards"
        columns={BOARD_COLUMNS}
        rows={rows.map((row) => ({ key: row.stem, cells: boardCells(row) }))}
      />
      {tiered && (
        <p className="census-more">
          Screens applies to a screens board only: a tier board&apos;s tiles are counted
          in Components.
        </p>
      )}
    </section>
  );
}
