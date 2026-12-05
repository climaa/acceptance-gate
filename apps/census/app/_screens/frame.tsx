import type { ComponentType } from 'react';

import { FilteredFrame } from '@/components/Filtered';
import type { HomeView } from '@/lib/home.ts';
// census's own sheet, which the root layout imports. The design system's arrives
// with Storybook's preview and again through this one; Vite loads a module once.
import '../globals.css';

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
        <FilteredFrame view={view}>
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
