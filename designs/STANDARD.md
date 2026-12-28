# The .pen standard

How every `.pen` file is laid out, in this repository and in every project that copies
it. The structure exists so that a design board lines up with Storybook one story at a
time. That makes a board's sidecars a join that tooling can check, not a hand-tuned map.

This repository owns the standard. A project that copies it starts from
[`template/`](template/), one starter file per board, and changes this file only by a pull
request here first.

## Boards

Each board is its own file, `designs/<stem>.pen`, holding one top-level frame named
`<stem> — <title>`. The exported PNG and its sidecars take the same stem, so a board, its
file and its exports are one name. The boards, in order:

| Stem                 | Holds                                           | Tiles          |
| -------------------- | ----------------------------------------------- | -------------- |
| `00-foundations`     | Colour, type and spacing, as `tokens.css` names | Reference only |
| `01-atoms`           | One tile per atom story                         | Required       |
| `02-molecules`       | One tile per molecule story                     | Required       |
| `03-organisms`       | One tile per organism story                     | Required       |
| `04-templates`       | One tile per template story                     | Required       |
| `05-pages`           | App pages, as the apps compose them             | Reference only |
| `05-screens`         | One tile per screen story, where there are any  | Required       |
| `06-flows-decisions` | Flows and the decisions behind the design       | None           |

- **Reference only** means the board is shown beside a screenshot but is never a join
  target. This repository's differ captures the design system's stories and the console's own
  pages, never the blog's or the manual's, so `05-pages` has no screenshot to match.
- **Screens** are whole app pages that a project's own differ captures as a fifth tier,
  `screens`. Such a project draws each one as a tile on `05-screens`, under the same
  rules as the other tiers. A project with no `screens` tier has no `05-screens` board.
- **Project boards** take an `x-` prefix (`x-console-components`, `x-visual-diff-pages`) and
  sit after `06`. The tier rules do not apply to them. A component with no story of its own
  is drawn on one, in a frame named `Drawing <Name>`; once it gains a story it moves to its
  tier board as tiles.
- **Paging.** Pencil caps an export's long side at 8192 px. A tier board that would export
  below 1× splits into `01-atoms-1.pen`, `01-atoms-2.pen`, …, never into a renamed board.
  The console lists each page as a board of its own and opens a variant on the page whose
  tile map holds it.
- **One app's pages.** A monorepo with more than one app names each app's page boards for
  its directory under `apps/`: `05-pages-<app>`, paged as `05-pages-<app>-1`,
  `05-pages-<app>-2`, … (`05-pages-web-1`, `05-pages-tables-1`). The app comes before the
  page number, so `ls designs` groups a product's boards the way `ls apps` does, and the
  files stay flat: every reader of `designs/` lists it one level deep and finds a board by
  its stem. A project with one app keeps `05-pages`.
- **One app's screens.** The same rule holds for screens: a project whose `screens` tier
  spans more than one app tiles each app's screens on `05-screens-<app>`, paged as
  `05-screens-<app>-1`, …, and a project with one app keeps `05-screens`. The console
  opens a screen on its own app's screens board, then on that app's pages board
  (`05-pages-<app>`) when its screens are not tiled, then on `05-screens`. Its set
  viewer and its report split the tier the same way, one section per app in the policy's
  `APPS`, labelled as Storybook titles the app's screens (`Screens / Web`), then
  `Screens / Other` for a screen whose app the policy does not name.
