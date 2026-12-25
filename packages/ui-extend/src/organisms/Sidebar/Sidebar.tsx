'use client';

import { clsx } from 'clsx';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';

import { IconButton, Link } from '@gate/ui/atoms';
import { ChevronGlyph } from '@gate/ui/atoms';
import { groupWorkspaces } from './groups';

/** Census's dimensions, plus the overview of all four. Picks the row's icon. */
export type SidebarDimensionId = 'overview' | 'code' | 'visual' | 'acceptance' | 'health';

export interface SidebarDimension {
  id: SidebarDimensionId;
  label: string;
  href: string;
  /** Open gaps. Shown beside the label, and as a dot on the rail when above 0. */
  count?: number;
  current?: boolean;
}

export type SidebarCategory = 'packages' | 'apps' | 'scripts';

/**
 * The workspace's Code dimension, never its gaps. `measured`: it has coverage, at
 * any level; `unmeasured`: it has code and no coverage; `not-applicable`: no code.
 */
export type SidebarWorkspaceStatus = 'measured' | 'unmeasured' | 'not-applicable';

export interface SidebarWorkspace {
  name: string;
  href: string;
  category: SidebarCategory;
  /** A core package: listed in a group of its own, first. */
  core?: boolean;
  status: SidebarWorkspaceStatus;
  current?: boolean;
  /**
   * The current page's sections, listed under the current row, which a chevron
   * folds. Read only on the row with `current`.
   */
  sections?: readonly SidebarSection[];
}

/** One section of the page a workspace row opens: a jump within that page. */
export interface SidebarSection {
  /** A short lower-case name, drawn after a `#` as an anchor is. */
  label: string;
  /** The section's fragment, `#…`. */
  href: string;
}

export interface SidebarProps {
  /** The small line over the title: the measured repository. */
  repository: string;
  /** The brand's title. */
  title: string;
  /** Where the brand points. Defaults to the root. */
  homeHref?: string;
  dimensions: readonly SidebarDimension[];
  workspaces: readonly SidebarWorkspace[];
  /**
   * The names listed under `core` that lead nowhere here, each with a padlock, and
   * `in parent` beside the heading: what the parent repository measures.
   */
  locked?: readonly string[];
  /** Heading over the dimensions. */
  dimensionsLabel?: string;
  /**
   * Controlled. At 768px and up, `true` is the 56px rail; below, the sidebar is a
   * drawer and `true` is closed.
   */
  collapsed: boolean;
  /** The drawer's close button, its scrim and Escape call it; the toggle is the
   *  top bar's, outside this landmark. */
  onCollapsedChange: (collapsed: boolean) => void;
  /** The landmark's id, for a menu button elsewhere to name in `aria-controls`. */
  id?: string;
  /**
   * The app's own release, shown at the column's foot as `v<version>`. Absent on
   * the rail: folded, it would be a tab stop nobody can see.
   */
  version?: string;
  /** Where the version leads, if anywhere: the release notes that name it. */
  versionHref?: string;
  /** What the link opens, read after the version in its name. */
  versionNotes?: string;
  className?: string;
}

