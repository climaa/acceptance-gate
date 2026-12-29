import { Badge, EmptyState, Link, Table, Text, type BadgeTone } from '@gate/ui';
import { StatTile } from '@gate/ui-extend';
import type { IcicleTone } from '@gate/ui-extend';
import type { FileFigure, WorkspaceView } from '@/lib/workspace.ts';
import { WORKSPACE_SECTION } from '@/lib/workspace-sections.ts';
import { MARK, narrowable, PILL } from './columns';
import { CopyBadge } from './CopyBadge';
import { CopyButton } from './CopyButton';
import { CopyPrompt } from './CopyPrompt';
import { TallIcicle } from './TallIcicle';
import { FileViews } from './FileViews';
import { GapsHead } from './GapsHead';
import { FrameworkStatesCards, PenalisedScore, StatesCard } from './HomeSections';
import { LayoutShift } from './LayoutShift';
import { Legend } from './Legend';
import { PageMetadata } from './PageMetadata';
import { RefactorTargets } from './RefactorTargets';
import { SectionCard } from './SectionCard';
import { SectionHeading } from './SectionHeading';
import { Boards, Inventory, TileDistances } from './VisualTables';

type Of<K extends keyof WorkspaceView> = { data: WorkspaceView[K] };

const TONE: Partial<Record<IcicleTone, BadgeTone>> = {
  success: 'success',
  warning: 'warning',
  danger: 'danger',
};

function Intro({ view }: { view: WorkspaceView }) {
  return (
    <div className="census-intro">
      <Text
        variant="heading-1"
        id={WORKSPACE_SECTION.overview.id}
        tabIndex={-1}
        className="census-title census-workspace__title"
      >
        {view.name} <Badge>{view.category}</Badge>
        {view.core && (
          <>
            {' '}
            <Badge tone="accent">core</Badge>
          </>
        )}
        {view.servesChildren && (
          <>
            {' '}
            <Badge tone="accent">serves children</Badge>
          </>
        )}
      </Text>
      <p className="census-workspace__path">{view.path}</p>
      <Text as="p" variant="label" className="census-tools">
        {view.tools}
      </Text>
    </div>
  );
}

function Tiles({ data }: Of<'tiles'>) {
  return (
    <ul className="census-tiles" aria-label="Dimensions">
      {data.map((tile) => (
        <li key={tile.label}>
          <StatTile
            label={tile.label}
            value={tile.value}
            detail={tile.detail}
            state={tile.state}
            {...(tile.meter === undefined ? {} : { meter: tile.meter })}
          />
        </li>
      ))}
    </ul>
  );
}

function CodeCard({ data }: Of<'code'>) {
  if (data.state !== 'measured') {
    return (
      <SectionCard title="Code">
        <EmptyState
          className="census-empty"
          message={
            <>
              <strong className="census-empty__title">{data.title}</strong>
              <span>{data.reason}</span>
            </>
          }
        />
      </SectionCard>
    );
  }
  return (
    <SectionCard
      title={`Code · ${data.files} files`}
      description="One block per file, as wide as its lines, coloured by coverage."
    >
      <Legend items={data.legend} />
      <TallIcicle root={data.root} label="Coverage by file" />
    </SectionCard>
  );
}

function HealthCard({
  data,
  files,
  acceptedOpen,
}: Of<'health'> & { files: number; acceptedOpen: boolean }) {
  if (data === null) return null;
  return (
    <SectionCard
      title={data.title}
      titleId={WORKSPACE_SECTION.health.id}
      description={data.caption}
    >
      <PenalisedScore data={data} />
      {(data.targets.length > 0 || data.accepted.length > 0) && (
        <RefactorTargets
          targets={data.targets}
          count={data.targets.length}
          accepted={data.accepted}
          acceptedOpen={acceptedOpen}
        />
      )}
      {data.views.length > 0 && (
        <FileViews views={data.views} files={files} note={data.note} />
      )}
    </SectionCard>
  );
}

/** Lines, Covered and CRAP take a mark's width, so the longest path keeps its line. */
const FILE_COLUMNS = [
  { header: 'File' },
  { header: 'Lines', numeric: true, width: narrowable('lines', MARK) },
  { header: 'Covered', numeric: true, width: narrowable('covered', MARK) },
  { header: 'Coverage', width: narrowable('coverage', PILL) },
  { header: 'Maintainability', width: narrowable('maintainability', PILL) },
  { header: 'CRAP', width: narrowable('crap', MARK) },
] as const;

/** The dashed dash a lens shows where the file has no figure on it. */
function NotMeasured() {
  return (
    <Badge tone="dashed">
      <span aria-hidden="true">—</span>
      <span className="ds-visually-hidden">not measured</span>
    </Badge>
  );
}

