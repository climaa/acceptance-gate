import { storybookPreview } from '@gate/storybook-kit/preview';

// The design system's tokens, faces and component rules — the same stylesheet the
// blog's root layout imports, so a story is rendered by the shipping CSS rather
// than by a copy of it. Imported here and nowhere else in this app.
import '@gate/ui-extend/styles.css';

// The object stays a literal, and the tags and the order inside it: Storybook reads
// both off this file's source without running it (see `storybookPreview`).
export default storybookPreview({
  // Every story gets a generated docs page — project-wide, so adding a
  // component never means also remembering to tag its story. Nothing in
  // packages/ui carries this tag itself.
  tags: ['autodocs'],
  parameters: {
    // Default is alphabetical, which puts Docs last (after Templates) and
    // Diff Policy first within it — neither is the order a reader should
    // meet the sidebar in. Welcome is written as the front door: it's the one
    // page that explains what the rest of the sidebar is. This only fixes the
    // sidebar's own order, though — Storybook's manager only ever
    // auto-selects a `type: "story"` entry when nothing is chosen yet
    // (confirmed by reading manager-api's selectFirstStory(), which filters
    // on that type and never falls through to a docs-only page), so it
    // cannot land a bare visit on Docs by itself. What actually makes the
    // deployed root URL open on Welcome is the redirect in ../vercel.json —
    // which the blog's "Storybook" nav link (apps/blog/app/layout.tsx) also
    // routes through, since it points at the bare origin with no slug.
    options: {
      storySort: {
        order: [
          'Docs',
          [
            'Welcome',
            // Then the system itself, narrowest first: what it's made of, how
            // it's layered, how it's checked, how it ships.
            'System Design',
            // Overview before Tokens: it narrates the boards Tokens renders a
            // live slice of, and a page cannot share a name with its folder.
            // Token Flow last: where the values Tokens shows go next.
            ['Overview', 'Tokens', 'Token Flow'],
            'Atomic Design',
            ['Layering Rule'],
            'QA',
            // Diff Policy first: it defines the capture matrix that Visual
            // Diff Workflow then describes running. The acceptance suite comes
            // after — the top of the testing pyramid, read after the layers
            // beneath it. The Deployed Console follows: where the runs
            // described above end up, and why a local one never does. The
            // Manual closes the sequence, because it is what publishes the
            // acceptance scenarios to the readers of that console — it only
            // makes sense once both the suite and the console are known.
            [
              'Diff Policy',
              'Visual Diff Workflow',
              'Tile Diff',
              'Acceptance Suite Locally',
              'The Deployed Console',
              'The Manual',
            ],
            // DevOps sits after the design-system pages and before Skills: it
            // describes what happens to a change after you have made one, so it
            // only makes sense once the reader knows what the change is to.
            'DevOps',
            // The Gate first: it explains what `gate` is, which Dependency
            // Bumps then assumes when it talks about a bump PR waiting on it.
            // Logging next: its no-console rule runs inside the gate's lint
            // job, so it stays with the checked half. Error Tracking follows
            // Logging directly — the code path, then the tracker it reports
            // to. Web Analytics last: the only one about what happens after a
            // merge, and the only page whose subject no job in the gate runs.
            [
              'The Gate',
              'Dependency Bumps',
              'Logging',
              'Error Tracking',
              'Web Analytics',
            ],
            'Skills',
            [
              'Overview',
              // Adoption first: the optimizer and the prefetching skill both
              // require the flag it sets, and Dev Loop is the one usable today.
              'Cache Components Adoption',
              'Cache Components Optimizer',
              'Partial Prefetching Adoption',
              'Dev Loop',
              // The one skill of this repo's own closes the folder: it reads a
              // story against its tile, which only makes sense once the reader
              // has met the boards and the differ the pages above describe.
              'Pixel Perfect Session',
            ],
          ],
          'Atoms',
          'Molecules',
          'Organisms',
          'Templates',
        ],
      },
    },
  },
});