const svgProps = {
  'aria-hidden': true,
  viewBox: '0 0 24 24',
  width: 16,
  height: 16,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

const DIMENSION_ICON: Record<SidebarDimensionId, ReactNode> = {
  overview: (
    <svg {...svgProps}>
      <path d="M4 4h6v6H4z M14 4h6v4h-6z M14 12h6v8h-6z M4 14h6v6H4z" />
    </svg>
  ),
  // lucide `code`, ISC License, Copyright (c) Lucide Contributors — https://lucide.dev
  code: (
    <svg {...svgProps}>
      <path d="m16 18 6-6-6-6 M8 6l-6 6 6 6" />
    </svg>
  ),
  // lucide `image`, ISC License, Copyright (c) Lucide Contributors — https://lucide.dev
  visual: (
    <svg {...svgProps}>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <circle cx="9" cy="9" r="2" />
      <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
    </svg>
  ),
  acceptance: (
    <svg {...svgProps}>
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 12.5l2.5 2.5 4.5-5" />
    </svg>
  ),
  health: (
    <svg {...svgProps}>
      <path d="M12 20s-8-4.6-8-10.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 15.4 12 20 12 20z M3.5 12h5l1.5-2 2 4 1.5-2h7" />
    </svg>
  ),
};

// lucide `scan`, ISC License, Copyright (c) Lucide Contributors — https://lucide.dev
const BRAND_ICON = (
  <svg {...svgProps} width={20} height={20}>
    <path d="M3 7V5a2 2 0 0 1 2-2h2 M17 3h2a2 2 0 0 1 2 2v2 M21 17v2a2 2 0 0 1-2 2h-2 M7 21H5a2 2 0 0 1-2-2v-2" />
  </svg>
);

// lucide `arrow-up-right`, ISC License, Copyright (c) Lucide Contributors — https://lucide.dev
const OUT_ICON = (
  <svg {...svgProps} width={12} height={12}>
    <path d="M7 7h10v10 M7 17 17 7" />
  </svg>
);

// lucide `lock`, ISC License, Copyright (c) Lucide Contributors — https://lucide.dev
const LOCK_ICON = (
  <svg {...svgProps} width={12} height={12}>
    <rect x="3" y="11" width="18" height="11" rx="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </svg>
);

const CLOSE_ICON = (
  <svg {...svgProps}>
    <path d="M6 6l12 12 M18 6L6 18" />
  </svg>
);

const STATUS_TEXT: Record<SidebarWorkspaceStatus, string> = {
  measured: 'code measured',
  unmeasured: 'code not measured',
  'not-applicable': 'no code',
};

const hasGaps = (count: number | undefined) => count !== undefined && count > 0;

/**
 * Census's shell navigation: the brand, the dimensions with their open gaps, and
 * the workspaces under their categories. Presentational — the lists, the current
 * entries and whether it is collapsed are all the caller's.
 *
 * One state, two shapes. At desktop width `collapsed` folds it to a 56px rail of
 * icons; below 768px the same markup is a drawer, and `collapsed` closes it. The
 * media query in Sidebar.css is the only switch, so the component needs no idea
 * of the viewport.
 *
 * Its toggle is the top bar's, outside this landmark, at every width. Expanded
 * from outside, it is a drawer only if its close button can take focus, and
 * Sidebar.css shows that button only below 768px: there focus moves to it, Escape
 * closes the drawer, and closing hands focus back to the trigger. At desktop
 * width the close button is hidden, so focus stays on the trigger and Escape is
 * left to the page.
 */
export function Sidebar({
  repository,
  title,
  homeHref = '/',
  dimensions,
  workspaces,
  locked = [],
  dimensionsLabel = 'Layers',
  collapsed,
  onCollapsedChange,
  id,
  version,
  versionHref,
  versionNotes = 'release notes',
  className,
}: SidebarProps) {
  const fallbackId = useId();
  const sidebarId = id ?? fallbackId;
  const root = useRef<HTMLElement>(null);
  const opener = useDrawerFocus(root, collapsed);

  // A section link jumps within the page: in the drawer it closes it, and the
  // jump, not the menu button, keeps focus.
  const closeDrawer = () => {
    if (!opener.current) return;
    opener.current = null;
    onCollapsedChange(true);
  };

  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (event.key === 'Escape' && !collapsed && opener.current) onCollapsedChange(true);
  };

  return (
    <>
      <nav
        ref={root}
        id={sidebarId}
        aria-label="Sidebar"
        className={clsx('ds-sidebar', collapsed && 'ds-sidebar--collapsed', className)}
        onKeyDown={onKeyDown}
      >
        <div className="ds-sidebar__head">
          <a href={homeHref} className="ds-sidebar__brand">
            <span className="ds-sidebar__brand-icon">{BRAND_ICON}</span>
            <span className="ds-sidebar__brand-text ds-sidebar__fold">
              <span className="ds-sidebar__repository">{repository}</span>{' '}
              <span className="ds-sidebar__title">{title}</span>
            </span>
          </a>
          <IconButton
            label="Close navigation"
            size="sm"
            className="ds-sidebar__close"
            onClick={() => onCollapsedChange(true)}
          >
            {CLOSE_ICON}
          </IconButton>
        </div>

        <div className="ds-sidebar__body">
          <section className="ds-sidebar__section">
            <h2 className="ds-sidebar__heading ds-sidebar__fold">{dimensionsLabel}</h2>
            <ul className="ds-sidebar__list">
              {dimensions.map((dimension) => (
                <DimensionRow key={dimension.id} dimension={dimension} />
              ))}
            </ul>
          </section>

          {!collapsed && workspaces.length + locked.length > 0 && (
            <Workspaces workspaces={workspaces} locked={locked} onSection={closeDrawer} />
          )}
        </div>

        {!collapsed && version !== undefined && (
          <SidebarVersion version={version} href={versionHref} notes={versionNotes} />
        )}
      </nav>

      {!collapsed && (
        <div
          aria-hidden="true"
          className="ds-sidebar__scrim"
          onClick={() => onCollapsedChange(true)}
        />
      )}
    </>
  );
}

