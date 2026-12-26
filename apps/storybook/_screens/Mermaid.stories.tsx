import { Mermaid } from '../../../packages/storybook-kit/src/Mermaid';

/** A diagram a docs page could carry, in one column: Mermaid gives every node a
 *  minimum width, and two side by side already overflow the mobile viewport. */
const CHART = `flowchart TD
  capture[Capture] --> compare{Same pixels?}
  compare -- no --> review[Review]`;

/** How long the diagram gets to draw before the story says it never did. */
const DRAW_TIMEOUT_MS = 10_000;

/**
 * Resolves once the diagram's SVG is in the canvas. The component draws after it
 * mounts; the differ waits for the story's render phase, and a `play` that settles
 * only once the SVG is there holds that phase open until there is one to photograph.
 */
function diagramDrawn({ canvasElement }: { canvasElement: HTMLElement }) {
  const drawn = () => canvasElement.querySelector('svg') !== null;

  return new Promise<void>((resolve, reject) => {
    if (drawn()) return resolve();

    const observer = new MutationObserver(() => {
      if (!drawn()) return;
      observer.disconnect();
      clearTimeout(timer);
      resolve();
    });
    const timer = setTimeout(() => {
      observer.disconnect();
      reject(new Error(`the diagram was not drawn within ${DRAW_TIMEOUT_MS} ms`));
    }, DRAW_TIMEOUT_MS);

    observer.observe(canvasElement, { childList: true, subtree: true });
  });
}

/**
 * The diagram every docs page of this Storybook draws through `@gate/storybook-kit`.
 * The story is here and not in the kit: the kit is copied to every repository of the
 * family, and the differ files no story from it under a tier.
 */
const meta = {
  title: 'Screens/Storybook/Mermaid',
  component: Mermaid,
};

export default meta;

/** The SVG, once Mermaid has drawn it. */
export const Drawn = {
  args: { chart: CHART },
  play: diagramDrawn,
};