/** A lens's pill that copies its command, or the dashed dash where the file has no figure. */
function CopyFigure({
  data,
  file,
}: {
  data: (FileFigure & { command: string }) | null;
  file: string;
}) {
  if (data === null) return <NotMeasured />;
  return (
    <CopyBadge
      tone={TONE[data.tone] ?? 'dashed'}
      command={data.command}
      file={file}
      value={data.value}
    />
  );
}

function FilesTable({ data }: Of<'files'>) {
  if (data === null) return null;
  return (
    <section className="census-section" aria-labelledby={WORKSPACE_SECTION.files.id}>
      <SectionHeading section="files">
        Files, largest first <Badge>{data.total}</Badge>
      </SectionHeading>
      <Table
        label="Files, largest first"
        className="census-files"
        columns={FILE_COLUMNS}
        rows={data.rows.map((row) => ({
          key: row.path,
          cells: [
            <a key="path" className="census-file" href={row.href}>
              {row.path}
            </a>,
            row.lines,
            row.covered,
            <CopyBadge
              key="pct"
              tone={TONE[row.tone] ?? 'dashed'}
              command={row.command}
              file={row.path}
              value={row.pct}
            />,
            <CopyFigure
              key="maintainability"
              data={row.maintainability}
              file={row.path}
            />,
            <CopyFigure key="crap" data={row.crap} file={row.path} />,
          ],
        }))}
      />
      {data.more !== null && <p className="census-more">{data.more}</p>}
    </section>
  );
}

function GapTitle({
  gap,
}: {
  gap: WorkspaceView['gaps']['groups'][number]['rows'][number];
}) {
  const title = (
    <CopyButton
      className="census-gap__title"
      text={gap.title}
      label={`Copy "${gap.title}" as an issue title`}
    >
      {gap.title}
    </CopyButton>
  );
  if (gap.seeIn === undefined) return title;
  return (
    <div className="census-gap__linked">
      {title}
      <Link href={gap.seeIn.href} className="census-jump">
        {gap.seeIn.label}
      </Link>
    </div>
  );
}

function Gaps({ data, acceptedOpen }: Of<'gaps'> & { acceptedOpen: boolean }) {
  return (
    <section className="census-gaps" aria-labelledby={WORKSPACE_SECTION.gaps.id}>
      <GapsHead exceptions={data.exceptions} initiallyOpen={acceptedOpen}>
        <SectionHeading section="gaps" className="census-gaps__title">
          Gaps <Badge tone={data.count === 0 ? 'success' : 'danger'}>{data.count}</Badge>
        </SectionHeading>
      </GapsHead>
      {data.count === 0 && (
        <p className="census-more">
          No gaps. Every layer that applies to this workspace is measured and complete.
        </p>
      )}
      {data.groups.map((group) => (
        <div key={group.dimension} className="census-gaps__group">
          <h3 className="census-gaps__dimension">
            {group.label} <span>{group.rows.length}</span>
          </h3>
          <ul className="census-gaps__rows">
            {group.rows.map((gap) => (
              <li key={gap.id} id={gap.anchor} className="census-gap census-gap--own">
                <GapTitle gap={gap} />
                <Badge className="census-gap__kind">{gap.kind}</Badge>
                <CopyPrompt
                  prompt={gap.prompt}
                  label={`Copy /sc:implement prompt for "${gap.title}"`}
                  statusClassName="ds-visually-hidden"
                />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/**
 * `/[workspace]`: one workspace, detailed, in the board's order. `refreshable` in
 * a local console (`CENSUS_REFRESH_REPO` set): its Screen states card re-reads.
 */
export function WorkspaceScreen({
  view,
  refreshable = false,
  acceptedOpen = false,
}: {
  view: WorkspaceView;
  refreshable?: boolean;
  /** Whether the allowed exceptions, Health's and Gaps', start open; only a story says so. */
  acceptedOpen?: boolean;
}) {
  const files = view.code.state === 'measured' ? view.code.files : 0;
  return (
    <main className="census-main census-workspace">
      <Intro view={view} />
      <Tiles data={view.tiles} />
      <CodeCard data={view.code} />
      <HealthCard data={view.health} files={files} acceptedOpen={acceptedOpen} />
      <FilesTable data={view.files} />
      <Gaps data={view.gaps} acceptedOpen={acceptedOpen} />
      {view.states.next !== null && (
        <StatesCard
          data={view.states.next}
          refreshable={refreshable}
          workspace={view.name}
          titleId={WORKSPACE_SECTION.states.id}
        />
      )}
      <FrameworkStatesCards
        cards={view.states.frameworks}
        {...(view.states.next === null ? { titleId: WORKSPACE_SECTION.states.id } : {})}
      />
      {view.pageMetadata !== null && <PageMetadata view={view.pageMetadata} />}
      {view.layoutShift !== null && <LayoutShift view={view.layoutShift} />}
      {view.inventory !== null && <Inventory data={view.inventory} />}
      {view.boards !== null && <Boards data={view.boards} />}
      {view.tileDistances !== null && <TileDistances data={view.tileDistances} />}
    </main>
  );
}
