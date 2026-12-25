import { IndexScreen } from '@/components/IndexScreen';
import { coverProps } from '@/lib/cover';
import consoleDark from './fixtures/manual-console-dark.jpg';
import consoleLight from './fixtures/manual-console-light.jpg';
import { inManual } from './frame';

/** A fixture import's URL: Storybook's Next plugin answers an image import with
 *  Next's `{ src, width, height }`, a plain Vite build with the URL itself. */
const url = (image: string | { src: string }) =>
  typeof image === 'string' ? image : image.src;

const cover = coverProps();

/** `/`: the cover, the manual's title and one line, its one tour card, then the
 *  reference pages with their pinned scenario counts. The poster is a fixture
 *  copied from `designs/assets/`, where 05-screens-manual fills the tile from, so
 *  a fresh capture of the console never moves this baseline. Baselined, as a
 *  screen is, at both viewports. */
const meta = {
  title: 'Screens/Manual/Index',
  component: IndexScreen,
  parameters: { screen: { routes: ['/'] } },
};

export default meta;

export const Default = {
  ...inManual('/'),
  args: {
    ...cover,
    tour: {
      ...cover.tour,
      poster: { ...cover.tour.poster, light: url(consoleLight), dark: url(consoleDark) },
    },
  },
};