- **Every route is a screen.** The rules a project's `screens` tier keeps:
  1. _One section per web app._ Every app under `apps/` that serves web routes is in the
     policy's `APP_ROOTS`, so the set viewer and the report give it a `Screens / <App>`
     section. Here that is the console, the blog and the manual.
  2. _A page drawn as a template still gets a screen._ The template is the layout; the
     screen is the whole route mounted in its app's frame (header, landmark, footer), with
     the page's own data. The blog's index keeps its `BlogIndexTemplate` story and gains
     `Screens/Blog/Index`.
  3. _Every route is claimed._ Each screen story's meta declares the routes it draws,
     spelled as the directories under `app/` spell them:
     `parameters: { screen: { routes: ['/blog', '/blog/page/[n]'] } }`. A slot or a
     route group is not part of the route, and an intercepting route is the route it
     intercepts. `packages/storybook-kit/src/checks/screens.ts` fails on a page no
     story claims and on a claim no page answers. A screen with no route of its own, such
     as the not-found page, declares `routes: []`.
  4. _Screens are baselined._ A screen is never `visual-diff:review-only` in the project
     that ships it, and its corpus budget grows to hold them.
  5. _A page reads no file in its screen._ The route loads its data; a screen component
     under `components/` draws it from props, so a story renders it in a browser. A
     module that has to read a file anyway is swapped for a story-side one in
     `apps/storybook/.storybook/main.ts` (the manual's `lib/sources`).
  6. _A child does not repeat the parent._ A child drops one of the parent's stories only
     when its render is pixel-identical to the parent's; under its own design tokens it
     is a variant and stays.
  7. _A child carries no console screens._ The console's code is maintained here, and a
     child that copies `apps/visual-diff-ui` copies a tool, not its product. So the child
     writes no story for the console's pages and holds no `Screens / Visual-diff-ui`
     screenshot: its policy's `APP_ROOTS` leaves the console out, and its
     screens check claims no console route. Its set viewer and its report show
     only the child's own product.
- **Variables are copied, not imported.** Pencil can import a `.lib.pen`'s variables, but
  they resolve on the library's own axis: a frame must set `"comp:mode"` beside `mode`, or
  the imported colours stay light. So every board file carries the same variables and
  themes itself, and a dark tile stays one `theme: {mode: "dark"}` ref.
  `00-foundations.pen` is the source: change a variable there, quit Pen, and run
  `pnpm boards:sync` to copy it into every other board file. The `boards` check hashes each file's own variables and themes and fails on
  a copy that differs from `00-foundations.pen`'s.
- **A colour is changed in `tokens.css`, not on the board.** Before it copies,
  `pnpm boards:sync` sets each colour that `00-foundations.pen` and `tokens.css` both have
  from its `--color-*` role, in light and in dark. It writes only the `parent` look's
  entries: a child's own entries are never written, and keep their place. A colour a child
  has no entry for follows the parent's, as it does when the board is edited by hand. A
  name only one side has is
  left alone, and a difference of case alone is not written. `pnpm boards:sync --check`
  names each colour and board that differs and writes nothing. It does not export: after
  a recolour, the boards still have to be exported again (§ Exports and sidecars).
- **Components a board instances live in that board's file.** A board that draws instances
  of reusable components (`05-pages`, `06-flows-decisions` and `x-visual-diff-pages` here)
  keeps its own `Components` frame beside the board. It is not exported.
- **Boards that share components import them.** When several page boards instance the
  same components, one copy lives in `designs/<name>.lib.pen` and each board imports it:
  `imports: {comp: "./<name>.lib.pen"}`. A change to a component is then one edit, not one
  per file. A library draws no board and has no export, and the `boards` check holds its
  variables to `00-foundations.pen`'s like any board's. A board reaches into a library in
  three forms, and a missing one fails silently rather than loudly: `ref` is
  `comp:<id>`, each segment of a `descendants` key is prefixed (`comp:<id>/comp:<id>`),
  and a themed frame names both axes, `theme: {mode: "dark", "comp:mode": "dark"}`.
  Without the prefix a board drops every override; without the second axis a library's
  text keeps its light colour on a dark frame. The library's `Components` frame sets no
  theme of its own.

## Tiles

A tile is the frame on a tier board that draws one story.

- **One tile per story**, in the light theme, named with the story's literal variant key:
  `tier__viewport__theme__storyId` (`packages/visual-diff/src/policy.mjs:95-104`), for
  example `atoms__desktop__light__atoms-badge--accent`. A name is either a variant key or
  the tile is not a tile.
- **Dark is a theme, not a drawing.** The light tile is a reusable frame; the dark tile is
  a `ref` of it with `theme: {mode: "dark"}` and the `dark` key. Only the `--color-*`
  roles change under `[data-theme='dark']` (`packages/ui-extend/src/tokens.css:238`), and a ref
  resolves the same variables in the other mode. Make the dark ref with `Copy` of the
  light tile (`Copy(lightTileId, parent, {name, theme: {mode: "dark"}})`; copying a
  reusable makes a connected ref), never `Insert` of a `ref`. An inserted ref can draw in
  place while Pencil reports it as clipped, with bounds that put it elsewhere (50 px low
  in a horizontal `Themes` frame), and the export refuses a tile Pencil reports as
  clipped rather than record a rectangle that disagrees with the drawing.
- **Mobile only where a mobile screenshot exists.** That covers organisms, templates and
  screens,
  plus any story tagged `visual-diff:all-viewports` (`policy.mjs:34-39`, `:60`). A story
  tagged `visual-diff:mobile-only` has a mobile tile and no desktop one.
- **Which tiles are required** is the planned variants (`planCaptures`,
  `packages/visual-diff/src/storybook-index.mjs:162`). Stories tagged `visual-diff:skip`
  (`policy.mjs:51`) and MDX docs pages have no screenshot, so they have no tile.
- **A redraw is carried up the tiers.** Templates draw organisms and organisms draw
  molecules, each by a hand copy of the lower tile's frames, not a ref to it, so Pencil
  carries no change over. A change to a tile's drawing is made, in the same PR, to every
  tile on a higher tier board that draws the same component. Before redrawing, list them:
  `node scripts/pen/where-drawn.mjs "<frame name>"…` prints each tile holding a frame of
  that name, by board, variant key and the frame's path inside the tile.

### Geometry

A tile is drawn at 1:1 with the screenshot it is read against.

| Shot                                     | Width                     | Height        |
| ---------------------------------------- | ------------------------- | ------------- |
| Desktop                                  | 1248 px                   | the content's |
| Mobile                                   | 358 px                    | the content's |
| `visual-diff:fullpage` (`policy.mjs:55`) | the viewport, 1280 or 390 | 800 or 844    |
| A screen                                 | the viewport, 1280 or 390 | the page's    |

The differ shoots `#storybook-root` (`policy.mjs:62`) with its display set to block and
no padding of its own (`withFlatRoot`, `packages/storybook-kit/src/preview.tsx`). Storybook's 16 px
canvas padding is what turns the 1280 and 390 px viewports (`policy.mjs:26-27`) into
1248 and 358 px.

The content's height is read off the baseline, not guessed from the drawing: a tile is a
fixed-size frame exactly as tall as its screenshot in `packages/visual-diff/__baselines__`,
clipping what overflows. A drawing that runs short or long then shows as a gap or a cut,
not as a tile that quietly disagrees with the shot it is read against.

### Colour

Every fill and stroke inside a tile is a variable. A raw hex never follows the theme, so
a dark ref of a tile with hard-coded colours would draw the light colours on a dark
board. The variables mirror `tokens.css` role for role. Where a drawing and `tokens.css`
disagree, the CSS wins: the board is read against screenshots of the shipping CSS.

Two kinds of raw hex are exempt, and each exempt node says so in its `context` field
(`colour-exempt: primitive swatch` or `colour-exempt: image content`). The tag goes in
`context` because Pencil drops `metadata` on update.

- **Primitive swatches** that show the palette itself.
- **Image content:** the pixels of a screenshot being drawn, such as a diff's red marks.

An image a drawing shows, such as the fixture a `PanZoom` story pans, lives in
[`assets/`](assets/) and is filled from there. Never fill from `exports/`: an export is
rewritten, and its old boards deleted, every time the boards move.

The `boards` check fails on any other raw fill or stroke inside a tile or a `Drawing …`
frame. [`scripts/pen/check-colours.js`](../scripts/pen/check-colours.js) counts the same
through the Pencil MCP, for use while a board is open, before an export.

### Sizes

A project's `00-foundations.pen` can declare its size scale as number variables
(`space-*`, `radius-*`, `text-*`, `leading-*`, `weight-*` and the like, mirroring
`tokens.css`). Once its tiles are bound to them, it sets `HOLD_SIZES` in
`scripts/board-integrity/project.mjs`, and from then on every size Pencil can bind inside
a tile is a variable too: font size and weight, line height, letter spacing, gap, padding,
corner radius and stroke width. A zero is no size and passes. Without the switch the rule
asks nothing of a project's boards; this repository does not hold it yet.

- **Width and height** cannot be bound in Pencil. A frame whose width or height is a
  token carries the token in its name (`Status · col-status`, `Bar · space-4`).
- **A value that is not on the scale** earns a token in `00-foundations.pen` if
  components reuse it, or moves to the nearest step if not. A board does not keep an
  off-scale size the code would not have.
- **A drawn stand-in for something CSS computes** keeps its raw value and says so in its
  `context` field, `size-exempt: <reason>`: a drawn underline's offset (Pencil drops
  `underline`), a hatch drawn as stripes, a bottom padding that stands for a safe-area
  inset. Like the colour tag, it goes in `context` because Pencil drops `metadata`.

