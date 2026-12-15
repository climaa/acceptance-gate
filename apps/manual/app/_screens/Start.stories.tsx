import { StartScreen } from '@/components/StartScreen';
import { TOUR_SLUG } from '@/lib/allowlist';
import { startProps } from '@/lib/start';
import start1Dark from './fixtures/manual-start-1-dark.jpg';
import start1Light from './fixtures/manual-start-1-light.jpg';
import start2Dark from './fixtures/manual-start-2-dark.jpg';
import start2Light from './fixtures/manual-start-2-light.jpg';
import start3Dark from './fixtures/manual-start-3-dark.jpg';
import start3Light from './fixtures/manual-start-3-light.jpg';
import start4Dark from './fixtures/manual-start-4-dark.jpg';
import start4Light from './fixtures/manual-start-4-light.jpg';
import start5Dark from './fixtures/manual-start-5-dark.jpg';
import start5Light from './fixtures/manual-start-5-light.jpg';
import tourVideoPoster from './fixtures/manual-tour-video-poster.jpg';
import { inManual } from './frame';

/** A fixture import's URL: Storybook's Next plugin answers an image import with
 *  Next's `{ src, width, height }`, a plain Vite build with the URL itself. */
const url = (image: string | { src: string }) =>
  typeof image === 'string' ? image : image.src;

/** Each tour step's still, in step order. */
const STILLS = [
  { light: start1Light, dark: start1Dark },
  { light: start2Light, dark: start2Dark },
  { light: start3Light, dark: start3Dark },
  { light: start4Light, dark: start4Dark },
  { light: start5Light, dark: start5Dark },
];

const start = startProps();

/** `/start`: the console tour read as a page, each step with its still, its
 *  numbered callouts and the scenario that checks it. Each still is a copy of
 *  the one `pnpm manual:stills` took for that step, kept in `designs/assets/`
 *  where 05-screens-manual fills the tile from, never a file read from
 *  `public/stills/` (QM-13): a still retaken never moves this baseline until
 *  its copy is replaced on purpose, in the same PR as the tile. The callouts
 *  keep the manifest's boxes, measured on the same 1280 × 820 still, so each
 *  lands on the element it names. Baselined, as a screen is, at both
 *  viewports. */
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
    // The export's poster as its copy too, for the same reason as the stills.
    video: start.video && {
      ...start.video,
      poster: { ...start.video.poster, src: url(tourVideoPoster) },
    },
    steps: start.steps.map((step, index) => {
      const still = STILLS[index];

      if (still === undefined) {
        throw new Error(`No fixture still for tour step ${index + 1}: copy one in.`);
      }

      return {
        ...step,
        still: { ...step.still, light: url(still.light), dark: url(still.dark) },
      };
    }),
  },
};