/**
 * Records what had focus when the sidebar expanded, if it sat outside it and the
 * close button could take focus, and gives focus back to it on collapse. Returns
 * that opener: its presence is what makes the expanded sidebar a drawer rather
 * than an inline column. A hidden close button (desktop width) cannot take focus,
 * so CSS stays the only switch between the two.
 */
function useDrawerFocus(root: RefObject<HTMLElement | null>, collapsed: boolean) {
  const opener = useRef<HTMLElement | null>(null);
  const previous = useRef(collapsed);

  useEffect(() => {
    const nav = root.current;
    if (!nav || previous.current === collapsed) return;
    previous.current = collapsed;

    const active = nav.ownerDocument.activeElement;
    if (!collapsed) {
      if (!(active instanceof HTMLElement) || nav.contains(active)) return;
      const close = nav.querySelector<HTMLElement>('.ds-sidebar__close');
      close?.focus();
      opener.current = nav.ownerDocument.activeElement === close ? active : null;
      return;
    }

    const trigger = opener.current;
    opener.current = null;
    // A closed drawer is display: none, so a browser has already dropped focus
    // to <body>; jsdom computes no styles and leaves it on the hidden control.
    if (trigger && (active === nav.ownerDocument.body || nav.contains(active))) {
      trigger.focus();
    }
  }, [root, collapsed]);

  return opener;
}

/**
 * The column's foot: the release, as selectable text a bug report can quote, and
 * the way to its notes. The arrow says the link leaves the console; the label
 * says what it leads to, after the visible text the name starts with. A label,
 * not hidden text, so a reader who copies the version copies the version alone.
 */
function SidebarVersion({
  version,
  href,
  notes,
}: {
  version: string;
  href?: string;
  notes: string;
}) {
  const label = `v${version}`;

  return (
    <div className="ds-sidebar__foot">
      {href === undefined ? (
        <span className="ds-sidebar__version">{label}</span>
      ) : (
        <Link
          href={href}
          tone="muted"
          className="ds-sidebar__version"
          aria-label={`${label}, ${notes}`}
        >
          {label}
          {OUT_ICON}
        </Link>
      )}
    </div>
  );
}

function DimensionRow({ dimension }: { dimension: SidebarDimension }) {
  const { id, label, href, count, current } = dimension;

  return (
    <li>
      <a
        href={href}
        className="ds-sidebar__row"
        aria-current={current ? 'page' : undefined}
        data-dimension={id}
      >
        <span className="ds-sidebar__icon">
          {DIMENSION_ICON[id]}
          {hasGaps(count) && <span className="ds-sidebar__badge" aria-hidden="true" />}
        </span>
        <span className="ds-sidebar__label ds-sidebar__fold">{label}</span>
        {count !== undefined && (
          <span
            className={clsx(
              'ds-sidebar__count',
              'ds-sidebar__fold',
              hasGaps(count) && 'ds-sidebar__count--gaps',
            )}
          >
            <span className="ds-visually-hidden">, gaps: </span>
            {count}
          </span>
        )}
      </a>
    </li>
  );
}

