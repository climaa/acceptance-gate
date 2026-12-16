import type { Locator, Page } from '@playwright/test';

import { endsWithWord } from './comparison-modal';

/**
 * The shot view: one screenshot of a set beside a design board — a dialog over
 * the set when a screenshot is pressed there, the page itself when its address
 * is loaded cold. Both carry one accessible name, so `root` is either.
 */
export class ShotView {
  readonly modal: Locator;
  readonly expanded: Locator;
  readonly root: Locator;
  readonly boardPane: Locator;
  readonly screenshotPane: Locator;
  readonly readings: Locator;
  readonly unfold: Locator;
  readonly boardPicker: Locator;
  readonly zoomReadout: Locator;
  readonly clearCrop: Locator;
  readonly cropped: Locator;

  constructor(private readonly page: Page) {
    this.modal = page.getByRole('dialog', { name: 'Screenshot' });
    // The expanded presentation is a named section, which is a region.
    this.expanded = page.getByRole('region', { name: 'Screenshot' });
    this.root = this.modal.or(this.expanded);
    this.boardPane = this.root.getByRole('group', { name: 'design board', exact: true });
    this.screenshotPane = this.root.getByRole('group', {
      name: 'screenshot',
      exact: true,
    });
    this.readings = this.root.getByRole('table', { name: 'Spacing readings' });
    this.unfold = this.root.getByRole('button', { name: 'show', exact: true });
    this.boardPicker = this.root.getByRole('group', { name: 'board', exact: true });
    this.zoomReadout = this.root
      .getByRole('group', { name: 'design board zoom', exact: true })
      .getByText(/^\d+%$/);
    // A board opens cropped to the story's tile; this is the way back to the
    // whole of it.
    this.clearCrop = this.root.getByRole('button', {
      name: 'clear the crop',
      exact: true,
    });
    // The board pane's image while it is cropped: a crop of a board, never the
    // board itself.
    this.cropped = this.boardPane.getByRole('img', { name: /^a crop of the / });
  }

  /** A design board by its picker name, as the pane's image names it. */
  board(
    name:
      | 'atoms 1'
      | 'atoms 2'
      | 'molecules 1'
      | 'molecules 2'
      | 'molecules 3'
      | 'organisms 1'
      | 'organisms 2'
      | 'organisms 3'
      | 'templates'
      | 'screens 1'
      | 'screens 2'
      | 'screens 3'
      | 'screens 4'
      | 'pages'
      | 'console'
      | 'flows',
  ): Locator {
    return this.root.getByRole('img', { name: `the ${name} design board` });
  }

  /** The board's zoom controls — scoped, because the screenshot has a pane of
   *  its own with the same three buttons. */
  zoom(name: 'zoom in' | 'zoom out' | 'reset'): Locator {
    return this.root
      .getByRole('group', { name: 'design board zoom', exact: true })
      .getByRole('button', { name, exact: true });
  }

  /** A screenshot's link in the set viewer, named `<story> · <viewport>/<theme>`. */
  setLink(story: string, viewport: string, theme: string): Locator {
    return this.page.getByRole('link', {
      name: `${story} · ${viewport}/${theme}`,
      exact: true,
    });
  }

  /** The way back to the set, which the expanded page has in place of a close. */
  backTo(label: string): Locator {
    return this.page.getByRole('link', { name: `← set ${label}`, exact: true });
  }

  /** Text the readings panel shows outside its table: a caption, an empty state. */
  readingsText(text: string): Locator {
    return this.root.getByText(text, { exact: true });
  }

  /** One reading by its property. Its cells run element, property, value, design
   *  token; as cards, below 768px, each cell's name leads with its header, so the
   *  property is matched at the name's end, as the comparison's readings are. */
  reading(property: string): Locator {
    return this.readings
      .getByRole('row')
      .filter({ has: this.page.getByRole('cell', { name: endsWithWord(property) }) });
  }
}