## Exports and sidecars

Every board is exported to `exports/<stem>.png`, at 2× or at the scale that puts its long
side at 8192 px when that is smaller. Two JSON files sit beside it, both written by the
export and never edited by hand:

- `<stem>.json`: the board's size in design pixels and the scale it was exported at.
- `<stem>.tiles.json`, on a tier board only: for each tile, its variant key and its
  rectangle in that PNG's pixels, at that scale.

Only files named like a board's exports (`NN-…` or `x-…`) belong to the export. An image
another script derives from the boards, such as a stitched page or a social card, may sit
beside them in `exports/` under any other name; the export and the `boards` check leave it
alone.

To export, for each board file that changed:

1. Make it the active document (`open -a Pen designs/<stem>.pen`) and run
   [`scripts/pen/export-boards.js`](../scripts/pen/export-boards.js) through the Pencil
   MCP. It writes the board's PNG to `exports/.pending/<stem>/` (named by node id, the only
   name `Export` can give it, and two board files can share one) and prints one line starting `MANIFEST`. Save that line to a file. When Pencil reports
   a problem on a tile, it writes nothing and prints `REFUSED <variant key>: <problem>`
   instead: remake that tile (§ Tiles) and run it again.
2. Run `node scripts/pen/finish-export.mjs <file>…` with every manifest saved. It moves
   the PNGs into place by stem, or none when one is missing, writes the sidecars, and deletes the exports of any board whose
   `.pen` no longer exists.

