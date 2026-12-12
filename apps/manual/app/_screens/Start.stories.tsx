import { StartScreen } from '@/components/StartScreen';
import { TOUR_SLUG } from '@/lib/allowlist';
import { startProps } from '@/lib/start';
import consoleDark from './fixtures/manual-console-dark.jpg';
import consoleLight from './fixtures/manual-console-light.jpg';
import { inManual } from './frame';

/** A fixture import's URL: Storybook's Next plugin answers an image import with
 *  Next's `{ src, width, height }`, a plain Vite build with the URL itself. */
const url = (image: string | { src: string }) =>
  typeof image === 'string' ? image : image.src;

const start = startProps();

/** `/start`: the console tour read as a page, each step with its still, its
 *  numbered callouts and the scenario that checks it. Every still is the same
 *  fixture, copied from `designs/assets/` where 05-screens-manual fills the
 *  tile from, never a file from `public/stills/` (QM-13): a still retaken never
 *  moves this baseline. The callouts keep the manifest's boxes, measured on the
 *  same 1280 × 820 viewport. Baselined, as a screen is, at both viewports. */
const meta = {
  title: 'Screens/Manual/Start',
  component: StartScreen,
  parameters: { screen: { routes: ['/start'] } },
};

export default meta;

export const Default = {
  ...inManual(`/${TOUR_SLUG}`),
  args: {
    ...start,
    steps: start.steps.map((step) => ({
      ...step,
      still: { ...step.still, light: url(consoleLight), dark: url(consoleDark) },
    })),
  },
};
