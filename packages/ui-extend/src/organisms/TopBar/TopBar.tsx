import { clsx } from 'clsx';
import { IconButton, ThemeToggle } from '@gate/ui/atoms';
import { Breadcrumb, type BreadcrumbItem } from '../../molecules';

export interface TopBarProps {
  /** Where the reader is; the last crumb is the current page. */
  breadcrumb: BreadcrumbItem[];
  /** Opens the search palette. The caller binds ⌘K to the same handler. */
  onSearch: () => void;
  searchPlaceholder?: string;
  /** The repository on GitHub. No href, no link. */
  githubHref?: string;
  /**
   * Toggles the sidebar: its drawer below 768px, its rail from 768px up. No
   * handler, no sidebar button: a page without a sidebar has nothing for it to
   * toggle.
   */
  onMenuClick?: () => void;
  /** Whether the sidebar the button controls is expanded (the drawer open). */
  menuExpanded?: boolean;
  /** The sidebar's id, for `aria-controls`. */
  menuControls?: string;
  className?: string;
}

const svgProps = {
  'aria-hidden': true,
  viewBox: '0 0 24 24',
  width: 16,
  height: 16,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

// lucide `menu`, ISC License, Copyright (c) Lucide Contributors — https://lucide.dev
const MENU_ICON = (
  <svg {...svgProps}>
    <path d="M4 6h16 M4 12h16 M4 18h16" />
  </svg>
);

// lucide `panel-left-close`, ISC License, Copyright (c) Lucide Contributors — https://lucide.dev
const PANEL_ICON = (
  <svg {...svgProps}>
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <path d="M9 3v18 M16 15l-3-3 3-3" />
  </svg>
);

const SEARCH_ICON = (
  <svg {...svgProps}>
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-3.5-3.5" />
  </svg>
);

/**
 * Census's top bar: the button that toggles the sidebar, the breadcrumb, a ⌘K
 * search trigger, the GitHub link and the theme toggle. Presentational — what
 * search opens and whether the sidebar is expanded are the caller's.
 *
 * The sidebar button is one control with one name at every width; only its glyph
 * follows Sidebar's breakpoint. Below 768px, where the sidebar is a drawer, it
 * draws the menu; from 768px up, where it is a column or a rail, the panel, which
 * points the way the button will move the edge. `aria-expanded` carries the state,
 * so the name never repeats it.
 *
 * Below 768px the search trigger folds to its glyph, GitHub leaves and the
 * breadcrumb keeps its last two crumbs.
 */
export function TopBar({
  breadcrumb,
  onSearch,
  searchPlaceholder = 'Search workspaces, files, gaps…',
  githubHref,
  onMenuClick,
  menuExpanded = false,
  menuControls,
  className,
}: TopBarProps) {
  return (
    <header className={clsx('ds-topbar', className)}>
      {onMenuClick && (
        <IconButton
          label="Sidebar"
          size="sm"
          className="ds-topbar__menu"
          aria-expanded={menuExpanded}
          aria-controls={menuControls}
          onClick={onMenuClick}
        >
          <span className="ds-topbar__glyph ds-topbar__glyph--menu">{MENU_ICON}</span>
          <span className="ds-topbar__glyph ds-topbar__glyph--panel">{PANEL_ICON}</span>
        </IconButton>
      )}

      <Breadcrumb items={breadcrumb} className="ds-topbar__breadcrumb" />

      <div className="ds-topbar__end">
        <button
          type="button"
          className="ds-topbar__search"
          aria-label="Search"
          aria-keyshortcuts="Meta+K"
          onClick={onSearch}
        >
          {SEARCH_ICON}
          <span className="ds-topbar__placeholder" aria-hidden="true">
            {searchPlaceholder}
          </span>
          <kbd className="ds-topbar__kbd" aria-hidden="true">
            ⌘K
          </kbd>
        </button>

        {githubHref && (
          <a href={githubHref} className="ds-topbar__github">
            GitHub
          </a>
        )}

        <ThemeToggle className="ds-topbar__theme" />
      </div>
    </header>
  );
}