## The boards check

`pnpm turbo run boards:check` runs
[`scripts/board-scale-integrity.mjs`](../scripts/board-scale-integrity.mjs) after a
Storybook build, as the gate's `boards` check. A `.pen` is plain JSON, so the check reads
the board files themselves, not an export's account of them. It fails when:

- a board file holds anything but one board named for its stem, or has no export, or an
  export has no board file;
- a board file's variables differ from `00-foundations.pen`'s;
- a colour variable of `00-foundations.pen` differs from its role in `tokens.css`, in light
  or in dark, or only one side has the name and
  [`project.mjs`](../scripts/board-integrity/project.mjs) does not state why;
- a tile or a `Drawing …` frame holds a raw colour, or a raw size once the project's size
  scale is declared (§ Colour, § Sizes);
- a PNG's size disagrees with its sidecar, or a tile lies outside its PNG;
- a tier board's tile map lists other tiles than the board file draws: export it again;
- a planned variant has no tile, a tile has no planned variant, a tile sits on another
  tier's board or is drawn twice.

What it cannot see is the drawing itself: whether a tile looks like its screenshot is
judged by eye, beside the screenshot, in the console.

To see where they part, export the tile at scale 1 and subtract its screenshot:
`node scripts/pen/tile-diff.mjs <tile.png> <screenshot.png>` writes the difference as a
PNG, black where they agree, and prints its mean brightness, which compares two passes on
one tile. It needs ffmpeg and ffprobe.

## In a child project

A project that copies this standard draws only its own product on its boards. A story it
shares with acceptance-gate is drawn here, on the parent's tier boards, and nowhere else.
The child lists those stories in `designs/shared-stories.json`, and its `boards` check asks
no tile of them. The parent prints the list:

```sh
node scripts/board-scale-integrity.mjs --print-stories > ../<child>/designs/shared-stories.json
```

Print it again whenever a shared story is added or renamed in the parent, in the same pass
that ports the story to the child.

A child seeded after its boards were drawn has tiles for stories it has not written yet.
It lists those stories in `designs/drawn-ahead-stories.json`, in the same shape, and the
`boards` check lets their tiles stand. The list only shrinks: once Storybook plans a listed
story the check is red until the story is struck off, and so is an entry no tier board
draws. A story is written by striking it off in the same pull request.

The reverse is a story written before its tiles are drawn, when the drawing is large
enough to be a pull request of its own. It is listed in `designs/undrawn-stories.json`,
in the same shape, and the `boards` check asks no tile of it. That list only shrinks too:
once a tier board draws a listed story the check is red until it is struck off, and so is
an entry Storybook no longer plans. The tiles land by striking the story off in the same
pull request.

## Working on a .pen

- Edit a `.pen` only in Pencil, never by hand: a hand edit can save a document Pencil will
  not reopen.
- Pencil's MCP edits the editor's **active** document whatever path it is given. Open the
  file first with `open -a Pen <path>` and confirm it with `get_app_state`. When a snippet
  runs across several files, have it assert something only the intended file has, such as
  its board's name, so a file that failed to open is not the one edited.
- Pencil writes a document to disk only on Cmd+S, one tab at a time. Save every tab you
  edited before committing, and close the tab of a file you deleted without saving it, or
  the save writes the file back.
- The `pen` CLI (`@pen.dev/cli`, its own `pen login`) edits a file with no window:
  `pen interactive -i <path> -o <path>` takes the same `execute` calls, names the file on
  the command line, and writes it only on `save()`, so neither trap above applies. An
  untouched open and `save()` writes the file back byte for byte. Its text layout is not
  Pencil's, though, and not stable between calls: export from Pencil, never from the CLI.
