import type { ComponentType } from 'react';
import { CodeBlock, Prose } from '@gate/ui-extend';
import { MermaidDiagram } from '@/components/MermaidDiagram';
// The blog's own sheet, where `.mermaid-diagram` is styled. See `frame.tsx` for
// why importing it beside the design system's does not apply it twice.
import '../globals.css';

/** A diagram a post could carry, in one column: Mermaid gives every node a minimum
 *  width, and two side by side already overflow the mobile column, where the shot
 *  would show the diagram's scrollbar rather than the diagram. */
const CHART = `flowchart TD
  capture[Capture] --> compare{Same pixels?}
  compare -- no --> review[Review]`;

/** The same diagram with its last edge cut short, which Mermaid refuses to parse. */
const BROKEN_CHART = `flowchart TD
  capture[Capture] --> compare
  compare -- yes -->`;

/** How long the diagram gets to draw before the story says it never did. */
const DRAW_TIMEOUT_MS = 10_000;

/**
 * Resolves once the diagram's SVG is in the canvas. The component draws on the
 * client, after mount, from a dynamically imported Mermaid; the differ waits for
 * the story's render phase, and a `play` that settles only once the SVG is there
 * holds that phase open until there is a diagram to photograph.
 */
function diagramDrawn({ canvasElement }: { canvasElement: HTMLElement }) {
  const drawn = () => canvasElement.querySelector('.mermaid-diagram svg') !== null;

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
 * A ```mermaid fence in a post (`lib/mdx.tsx`), in the post body's column: the
 * diagram Mermaid draws from it, and the highlighted source it falls back to.
 * Shown without the site's frame, which the Post screen already draws. No route of
 * its own to cover. Baselined, as a screen is, at both viewports.
 */
const meta = {
  title: 'Screens/Blog/MermaidDiagram',
  component: MermaidDiagram,
  decorators: [
    (Story: ComponentType) => (
      <div className="ds-container">
        <Prose>
          <Story />
        </Prose>
      </div>
    ),
  ],
  parameters: { layout: 'fullscreen', screen: { routes: [] } },
};

export default meta;

/** The fence as a reader with JavaScript sees it: the SVG, themed from the tokens. */
export const Drawn = {
  args: {
    chart: CHART,
    children: <CodeBlock language="mermaid">{CHART}</CodeBlock>,
  },
  play: diagramDrawn,
};

/** A fence Mermaid cannot parse keeps its source on screen, as a reader without
 *  JavaScript and a crawler see every fence. */
export const Fallback = {
  args: {
    chart: BROKEN_CHART,
    children: <CodeBlock language="mermaid">{BROKEN_CHART}</CodeBlock>,
  },
};