function Workspaces({
  workspaces,
  locked,
  onSection,
}: {
  workspaces: readonly SidebarWorkspace[];
  locked: readonly string[];
  onSection: () => void;
}) {
  const reasonId = useId();
  return (
    <section className="ds-sidebar__section">
      <h2 className="ds-sidebar__heading">Workspaces</h2>
      {groupWorkspaces(workspaces, locked).map((group) => (
        <div
          key={group.label}
          className={clsx(
            'ds-sidebar__group',
            group.label === 'core' && 'ds-sidebar__group--core',
          )}
        >
          <div className="ds-sidebar__category-row">
            <h3 className="ds-sidebar__category">{group.label}</h3>
            {group.locked.length > 0 && (
              <span id={reasonId} className="ds-sidebar__reason">
                <span className="ds-visually-hidden">Measured</span> in parent{' '}
                <span className="ds-visually-hidden">repository</span>
              </span>
            )}
          </div>
          {group.workspaces.length > 0 && (
            <ul className="ds-sidebar__list">
              {group.workspaces.map((workspace) => (
                <WorkspaceRow
                  key={workspace.href}
                  workspace={workspace}
                  onSection={onSection}
                />
              ))}
            </ul>
          )}
          {group.locked.length > 0 && (
            <ul className="ds-sidebar__list" aria-labelledby={reasonId}>
              {group.locked.map((name) => (
                <LockedRow key={name} name={name} />
              ))}
            </ul>
          )}
        </div>
      ))}
    </section>
  );
}

function WorkspaceLink({ workspace }: { workspace: SidebarWorkspace }) {
  return (
    <a
      href={workspace.href}
      className="ds-sidebar__row ds-sidebar__workspace"
      aria-current={workspace.current ? 'page' : undefined}
    >
      <span
        className="ds-sidebar__dot"
        data-status={workspace.status}
        aria-hidden="true"
      />
      <span className="ds-sidebar__label">{workspace.name}</span>
      <span className="ds-visually-hidden">, {STATUS_TEXT[workspace.status]}</span>
    </a>
  );
}

/** A link with nowhere to go, so it takes no focus; its list's name says who measures it. */
function LockedRow({ name }: { name: string }) {
  return (
    <li>
      <a
        role="link"
        aria-disabled="true"
        className="ds-sidebar__row ds-sidebar__workspace ds-sidebar__locked"
      >
        {LOCK_ICON}
        <span className="ds-sidebar__label">{name}</span>
      </a>
    </li>
  );
}

/**
 * A workspace's row. The current one, given sections, adds a chevron that folds
 * the list of them beneath it; it starts open, since the reader is on that page.
 */
function WorkspaceRow({
  workspace,
  onSection,
}: {
  workspace: SidebarWorkspace;
  onSection: () => void;
}) {
  const sections = workspace.current ? (workspace.sections ?? []) : [];
  if (sections.length === 0) {
    return (
      <li>
        <WorkspaceLink workspace={workspace} />
      </li>
    );
  }
  return <SectionedRow workspace={workspace} sections={sections} onSection={onSection} />;
}

function SectionedRow({
  workspace,
  sections,
  onSection,
}: {
  workspace: SidebarWorkspace;
  sections: readonly SidebarSection[];
  onSection: () => void;
}) {
  const [open, setOpen] = useState(true);
  const listId = useId();
  return (
    <li>
      <div className="ds-sidebar__current">
        <WorkspaceLink workspace={workspace} />
        <IconButton
          variant="ghost"
          size="sm"
          label={`Sections of ${workspace.name}`}
          className="ds-sidebar__toggle"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((was) => !was)}
        >
          <ChevronGlyph up={open} />
        </IconButton>
      </div>
      <ul id={listId} className="ds-sidebar__sections" hidden={!open}>
        {sections.map((section) => (
          <li key={section.href}>
            <a
              href={section.href}
              className="ds-sidebar__section-link"
              onClick={onSection}
            >
              <span aria-hidden="true">#</span>
              {section.label}
            </a>
          </li>
        ))}
      </ul>
    </li>
  );
}