- When the Pencil MCP cannot reach the app — a transport error naming
  `visual_studio_code`, or "A file needs to be open in the editor" with a file open — its
  entry points at an editor extension, which can rewrite it. The fix is in the agent's own
  MCP configuration, outside this repository: Pen.app's
  `Contents/Resources/app.asar.unpacked/out/mcp-server-darwin-arm64` with `--app desktop`,
  then a reconnect. Until then, `pen interactive --app desktop --in <path>` drives the
  running Pen.app with the same `execute` calls: it exports from Pencil's own renderer, and
  `save()` writes the file, so no Cmd+S is owed.
- Pen saves a file as document version 2.26: the document holds pages, and each board sits
  under a `page`. A snippet that walks the document walks through a page rather than read
  it as a board, and moves a node to its page (`ctx.page`), never to `document`, which
  takes only pages. `export-boards.js`, `place-tiles.js` and the boards check read a 2.25
  file without pages the same way.
- A story and its tile ship in the same pull request.

## Drawing page tiles from the stories

A tile that draws a whole page — a template here, a screen in a child — goes stale as soon
as the page changes, and drawing it again by hand is most of the work of a board.
`scripts/pen/tiles-from-dom.mjs` draws those tiles from the rendered stories instead. It
opens each planned variant the way the differ captures it (same index, viewports, theme
global, launch flags, frozen clock), in light and in dark, and writes one SVG per light
tile whose colours are named by the design token whose light and dark values both match.

```sh
pnpm turbo run build --filter=@gate/storybook
node scripts/pen/tiles-from-dom.mjs --static apps/storybook/storybook-static \
  --out /tmp/tiles --tier templates --preview
```

Then, for each board file: open it with `open -a Pen`, paste its tiles
(`node scripts/pen/paste-tiles.mjs --into designs/<stem>.pen /tmp/tiles/<key>.svg…`, macOS;
it pastes nothing while another document is in front), run `/tmp/tiles/place.js`
through the Pencil MCP, save, and compare what it exported with the baselines
(`--verify /tmp/tiles/pen --out /tmp/tiles`). Export the board as usual afterwards.

- Run it in the baselines' own container (`.github/workflows/tiles-from-dom.yml` does, on
  every change to it): on a macOS host text lays out a few pixels differently, and the
  preview reports a size mismatch.
- A tile drawn this way mirrors the page; it no longer records a design the page is built
  from. Use it for pages, not for components that are still being designed.
- It draws boxes, borders, text, SVG shapes, the hatch of a repeating gradient, selects
  (the native chevron only where the select keeps its native `appearance`) and radios,
  and a text field's or a textarea's value or, empty, its placeholder, a textarea's one
  line at a time where it wraps, and a field's line where its `text-align` puts it. It
  draws an `outline` over what its element holds, and a `box-shadow` that is a ring (a
  spread, no offset, no blur; an `inset` one inside the border); any other shadow is not
  drawn. A rounded box its clip cuts keeps the corners the clip leaves. Text is taken a
  character as a reader sees one, so an emoji stays whole; a line cut by
  `text-overflow: ellipsis` ends in `…`, and `line-through` is a rectangle over it. A
  colour whose opacity differs between the themes is drawn once per theme. Siblings are drawn in the order CSS paints them, a
  positioned one after the rest and by z-index, and an element faded with `opacity`
  that paints more than one thing is one group at that opacity, as the browser fades
  it. Of a closed `<details>` it draws the summary alone. It reports an image or any
  other gradient instead of drawing it, and does not draw a dialog's backdrop. A
  reported image is drawn by hand: a rectangle filled from a copy in [`assets/`](assets/), at the image's box.
- It draws the numbers CSS counters generate: a `counter()` in `::before` or `::after`,
  and a list's marker when it sits `inside` the item, a summary's disclosure triangle
  among them
  (`tiles-from-dom/list-markers.mjs`). An `outside` marker is still not drawn. A number
  set in `tabular-nums` draws at its proportional width in Pen, so its full stop can sit
  a few pixels left of the screenshot's; a figure standing alone starts where its ink
  does.

## Starting from the template

Copy [`template/`](template/) into the new project's `designs/`, one file per board, then:

- Rename the stems and titles that do not fit, and copy `x-example.pen` once per project
  board, renaming it `x-<what it holds>`.
- Delete the example tiles on `01`–`04` (`*-example--default`): they draw no story, so the
  `boards` check fails on each until they are gone.
- Set the variables in `00-foundations.pen` to the project's `tokens.css` and copy them to
  every other file with `pnpm boards:sync`. Declare the size scale with them and set
  `HOLD_SIZES`, so the `boards` check holds sizes as well as colours (§ Sizes).
