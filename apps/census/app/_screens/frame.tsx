import type { ComponentType } from 'react';

import { FilteredFrame } from '@/components/Filtered';
import { type HomeView, shellViewOf } from '@/lib/home.ts';
import { releaseOf } from '@/lib/version.ts';
// census's own sheet, which the root layout imports. The design system's arrives
// with Storybook's preview and again through this one; Vite loads a module once.
import '../globals.css';

/** Pinned, so a release never moves a screen's baseline. */
const STORY_VERSION = '1.0.0';

/**
 * A screen's story, drawn as a reader sees the page: inside the frame the root
 * layout draws (`FilteredFrame`: `CensusShell` and the band under its top bar),
 * at `pathname`, edge to edge. The frame reads the filter off `pathname` as the
 * app's does, so a story never names one the address does not.
 */
export function inCensus(view: HomeView, pathname: string) {
  return {
    decorators: [
      (Story: ComponentType) => (
        <FilteredFrame
          view={shellViewOf(view)}
          release={releaseOf(view.githubHref, STORY_VERSION)}
        >
          <Story />
        </FilteredFrame>
      ),
    ],
    parameters: {
      layout: 'fullscreen',
      nextjs: { appDirectory: true, navigation: { pathname } },
    },
  };
}
