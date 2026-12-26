'use client';

import { Fragment, useState, type ReactNode } from 'react';

import {
  Badge,
  Button,
  IconButton,
  OutGlyph,
  SegmentedControl,
  Table,
  Text,
} from '@gate/ui';
import {
  ALL,
  type FilterOption,
  foldInventory,
  INCOMPLETE,
  type InventoryRow,
} from '@/lib/inventory.ts';
import type { BoardViewRow, WorkspaceView } from '@/lib/workspace.ts';
import { type SectionKey, WORKSPACE_SECTION } from '@/lib/workspace-sections.ts';
import { FIGURE, MARK, narrowable, OPEN, PILL } from './columns';
import { SectionHeading } from './SectionHeading';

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
  section,
  title,
  badges,
  filter,
}: {
  section: SectionKey;
  title: string;
  badges: ReactNode;
  filter: ReactNode;
}) {
  return (
    <div className="census-section__head">
      <SectionHeading section={section}>
        {title} {badges}
      </SectionHeading>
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
  { header: 'Tier', width: narrowable('tier', FIGURE) },
  { header: 'Story', width: narrowable('story', MARK) },
  { header: 'Tile', width: narrowable('tile', MARK) },
  { header: 'Baseline', width: narrowable('baseline', MARK) },
  { header: 'Open', width: narrowable('open', OPEN) },
] as const;

/**
 * The components or screens, filtered by tier or state in the browser; prerendered
 * on `All`, folded until the button below the table shows the rest.
 */
export function Inventory({ data }: Of<'inventory'>) {
  const [filter, setFilter] = useState(ALL);
  const [expanded, setExpanded] = useState(false);
  const { rows, more } = foldInventory(data.rows, filter, data.noun, expanded);
  const inventory: SectionKey = data.heading === 'Screens' ? 'screens' : 'components';
  const choose = (value: string) => {
    setFilter(value);
    setExpanded(false);
  };
  return (
    <section className="census-section" aria-labelledby={WORKSPACE_SECTION[inventory].id}>
      <Head
        section={inventory}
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
  { header: 'PNG', width: narrowable('png', MARK) },
  { header: 'JSON', width: narrowable('json', MARK) },
  { header: 'Tiles', width: narrowable('tiles', MARK) },
  { header: 'Console', width: narrowable('console', MARK) },
  { header: 'Screens', width: narrowable('screens', MARK) },
  { header: 'Open', width: narrowable('open', OPEN) },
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
    <section className="census-section" aria-labelledby={WORKSPACE_SECTION.boards.id}>
      <Head
        section="boards"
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

/** 80px: a distance, `100 %` at its widest. */
const DISTANCE = 'calc(var(--space-16) + var(--space-4))';
/** 200px: a size change, `1248×62 → 1248×61`. */
const SIZE = 'calc(var(--space-16) * 3 + var(--space-2))';
/** 96px: the shot link and its new-tab glyph, a 32px square. */
const SHOT = 'calc(var(--space-16) + var(--space-8))';

const TILE_COLUMNS = [
  { header: 'Variant' },
  { header: 'Board', width: narrowable('board', PILL) },
  { header: 'Distance', width: narrowable('distance', DISTANCE), numeric: true },
  { header: 'Size', width: narrowable('size', SIZE) },
  { header: 'Open', width: narrowable('shot', SHOT) },
] as const;

/**
 * A variant key, breakable where it is joined: after each `__` and before the `--`
 * that opens the story's variant, which is kept whole, so no line of it starts with
 * a hyphen. Where another part is still wider than the line, `overflow-wrap` breaks
 * it anywhere.
 */
function VariantKey({ value }: { value: string }) {
  const parts = value.split(/(?<=__)|(?=--)/);
  return (
    <span className="census-tile-key">
      {parts.map((part, i) => (
        <Fragment key={i}>
          {i > 0 && <wbr />}
          {part.startsWith('--') ? (
            <span className="census-tile-key__variant">{part}</span>
          ) : (
            part
          )}
        </Fragment>
      ))}
    </span>
  );
}

/**
 * How far each screenshot sits from its tile: every band counted, the farthest few
 * listed with the shot view that sets the two side by side, here or in a new tab.
 */
export function TileDistances({ data }: Of<'tileDistances'>) {
  return (
    <section
      className="census-section census-section--spaced"
      aria-labelledby={WORKSPACE_SECTION.tiles.id}
    >
      <Head
        section="tiles"
        title="Tiles"
        badges={
          <>
            <Badge>{data.count}</Badge>
            <Badge tone={data.far === 0 ? 'success' : 'danger'}>
              {data.far === 0 ? (
                <>
                  <span aria-hidden="true">✓</span> none {data.line}
                </>
              ) : (
                `${data.far} ${data.line}`
              )}
            </Badge>
          </>
        }
        filter={null}
      />
      <Text variant="body-sm" className="census-more">
        How far each screenshot sits from its tile: 0 % when the two put ink in the same
        places, 100 % when they share none. Past {data.limit} the screenshot no longer
        draws its tile, and the row is a gap.
      </Text>
      <ul
        role="list"
        className="census-tile-bands"
        aria-label="Screenshots by distance from their tile"
      >
        {data.bands.map((band) => (
          <li key={band.label}>
            <Badge tone={band.far ? 'danger' : 'neutral'}>
              {band.label} <strong>{band.count}</strong>
            </Badge>
          </li>
        ))}
      </ul>
      <Table
        label="Tile distances"
        className="census-tile-distances"
        columns={TILE_COLUMNS}
        rows={data.rows.map((row) => ({
          key: row.key,
          cells: [
            <VariantKey key="key" value={row.key} />,
            <span key="board" className="census-board">
              {row.board}
            </span>,
            <strong key="distance" className={row.far ? 'census-mark--no' : undefined}>
              {row.distance}
            </strong>,
            row.size === null ? (
              <span key="size" className="census-tile-none">
                <span aria-hidden="true">—</span>
                <span className="ds-visually-hidden">same size</span>
              </span>
            ) : (
              <span key="size" className="census-board">
                {row.size}
              </span>
            ),
            <span key="open" className="census-open">
              <a href={row.href} aria-label={`${row.key}: shot`}>
                shot
              </a>
              <IconButton
                as="a"
                href={row.href}
                target="_blank"
                rel="noopener noreferrer"
                variant="ghost"
                size="sm"
                label={`${row.key}: shot, new tab`}
              >
                <OutGlyph />
              </IconButton>
            </span>,
          ],
        }))}
      />
      <Text variant="body-sm" className="census-more">
        {data.foot}
      </Text>
    </section>
  );
}
