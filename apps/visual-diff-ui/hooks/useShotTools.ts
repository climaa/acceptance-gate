'use client';

import { useEffect, useState } from 'react';
import type { PanZoomRect, PanZoomView } from '@gate/ui';
import { cropParam, parseCrop, storyTile, storyTileName } from '@/lib/board-crop';
import type { DesignBoard } from '@/lib/comparison';
import type { ShotTools } from '@/components/DesignStage';
import { mayHaveTiles } from '@/lib/served-config';
import { useBoardCrop, useBoardTiles } from './useBoardCrop';

/**
 * The shot view's visual-comparison state (#540): whether the panes hold one
 * view, whether a drag on the board draws a crop, the crop itself, and whether
 * the board is beside the screenshot or laid on it.
 *
 * The crop is the one part in the address — `?crop=x,y,w,h`, in the board's own
 * pixels — because it is a thing to point someone at: a link reproduces exactly
 * the region that was compared. With no crop in the address at all, the board
 * opens on the story's own tile, as x-visual-diff-pages draws it; an empty `crop=` is the
 * reader asking for the whole board. The view starts where the address says
 * (`view=overlay`, lib/overlay-params.ts), so a shared overlay opens as one; sync
 * and cropping are ways of looking, held here, as the modal's split and grid are.
 */

/** Both panes at rest: the whole image, fitted and centred in its pane. */
const FITTED: PanZoomView = { zoom: 1, x: 0, y: 0 };

export type ShotLayout = 'side by side' | 'overlay';

export const SHOT_LAYOUTS: readonly ShotLayout[] = ['side by side', 'overlay'];

interface ShotToolsInput {
  board: DesignBoard;
  /** The screenshot's width in CSS pixels, which a crop is framed to so the two
   *  panes share one scale (hooks/useBoardCrop.ts). */
  frameWidth: number;
  /** The variant on screen, whose story names the tile a board opens on. */
  story: string;
  /** The crop the address carries, as it carries it. */
  asked: string | null;
  /** Writes the address with a new crop, or none. */
  onCropParam: (crop: string | null) => void;
  /** Whether the address asks for the overlay. */
  overlayAsked?: boolean;
}

/** Whether a key went to a field the reader is typing into. A key pressed on
 *  the document itself has no element to have typed into. */
export const typedInField = ({ target }: KeyboardEvent): boolean =>
  target instanceof Element &&
  target.closest('input, textarea, select, [contenteditable="true"]') !== null;

/** A key the view answers to, unless the reader is typing or reaching for a
 *  browser shortcut. */
function shortcut(event: KeyboardEvent): string | null {
  if (event.metaKey || event.ctrlKey || event.altKey) return null;
  if (typedInField(event)) return null;

  return event.key;
}

/**
 * Turning the sync back on starts a fresh shared view rather than the one it
 * left: that view is stale by then, and both panes would jump to it.
 */
const resync = (on: boolean, setView: (view: PanZoomView | undefined) => void) => {
  if (on) setView(undefined);
};

export function useShotTools({
  board,
  frameWidth,
  story,
  asked,
  onCropParam,
  overlayAsked = false,
}: ShotToolsInput): {
  /** What the stage is handed, exactly — the overlay is the host's to draw. */
  tools: Omit<ShotTools, 'overlay'>;
  onSync: (on: boolean) => void;
  layout: ShotLayout;
  onLayout: (layout: ShotLayout) => void;
  /** For the overlay's "crop the board" press: back beside, ready to drag. */
  askCrop: () => void;
} {
  const [sync, setSync] = useState(true);
  const [view, setView] = useState<PanZoomView | undefined>(undefined);
  const [cropping, setCropping] = useState(false);
  const [layout, setLayout] = useState<ShotLayout>(
    overlayAsked ? 'overlay' : 'side by side',
  );
  const tiles = useBoardTiles(board);
  const tile = asked === null && tiles ? storyTile(tiles, story) : null;
  const rect = tile ? tile.rect : parseCrop(asked);
  const cut = useBoardCrop(board, rect, frameWidth);
  const crop = cut ?? null;
  // A crop still on its way: the story's tile while the board's map has not
  // answered, or any crop whose cut is still being made. The pane holds the
  // crop's place meanwhile, so the whole board never flashes first. Only on a
  // board that can have a tile map: on the pages or the flows the map answers
  // none, and a held crop's row would only swap to the whole board when it did.
  const tileAsked = asked === null && tiles === undefined && mayHaveTiles(board);
  const pending =
    tileAsked || (rect !== null && cut === undefined)
      ? { tile: asked === null ? storyTileName(story) : null }
      : null;

  const onSync = (on: boolean) => {
    resync(on, setView);
    setSync(on);
  };

  // `s` sync, `o` overlay, `c` crop: the letters the view's hint line names.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const key = shortcut(event);
      if (key === 's') {
        setSync((on) => {
          resync(!on, setView);
          return !on;
        });
      } else if (key === 'o') {
        setLayout((at) => (at === 'overlay' ? 'side by side' : 'overlay'));
      } else if (key === 'c') {
        setCropping((on) => !on);
      }
    };
    document.addEventListener('keydown', onKey);

    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return {
    tools: {
      sync,
      view,
      onViewChange: setView,
      cropping,
      onCropping: setCropping,
      // A finished crop pins and leaves crop mode: one drag, one region.
      onCrop: (picked: PanZoomRect) => {
        setCropping(false);
        onCropParam(cropParam(picked));
      },
      crop,
      tile: crop && tile ? tile.name : null,
      pending,
      // The shared view was the crop's — fitted to a region a few dozen pixels
      // wide — and would hold the whole board at that zoom. Set to the fitted
      // view rather than dropped: a pane zoomed before the panes shared a view
      // kept that zoom as its own, and would go back to it.
      onClearCrop: () => {
        if (sync) setView(FITTED);
        onCropParam('');
      },
    },
    onSync,
    layout,
    onLayout: setLayout,
    askCrop: () => {
      setLayout('side by side');
      setCropping(true);
    },
  };
}
