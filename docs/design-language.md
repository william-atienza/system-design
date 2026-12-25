# Ledger Sheet design language

Owner: P0-05 (Motion and Visual Designer). Status: normative. Source: the plan's ["Graphics and animation design language"](plan/full-plan.md#graphics-and-animation-design-language). Amended on 2026-12-12 by P1-141 under [ADR-009](adr/ADR-009-visual-stack.md): see [Amendments of 2026-12-12](#amendments-of-2026-12-12). Amended on 2026-12-21 by P1-150, the Live Rails redesign, under [ADR-010](adr/ADR-010-live-rails-visual-rules.md): see [Amendments of 2026-12-21: Live Rails](#amendments-of-2026-12-21-live-rails).

Ledger Sheet is the one visual and motion system of the product. Every scene, page and lesson uses it without local variation. Its look is **Live Rails**: a lit rail map laid on a ledger sheet. Three ideas carry it.

- **Rails, not wires.** An edge is a track with a bed. A message fills its rail as it travels, and the time the hop took is stamped beside it.
- **Plates, not outlines alone.** Nodes, cards and buttons sit on a hard offset plate with no blur. Lit things have an ink plate, and quiet things lose it.
- **One marker pen.** A single chartreuse highlighter marks what the reader should act on or look at. It is never a state colour.

The page is bond paper with green-black banknote ink. There is no serif, no gradient wash, no glass and no emoji.

The audience is banking and fintech architecture and development teams. They read the scenes to learn the trade-offs of a design, so the language favours evidence over decoration. Every pixel that moves has a cause, and every amount is exact.

Companion documents:

- [`design-language/tokens.md`](design-language/tokens.md): every token name, its value per theme and its measured contrast ratio.
- [`design-language/kind-to-visual.md`](design-language/kind-to-visual.md): the mapping from each trace event kind to its visual, motion token and transcript sentence.
- [`design-language/conformance-checklist.md`](design-language/conformance-checklist.md): the design-gate checklist.
- [`design-language/figures/`](design-language/figures/README.md): reference figures in both themes.
- [`design/lesson-companions.md`](design/lesson-companions.md): the step label with its stage tag, the predict card, the customer-app pane and the lens (P1-141).
- [`design/payload-inspector.md`](design/payload-inspector.md): the payload inspector at each width, its marked steps and its interface texts (P1-278).

## How to read this specification

- A rule is a sentence with "must". Each rule has an identifier, such as **PAL-3**, that a test or the conformance checklist cites.
- A sentence without "must" explains a rule or gives an example. It binds nobody.
- **px** means a CSS pixel on the device. **Scene px** means one unit of the 1200 by 675 scene grid. The two are equal only when the scene scale is 1.
- Token names are written as CSS custom properties, for example `--ls-color-ink`. P0-06 copies them verbatim. A value appears in this document only to explain a rule: `tokens.md` is the source of every value.
- Out of scope here: drawing the icons (P0-07), token code (P0-06), per-lesson scenes (P1-12), the threat grammar (P1-48) and the Design Lab (P5-07).
- A rule marked **pending** with a task ID is normative for that task and binds no component until the task merges. Until then the rule it replaces stays in force, and the tests keep checking the earlier form.
- A rule marked **Live Rails** with a task ID is the same kind of rule. Its text here is the form to build. The form it replaces is in the "Before" column of [Amendments of 2026-12-21: Live Rails](#amendments-of-2026-12-21-live-rails), and that earlier form binds the component until the named task merges. So at any commit a component follows exactly one form: the earlier one before its task merges, this one after.

The first 15 sections below carry the same names, in the same order, as the subsections of the plan's design section. Two more, [Home page](#home-page) and [Lesson page](#lesson-page), were added by Live Rails. Two more, [Cloud view](#cloud-view) and [Payload inspector](#payload-inspector), were added by P1-302 and P1-278. [Deviations and refinements](#deviations-and-refinements) lists every place where this document changes or adds to a plan value.

## Identity and themes

### The sheet

- **ID-1** A scene must be strict 2D. No element is skewed, shaded or blurred, and nothing has a soft shadow. Gradients must not be used. The one depth cue is the plate of **ID-24**: a second flat shape at a fixed offset, drawn without a filter (Live Rails, P1-151).
- **ID-2** A scene must be authored on a grid of 1200 by 675 scene px. Every node centre, edge bend, zone rule and regulated-scope corner must sit on a multiple of 8 scene px.
- **ID-3** **ID-2** governs positions on the scene grid only. A size or offset inside a component is whatever its rule or token gives, in px. Every such size that a rule states is normative, and is a named constant in the [Player constants](design-language/tokens.md#player-constants) table. A component must not use a size that is neither a token nor a constant.
- **ID-4** The layers of a scene must be drawn in this order, back to front: regulated-scope hatch, zone bands and zone rules, zone labels, rails (bed, line, lit line, flow dashes), rail badges, node plates, nodes with their chips, packets with their tags and stamps, rings, order badges, focus ring (Live Rails, P1-151).

### Frames and sprites

A scene scales with its container, but a label must stay readable. So a scene has two classes of element.

| Class  | Members                                                                                                         | Scaling                                                               |
| ------ | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Frame  | Node boxes, store-table rules, rail routes, zone bands and rules, regulated-scope regions                       | Positions and lengths scale with the scene scale. Stroke widths don't |
| Sprite | All text, icons, chips, packets, tags, stamps, badges, glyphs, arrowheads, icon tiles and the offset of a plate | Drawn at device size. Only the anchor point scales                    |

- **ID-5** The scene scale is the rendered scene width divided by 1200. The renderer must never draw at a scale greater than 1 or less than 0.72. A scene wider than 1200 px is drawn at scale 1 and enlarged as one picture, by 1.6 times or less, so its texts and sprites grow together (P1-258). The camera's zoom (**CAM-2**, P1-147) is not a scene scale: it magnifies the scene as drawn at its scene scale, by 1 to 1.5 times, and never reduces it. So the camera never takes a frame below scale 0.72 or a text below its token size (**TYP-4**). The one exception is the "Fit" view of compare mode, which shows the whole scene in a side from 587 px wide (**CMP-12**).
- **ID-6** A sprite must be drawn at its token size in px at every scene scale. A frame's stroke must keep its token width in px at every scene scale.
- **ID-7** When the space for a scene is narrower than 864 px, the scene must crop to a focal region at scale 0.72 instead of shrinking further. [Responsive behaviour](#responsive-behaviour) defines the crop. The [scene camera](#scene-camera) builds this crop: the crop is the camera at zoom 1.
- **ID-8** Content inside a frame must be laid out in px from the frame's top-left corner. Every frame size in this document is chosen so that its content fits at scale 0.72.

### Trust zones

The canvas is divided into horizontal trust zones. A zone shows who controls a component, which is the first question in a payment design review.

| Order | Zone             | Slug       | Label              |
| ----- | ---------------- | ---------- | ------------------ |
| 1     | Customer         | `customer` | `CUSTOMER`         |
| 2     | Edge             | `edge`     | `EDGE`             |
| 3     | Services         | `services` | `SERVICES`         |
| 4     | Data             | `data`     | `DATA`             |
| 5     | External parties | `external` | `EXTERNAL PARTIES` |

- **ID-9** Zones must appear top to bottom in the order of the table. A zone with no actor in the scene must not be drawn. The order must never change.
- **ID-10** Every node box of a zone must lie above every node box of a later zone, with at least 48 scene px between the two boxes. The first zone's highest box must start at 24 scene px or lower.
- **ID-11** A zone must be drawn as a band across the full scene width, from its own rule down to the next zone's rule; the first band starts at the scene's top edge and the last ends at its bottom edge. Counting the zones that are drawn, from the top, the first, third and fifth bands have no fill, and the second and fourth are filled with `--ls-color-band` at an opacity of 0.55. A zone rule must be a horizontal line across the full scene width, 1 px, `--ls-color-zone-rule`, dashed `--ls-dash-zone`. It sits 32 scene px above the top of the highest box of the lower zone. No rule is drawn above the first zone. The fill is texture: the rule and the label carry the zone (Live Rails, P1-151).
- **ID-12** A zone label must be right-aligned 12 px inside the scene's right edge, with its baseline 18 px below its zone's rule (or below the scene's top edge for the first zone). It uses the zone-label type role, in `--ls-color-muted`, and it does not dim. No node box, chip, rail or badge may overlap a zone label (**NEP-19**) (Live Rails, P1-151).
- **ID-13** A node must not straddle a zone rule.

### Regulated scope

A hatched region marks regulated scope, for example the cardholder data environment. A lesson can show the scope shrinking when a design takes components out of it.

- **ID-14** A regulated-scope region must be a rectangle on the grid, drawn behind every node. It has a hatch of 45 degree lines, 1 px wide at an 8 px pitch, in `--ls-color-hatch`, and a solid 1 px outline in `--ls-color-ink`. A scene must show at most one regulated scope, and its regions must not overlap.
- **ID-15** A region must carry a label tab inside one of its corners: the scope's short name in the zone-label type role, in `--ls-color-ink`, on a `--ls-color-canvas` backing with a 1 px ink outline. The corner is the top-left unless the lesson names another. The tab must cover no node and no edge. The hatch alone must never be the only sign of scope.
- **ID-16** A node must lie fully inside or fully outside a region. Text must never sit directly on the hatch: a label inside a region sits on a node or on a `--ls-color-canvas` backing.
- **ID-17** A change of scope must be shown as two states, not as a moving boundary. The former outline stays for that step as a 1 px `--ls-dash-ghost` line in `--ls-color-ghost`, with no hatch. The new region fades in over `--ls-motion-quick`. No geometry is interpolated.

### Themes

| Theme | Character                                                                | When               |
| ----- | ------------------------------------------------------------------------ | ------------------ |
| Sheet | Green-grey bond paper, a near-white stage, white cards, green-black ink. | Light. The default |
| Vault | Deep green-black, never neutral grey, pale ink.                          | Dark               |

- **ID-18** Both themes must define every colour token. A component must never use a colour that is not a token.
- **ID-19** The theme must follow the `prefers-color-scheme` setting unless the root element carries `data-theme="sheet"` or `data-theme="vault"`. The override must win.
- **ID-20** Both themes are first-class. Every visual regression suite and every contrast test must run in both.
- **ID-21** A theme changes colour tokens only. Geometry, type, spacing, line styles, glyphs and motion must be identical in both themes.

#### Surfaces, plate, shape and marker (Live Rails)

ADR-010 point 3 lets both themes be retuned. These rules name the tokens and fix what they are for. The values are in [`tokens.md`](design-language/tokens.md#colour). The scene's own look changes with P1-151.

- **ID-22** There must be four surfaces, from back to front: `--ls-color-paper` (the page), `--ls-color-canvas` (the **stage**: the background of a scene and of the deck under it), `--ls-color-card` (nodes, cards and panels) and `--ls-color-band` (even zone bands and the current-step band). The stage keeps the token name `--ls-color-canvas`. The warm values that P1-141 proposed for the canvas and the paper are withdrawn before they were built (Live Rails, P1-149).
- **ID-23** `--ls-color-paper` must be the background of every site page and the surface behind long prose. It must not be used inside a scene. Ink, Muted and the five state colours must reach 4.5:1 on it (Live Rails, P1-149).
- **ID-24** The **plate** must be the only depth cue in the product, in a scene and in HTML chrome. It is a solid copy of the element's shape, offset straight down, with no blur, no spread and no opacity. `--ls-elevation-chrome`, which P1-141 named and nobody built, is withdrawn. The offsets and colours are:

| Element                                           | Offset | Colour                                                                             |
| ------------------------------------------------- | ------ | ---------------------------------------------------------------------------------- |
| A card: stage card, step card, lesson card, panel | 5 px   | `--ls-color-rule`. A lesson card under the pointer or with focus: `--ls-color-ink` |
| A primary button and the play button              | 3 px   | `--ls-color-plate`                                                                 |
| A node that is lit (**PAL-11**)                   | 4 px   | `--ls-color-ink`                                                                   |
| A node in a step that lights nothing              | 4 px   | `--ls-color-rule`                                                                  |
| A dimmed node                                     | None   | None                                                                               |

In HTML chrome the plate is a `box-shadow` with zero blur and zero spread. In a scene it is a second `rect` behind the node, never a filter (**PERF-7**). A plate must never be the only sign of an edge: the element keeps its outline (**ID-27**). In forced-colours mode a chrome plate is not drawn. No texture image or grain may be added to any surface; the one texture in the product is the dot grid of the home hero band (**HOME-1**) (Live Rails, P1-149 for chrome, P1-151 for nodes).

- **ID-25** Corners must use the radius tokens: 12 px for buttons and inputs, 18 px for cards, panels, the stage card and the hero stage, 10 px for nodes, 7 px for a node's icon tile, 5 px for chips, tags and a marked fact, and fully rounded ends for a packet (Live Rails, P1-149).
- **ID-26** The home hero band and the scene inside it must take the Vault value of every colour token in both themes, from one scoped token block that a test proves equal to the Vault block. The band's own background is `--ls-color-vault-band`. No other component may fix a theme (Live Rails, P1-139).
- **ID-27** An outline must be `--ls-stroke-line` in `--ls-color-ink` on the stage card, the step card, a lesson card, a node and a primary control, and 1 px in `--ls-color-rule` on a secondary panel: the customer-app pane, the hop list and the run meters (Live Rails, P1-149 and P1-152).

## Palette roles

Colour carries state, never identity. An actor has no colour of its own: a ledger and a card network use the same ink. What changes colour is what happened to the money.

### The eight roles

| Role         | Token                     | Meaning                          | Shape or glyph cue             | Outline cue                                 |
| ------------ | ------------------------- | -------------------------------- | ------------------------------ | ------------------------------------------- |
| Ink          | `--ls-color-ink`          | Text, node outlines              | None                           | Solid                                       |
| Muted        | `--ls-color-muted`        | Secondary text, idle rail lines  | None                           | Thin solid line (1 px)                      |
| In-flight    | `--ls-color-in-flight`    | A request or message travelling  | Chevron glyph; solid packet    | Solid                                       |
| Committed    | `--ls-color-committed`    | Success, durable write           | Tick glyph; solid fill         | Solid                                       |
| Failed       | `--ls-color-failed`       | Error, invariant broken          | Cross glyph                    | Broken (`--ls-dash-broken`)                 |
| Compensating | `--ls-color-compensating` | Reversal, refund, rollback step  | Double-stroke back arrow glyph | Double                                      |
| Waiting      | `--ls-color-waiting`      | Timeout, retry, backoff, queued  | Hourglass glyph                | Dotted (`--ls-dash-dotted`)                 |
| Ghost        | `--ls-color-ghost`        | A duplicate or discarded message | No fill                        | Dashed (`--ls-dash-ghost`)                  |
| Unknown      | `--ls-color-muted`        | An outcome nobody has checked    | Question-mark glyph            | Long dash, short dash (`--ls-dash-unknown`) |

The five roles from In-flight to Waiting are the **state colours**. Ghost is a non-text state. Unknown is a cue role: it takes the Muted token, so it adds no colour and does not count toward **PAL-8**, and its glyph and outline carry it (see [K-25](design-language/kind-to-visual.md#state-vocabulary)). Its contrast is the Muted row of [`tokens.md`](design-language/tokens.md#measured-contrast).

- **PAL-1** Colour must never be the only signal of a state. Every element that shows a state colour must also show that role's glyph cue, its outline cue, or both, as the [state cue table](#state-cues-per-component) says.
- **PAL-2** Colour must never show identity. Two actors, two accounts or two currencies must never differ by colour alone or by colour at all.
- **PAL-3** Debit and credit must never be coloured red and green, or given any two different colours. They differ by side (debit left, credit right) and by the labels `Dr` and `Cr`.
- **PAL-4** A negative amount must never be shown by colour or by parentheses. It carries a minus sign (U+2212).
- **PAL-5** Ink, Muted and the five state colours must reach 4.5:1 or better as text on `--ls-color-paper`, `--ls-color-canvas`, `--ls-color-card` and `--ls-color-band`, in both themes.
- **PAL-6** Ghost must reach 3:1 or better as an outline on `--ls-color-paper`, `--ls-color-canvas`, `--ls-color-card` and `--ls-color-band`. Ghost must never colour text. A ghost element's label uses `--ls-color-muted`.
- **PAL-7** Text on a solid state fill must use `--ls-color-on-state`, which reaches 4.5:1 or better on every state colour of its theme.
- **PAL-8** At most three state colours may be lit in a scene at once. The focal element owns one of them. The invariant bar, the route, the hop list and the timeline are outside the scene and are not counted.
- **PAL-9** A step that would light more than three state colours in the scene is an authoring error. The lesson must split the step.
- **PAL-10** The five state colours must stay separable under simulated deuteranopia and protanopia. Visual regression must include both simulations (P0-43).

### Surfaces and lines

| Token                   | Use                                                                              |
| ----------------------- | -------------------------------------------------------------------------------- |
| `--ls-color-paper`      | The page, and the surface behind long prose (**ID-23**)                          |
| `--ls-color-canvas`     | The stage: the background of a scene and of the deck (**ID-22**)                 |
| `--ls-color-card`       | Node boxes, step cards, panels                                                   |
| `--ls-color-band`       | Even zone bands; the current-step band on the timeline. No `dim` text sits on it |
| `--ls-color-rule`       | Hairlines, rail beds, card plates. Carries no meaning on its own                 |
| `--ls-color-zone-rule`  | Zone rules and the edges of the current-step band. 3:1 or better                 |
| `--ls-color-hatch`      | The regulated-scope hatch. Texture only; the outline and label carry the meaning |
| `--ls-color-focus-ring` | The keyboard focus ring. 3:1 or better against every surface                     |
| `--ls-color-dim`        | Text and lines of a dimmed element. 4.5:1 or better on paper, stage and card     |
| `--ls-color-scrim`      | The veil behind a modal dialog                                                   |
| `--ls-color-accent`     | The marker (**PAL-17**)                                                          |
| `--ls-color-accent-ink` | Text, glyphs and the outline on an accent fill                                   |
| `--ls-color-mark`       | The fill of a touched row and of a marked fact (**PAL-19**)                      |
| `--ls-color-plate`      | The plate of a primary button and of the play button (**ID-24**)                 |
| `--ls-color-vault-band` | The background of the home hero band (**ID-26**)                                 |

The rows for paper, accent, accent-ink, mark, plate and vault-band are Live Rails tokens (P1-149).

- **PAL-17** `--ls-color-accent` is the one marker. It must be used only for what the reader should act on or look at next in page chrome: a primary button, the play button, the current stop of the route (**LSN-5**) and of the lesson route (**LSN-14**), the phrase in the hero title (**HOME-2**) and the bar of the current step in the script (**LSN-10**). It has no state meaning and must never be used inside a scene, in a chip or for a card type. An accent fill that touches paper, the stage, a card or a band must carry a `--ls-stroke-line` outline in `--ls-color-accent-ink`, because the accent is 1.11:1 on paper; on the hero band, where it is 14:1, the outline may be left out. Text and glyphs on an accent fill must use `--ls-color-accent-ink` (Live Rails, P1-149).
- **PAL-18** `--ls-color-dim` must not colour text that sits on `--ls-color-band` or on `--ls-color-mark`. On the band it is 4.31:1 in Sheet. On the mark it is 4.23:1 in Sheet and 3.59:1 in Vault. A dimmed node keeps its card fill, so its text sits on the card. The mark is never drawn on a dimmed node, and text on a mark is `--ls-color-ink`. One exception (**K-31**): the word and the cross of a failed row are `--ls-color-failed`, which is 4.74:1 in Sheet and 5.26:1 in Vault. A dimmed line may cross a band (Live Rails, P1-151).
- **PAL-19** `--ls-color-mark` must be used only as the fill behind a touched row (**NEP-15a**), behind a marked fact in prose (**TYP-16**) and, from P1-284, behind a mark of the payload inspector (**INS-23**). It must never be the only sign of anything: the row has its gutter glyph and the fact is already in the words. It is the only marker colour allowed inside a scene (Live Rails, P1-151 and P1-152).

### Lit and dimmed

One focal motion needs a quiet background. The quiet is a colour, not an opacity, because an opacity that keeps teal text at 4.5:1 would be invisible.

- **PAL-11** An element is **lit** when the current step changed it or when the focal motion starts, ends or travels on it. Every other scene element is **dimmed**. When a step lights nothing, nothing is dimmed.
- **PAL-12** A dimmed element must replace `--ls-color-ink`, `--ls-color-muted` and every state colour with `--ls-color-dim`, for text, strokes, icon tile and glyphs. A dimmed node keeps its card fill, takes a 1 px outline in `--ls-color-dim` and has no plate (**ID-24**). Its ghost outlines keep `--ls-color-ghost`. A dimmed key tag must use the `dim` twin of its swatch pattern (**MON-5**) (Live Rails, P1-151: until then a dimmed node keeps its outline width and its spine).
- **PAL-13** A dimmed element must keep its geometry, chip word, glyph and outline style, so its state stays readable without colour.
- **PAL-14** Dimming must be a discrete change that happens inside the 80 ms causal gap. It must not be an interpolated colour and it must not use opacity.

### State cues per component

| Role         | Node outline (always ink) | Chip                                   | Packet                                        | Rail                                                          | Timeline bar                       |
| ------------ | ------------------------- | -------------------------------------- | --------------------------------------------- | ------------------------------------------------------------- | ---------------------------------- |
| None         | Solid                     | 1 px ink outline, ink word, no glyph   | n/a                                           | Muted line on its bed                                         | n/a                                |
| In-flight    | Solid                     | Solid outline, chevron                 | Solid fill, chevron and label in on-state     | Lit line in the state colour; latency badge                   | Outline only, solid                |
| Committed    | Solid                     | Solid fill, tick, word in on-state     | Solid fill, tick in the slip                  | Lit line in the state colour; latency badge                   | Solid fill, tick                   |
| Failed       | Broken                    | Broken outline, cross                  | No fill, broken outline, cross                | Lit line to the break, "lost" badge with its cross            | No fill, broken outline, cross     |
| Compensating | Double                    | Double outline, back arrow             | Solid fill, back arrow tag                    | Lit line in the state colour; latency badge with a back arrow | Solid fill, back arrow             |
| Waiting      | Dotted                    | Dotted outline, hourglass              | No fill, dotted outline, hourglass            | Lit line in the state colour, hourglass badge                 | No fill, dotted outline, hourglass |
| Ghost        | n/a                       | n/a                                    | No fill, dashed ghost outline, label in Muted | n/a                                                           | No fill, dashed ghost outline      |
| Unknown      | Long dash, short dash     | Long-dash-short outline, question mark | n/a                                           | n/a                                                           | n/a                                |

- **PAL-15** A component must show a role exactly as its row of this table says. A "double" outline is two 1 px lines 2 px apart. "No fill" means a `--ls-color-card` fill and no state fill, so that a line behind the element never shows through its label. A node has no spine: its outline stays ink in every role and takes the role's line style, and the chip on its top edge (**NEP-7a**) carries the colour, the glyph and the word (Live Rails, P1-151: until then the node column reads as before, with a spine in the state colour).
- **PAL-16** A rail's own line style shows its channel type and must never change with state, lit or idle. State on a rail is carried by the colour of its lit line (**NEP-22**) and by a badge beside the midpoint of the route: the latency badge of **NEP-34**, or a 16 px glyph badge for a role that has no latency to show.

## Typography

- **TYP-1** Interface text and prose must use `--ls-font-sans` (the IBM Plex Sans typeface, self-hosted as an OFL Modified Version named SDA Sans). Mono is the voice of facts: amounts, keys, identifiers, state chips, packet labels, zone labels, column headers, step labels, meta lines, latencies, timestamps and code must use `--ls-font-mono` (the IBM Plex Mono typeface, self-hosted as an OFL Modified Version named SDA Mono).
- **TYP-2** Fonts must be self-hosted, subset per language and loaded with `font-display: swap` over the system fallback stack in the token. No font is fetched from a third party.
- **TYP-3** Three font files are in the Latin budget of 70 KB: Sans 400, Sans 600 and Mono 400. No other weight or style may ship. Emphasis in mono text uses size or position, never weight.
- **TYP-4** Only these sizes may be used: 12, 14, 16, 20, 24 and 32 px anywhere, and the three display sizes 36, 44 and 60 px in page chrome (**TYP-15**; Live Rails, P1-149). No text is smaller than 12 px in any layout, theme or scale. The one exception is the whole scene of compare mode, where it is narrower than 864 px (**CMP-12**).
- **TYP-5** Every amount must use tabular numerals (`font-variant-numeric: tabular-nums`). Amounts in a column must align on the decimal point.
- **TYP-6** Prose must be capped at `--ls-measure-prose` (70 characters). A step card's body must hold 60 words or fewer.
- **TYP-7** Uppercase text must be limited to chips, packet labels, zone labels, table column headers, part names on the route, tags and badges, step-card type labels and step labels with their stage tags (**CARD-9**). It must use `--ls-tracking-caps`, or `--ls-tracking-wide` in the zone-label role. Body text is never uppercase. The labels `Dr` and `Cr` are exempt wherever they appear, column headers included: they must always be written exactly so.
- **TYP-8** Text must stay readable when the reader sets line height to 1.5, paragraph spacing to 2 em, letter spacing to 0.12 em and word spacing to 0.16 em. No page text may be clipped under those settings.

### Type roles

| Role          | Font | Size / line                                                                              | Weight | Case      | Used for                                                                   |
| ------------- | ---- | ---------------------------------------------------------------------------------------- | ------ | --------- | -------------------------------------------------------------------------- |
| Hero title    | Sans | 60 / 62; 44 / 46 below 1000 px, and in the low window of **RSP-2**; 36 / 40 below 640 px | 600    | Sentence  | The home hero's title only                                                 |
| Page title    | Sans | 36 / 40; 32 / 40 below 640 px; 24 / 32 in **LSN-1**                                      | 600    | Sentence  | Lesson title, home section titles                                          |
| Section title | Sans | 24 / 32                                                                                  | 600    | Sentence  | Lesson part headings                                                       |
| Card title    | Sans | 20 / 28                                                                                  | 600    | Sentence  | Step-card title, dialog title, lesson-card title                           |
| Body          | Sans | 16 / 24                                                                                  | 400    | Sentence  | Prose, step-card body                                                      |
| Control       | Sans | 14 / 20                                                                                  | 400    | Sentence  | Buttons, toggles, table cells, state diff, timeline labels                 |
| Node name     | Sans | 14 / 20                                                                                  | 600    | Sentence  | Actor name in a node. 12 / 16 when the scene scale is below 0.86           |
| Zone label    | Mono | 12 / 16                                                                                  | 400    | Uppercase | Zone labels, scope label tabs, table column headers, part names on a route |
| Chip          | Mono | 12 / 16                                                                                  | 400    | Uppercase | State chips, packet labels, step-card type labels, step labels             |
| Data          | Mono | 12 / 16                                                                                  | 400    | As given  | Store cells, tags, stamps, axis ticks, latency badges, meta lines          |
| Amount        | Mono | 14 / 20                                                                                  | 400    | n/a       | Invariant values, balance meters, run meters, a marked fact                |

The hero-title role, the 36 px page title and the Mono zone label are Live Rails (P1-149 for the tokens and chrome, P1-151 for the zone label in a scene). Until then the page title is 32 / 40 and the zone label is Sans 600 with `--ls-tracking-caps`.

- **TYP-9** A component must use the type role this table gives it. A role's size must not be changed locally.
- **TYP-15** The display sizes 36, 44 and 60 px must be used only by the hero-title and page-title roles, in page chrome, at weight 600 with `--ls-tracking-display`. They must never appear in a scene, a card, a panel or a control. The redesign specification's sizes of 30, 28, 22 and 15.5 px are not in the scale and must not be used: the roles above give the sizes instead. No font file is added (**TYP-3**) (Live Rails, P1-149).
- **TYP-16** An amount or an idempotency key inside step-card prose is a **marked fact**: it must be set in the amount type role, in `--ls-color-ink`, on a `--ls-color-mark` background with `--ls-radius-chip`. The renderer marks a string only where it has the form of an amount (**TYP-10**) or of a key tag (`k:` and four characters); an author adds no markup (**COM-9** of the companions). The mark decorates a fact the sentence already states, so nothing may depend on it, and a marked amount must never wrap inside (Live Rails, P1-152).

### Writing amounts

- **TYP-10** An amount must be written as the number, one space, then the ISO 4217 code: `120.00 EUR`. A currency symbol must never be used.
- **TYP-11** The number of decimal places must be the minor-unit exponent of the currency in the pinned ISO 4217 table (P0-12): `120.00 EUR`, `1 200 JPY`, `1.250 KWD`. Trailing zeros are kept.
- **TYP-12** The decimal mark must be a full stop. Groups of three integer digits must be separated by a narrow no-break space (U+202F), in every locale: `12 000.00 EUR`. A comma must never appear in an amount. The examples on this page show the separator as an ordinary space.
- **TYP-13** An amount is formatted from the integer minor-unit string by placing the decimal mark. It must never pass through a floating-point number.
- **TYP-14** In a table column where every amount has the same currency, the code may move to the column header (`Dr EUR`). Where currencies differ, every amount must carry its own code.

## Iconography for fintech actors

P0-07 draws the icons. This section fixes what the rest of the language needs from them.

- **ICO-1** There is one icon family of 21 actor icons. Each is drawn on a 24 px grid with a 1.5 px stroke, rounded joins and caps, one colour through `currentColor`, and no fill.
- **ICO-2** An icon must be shown at 18 px inside the icon tile of a node (**NEP-2**) and at 16 px in the timeline, the transcript, the hop list and the state diff. It must stay recognisable at 16 px and distinguishable from every other icon without colour (Live Rails, P1-151: until then 24 px in a node).
- **ICO-3** An icon in a node must be drawn in `--ls-color-card` on its tile, which is `--ls-color-ink` when the node is lit or at rest and `--ls-color-dim` when it is dimmed. Anywhere else an icon must take the colour of the text beside it. An icon must never take a state colour (Live Rails, P1-151).
- **ICO-4** No icon may use a brand shape, a logo or a national currency symbol. The card network is a neutral hub with four spokes.
- **ICO-5** Each icon must ship as an SVG symbol with a `<title>` and the stable id `actor-<slug>`. The slugs are the 21 icon names of [`lesson-format.md`](lesson-format.md#fields).
- **ICO-6** An icon in a node is decorative, because the node's name is beside it: it must be hidden from assistive technology there. An icon used without a visible name must expose its title.

| Actor                | Slug                   | Default zone     |
| -------------------- | ---------------------- | ---------------- |
| Customer             | `customer`             | Customer         |
| Mobile app           | `mobile-app`           | Customer         |
| Third-party provider | `third-party-provider` | Customer         |
| Merchant device      | `merchant-device`      | Customer         |
| API gateway          | `api-gateway`          | Edge             |
| Payments service     | `payments-service`     | Services         |
| Ledger               | `ledger`               | Services or Data |
| Fraud engine         | `fraud-engine`         | Services         |
| Clock or scheduler   | `scheduler`            | Services         |
| Worker               | `worker`               | Services         |
| Message broker       | `message-broker`       | Data             |
| Database             | `database`             | Data             |
| Cache                | `cache`                | Data             |
| HSM                  | `hsm`                  | Data             |
| Core banking system  | `core-banking`         | External parties |
| Card network         | `card-network`         | External parties |
| Regulator or audit   | `regulator`            | External parties |
| Rail switch          | `rail-switch`          | External parties |
| Settlement bank      | `settlement-bank`      | External parties |
| Acquirer             | `acquirer`             | External parties |
| Issuer               | `issuer`               | External parties |

The glyph idea for each actor is in the plan's table. The same sprite carries the state cue glyphs (tick, cross, hourglass, double-stroke back arrow, chevron, question mark) and the static money marks (key, seal, hold brackets, stamp ring).

- **ICO-7** A state cue glyph must be drawn at 12 px inside a chip and at 16 px elsewhere, with the same stroke rules as the actor icons. It takes its role's state colour, or `--ls-color-on-state` on a solid fill.

## Node, edge and packet grammar

Figures: [node](design-language/figures/node-sheet.svg), [state chips](design-language/figures/chip-sheet.svg), [edges](design-language/figures/edge-sheet.svg), [packets](design-language/figures/packet-sheet.svg). Each has a `-vault` twin.

### Node

- **NEP-1** A node must be a rounded rectangle of 272 by 64 scene px with `--ls-radius-node`, filled with `--ls-color-card` and outlined at `--ls-stroke-line` in `--ls-color-ink`, on the plate of **ID-24**. Its centre is the actor's `x` and `y`. At the smallest scene scale it is drawn 196 by 46 px.
- **NEP-2** A node must show, left to right: an icon tile of 30 px with `--ls-radius-tile`, filled `--ls-color-ink`, that holds the actor's icon at 18 px in `--ls-color-card`; then the actor's name, centred on the node's height. A node has no spine. At most one state chip hangs on its top edge (**NEP-7a**) (Live Rails, P1-151: until then a 4 px spine, the icon at 24 px and the chip under the name).
- **NEP-3** A node's state must be shown by its chip and by the line style of its outline (**PAL-15**). The outline stays `--ls-color-ink` (Live Rails, P1-151: until then the spine shows the state colour, or `--ls-color-muted` with no state).
- **NEP-4** An actor name must fit on one line inside the node at scene scale 0.72, in the node-name type role. That is about 20 characters. A name must never be cut or shortened with an ellipsis.
- **NEP-5** A node must show at most one chip. The node's size must not change when a chip appears, changes or disappears.
- **NEP-6** A crashed node (a `state` event to `crashed`) must show the Failed row of the state cue table and the chip `CRASHED`. It stays that way until a later `state` event.

### State chip

- **NEP-7** A chip must be one word in the chip type role, in a box 20 px high with `--ls-radius-chip` and 6 px of horizontal padding. A glyph, when the role has one, sits 4 px before the word.
- **NEP-7a** A node's chip must hang on the node's top edge: its right end 10 px inside the node's right side, and half of its 20 px height above the edge. It keeps a `--ls-color-card` fill under any outline-only form, so the node's outline never shows through it. A chip's reference must sit inside the node, under the name, at the right end of the name row. Its right end is 10 px inside the node's right side, in line with the chip (Live Rails, P1-151).
- **NEP-8** The chip word must be the state's slug in upper case with hyphens shown as spaces, for example `IN PROGRESS`. It must be 14 characters or fewer.
- **NEP-9** A chip must change by a crossfade of `--ls-motion-instant`. The old and new words must never be readable at the same time for longer than that.

### Store node

- **NEP-10** A store node must be a node 352 scene px wide whose box extends down to hold a mini table: a header row and at most four body rows, each 24 scene px high. Its icon tile is 24 px, and a 1 px rule in `--ls-color-ink` separates the name row from the table (Live Rails, P1-151, for the tile and the rule). An actor of the trace kind `store` is a store node in every run. An actor of the kind `queue` is a store node only in a run that gives it a row: with no row it is a plain node, because an empty table says nothing about a queue (#306).
- **NEP-11** A store node's height must be 96 + 24 × n scene px, where n (1 to 4) is the greatest number of rows the store holds at any point of the run. When the lesson names the columns (**K-7**), n also counts one line for the header of each table after the first. The height must not change during a run.
- **NEP-12** When a store holds more rows than fit, the table must show the most recent rows and a count of the hidden ones at the right of the node's name row, as `+3`, in the data type role and `--ls-color-muted`.
- **NEP-13** A table must show at most three columns. The header uses the zone-label type role; cells use the data type role. If the table can hold each column whole, no header and no cell may be cut: the key column and the last column get the width that they need. A cell value that still doesn't fit may be shortened with an ellipsis, and its full value must be in the transcript and in the row's accessible name.
- **NEP-14** A row must enter by rising 6 px while it fades in, over `--ls-motion-quick` with `--ls-ease-arrive`; in reduced motion it only fades (**A11Y-2**). A changed cell must crossfade over `--ls-motion-quick`. A voided row must be struck through with a 1 px line in its text colour and must stay visible. A T-account row must never be struck through (**MON-15**).
- **NEP-15** A row that the current step changed must show a 12 px glyph in the 16 px gutter at its left: a tick for an insert or update, a back arrow for a reversal, a cross for a void. One exception (**K-25**): while a row's `status` is `unknown`, the gutter shows the 12 px question mark in Muted in place of the tick, and keeps it on later steps until the status changes. A second exception (**K-29**): a row with a `resolution` keeps the hourglass while it is `open`, and the tick after it is `cleared`. A third exception (**K-30**): a row with the status `needs-repair` keeps the hourglass. A fourth exception (**K-31**): a row with the value `failed` or `wrong` keeps the cross.
- **NEP-15a** **Touched rows.** A row that the current step inserted or updated must also take a `--ls-color-mark` fill across the table's width, faded in over `--ls-motion-quick`, for that step only. It clears when the next step begins. The fill is never the only sign: the gutter glyph of **NEP-15** stays, and in Vault, where the mark is 1.38:1 on the card, the glyph is what carries the row (**PAL-19**) (Live Rails, P1-151).

### Rail (edge)

An edge of the lesson is drawn as a rail: a bed with a line on it. "Edge" stays the word of the lesson format and of the routing rule.

| Lesson style  | Line                                  | Token             |
| ------------- | ------------------------------------- | ----------------- |
| `sync`        | Solid                                 | none              |
| `async`       | Dashed, 6 px on, 4 px off             | `--ls-dash-async` |
| `replication` | Double: two parallel lines 3 px apart | `--ls-gap-double` |

- **NEP-16** A rail must be drawn as a bed and a line. The bed is a solid stroke 7 px wide (`--ls-stroke-bed`) in `--ls-color-rule`, with round caps, along the route. The line on it is drawn at `--ls-stroke-line` (each line of a double at `--ls-stroke-hair`), in `--ls-color-muted` when idle, and its style must follow this table. The channel style applies to the line and never to the bed. The specification drew the idle line in the `zone-rule` value; that is 2.69:1 on the bed, so Muted stays (4.60:1) (Live Rails, P1-151, for the bed).
- **NEP-17** An edge must be routed with horizontal and vertical segments only, joined by corners of `--ls-radius-edge`. It must have at most two bends.
- **NEP-18** The route must be computed this way, so that every renderer draws the same scene. Let dx and dy be the distances between the two node centres.
  1. If |dy| is 48 scene px or more, the edge leaves and enters through the facing horizontal sides (top or bottom). Otherwise it uses the facing vertical sides (left or right).
  2. A port is the midpoint of its side. When two edges join the same pair of nodes, in either direction, the edge declared first in the lesson's `edges` list is shifted 8 scene px towards the top or left, and the other 8 scene px towards the bottom or right.
  3. If the two ports are in line, the route is straight. Otherwise it has two bends. Between top and bottom ports, both bends are 16 scene px above the lower of the two ports, which keeps the route clear of the zone rule. Between left and right ports, both bends are at the midpoint between the ports, rounded down to the grid.
     **3a. A bent pair** (P1-256). A pair of edges, one each way, may have one bend when no straight place exists. That is so when both nodes also have a straight pair with one more node: in one line, the outer pair would go through the middle node. The route then goes from the side of the upper node to the top of the lower node. The edge declared first goes around the other one: it is 8 scene px above the centre of the upper node, and 8 scene px past the centre of the lower one. The second edge is 8 scene px on the inner side of each. So the two rails are 16 scene px apart all along. The centre of the lower node must be 96 scene px or more past the side of the upper node, because a slip rests there. Its top must be 48 scene px or more below the centre of the upper node. No other rail may use the same line.
     **3b. A side entry** (P1-290). A single edge can end at a store whose top port has a pair. Between top and bottom ports, it would end between the two rails of the pair, and it could go through the chip of the store. So it enters the side. The edge goes down from the bottom port of the upper box, with one bend, into the facing side of the store. It ends 24 scene px below the top of the store. The rule applies when all of this is true: the edge has no return edge; a pair from a box that is 48 scene px or more higher (centre to centre) ends at the store; the top of the store is 48 scene px or more below the bottom of the upper box; the centre of the upper box is 24 scene px or more past the facing side of the store. If not, rule 3 applies.
  4. The corner radius is `--ls-radius-edge`, or half the length of the segment between the two bends when that is smaller: r = min(8, |dx| / 2) between top and bottom ports, and r = min(8, |dy| / 2) between left and right ports. A bent pair and a side entry use `--ls-radius-edge`.
  5. Edges that leave or enter the same port share their first or last segment.
- **NEP-19** A rail must not pass through a node, a chip or a zone label. An author who sees this must move the nodes: the renderer does not route around obstacles. P1-151 checks every published lesson against the right-aligned zone label of **ID-12** and the hanging chip of **NEP-7a** before it merges.
- **NEP-20** A rail must end in one filled arrowhead, 8 px long and 9 px wide, at its `to` end, in the colour of its line. A double rail has one arrowhead. An arrowhead must be drawn as a path, not as an SVG marker, so that it follows the state colour (Live Rails, P1-151: until then 6 px wide).
- **NEP-21** Where two edges cross, both lines must be drawn straight through. No bridge or gap is drawn.
- **NEP-22** **Lit rail.** From the `send` of a message until the next step begins, its rail must be lit. It stays lit while the player rests or is paused at the end of the step, and it goes back to idle when the next step begins or when the learner seeks or restarts. The lit rail is a line of `--ls-stroke-lit` (3 px) in the message's state colour, in the rail's own channel style (**PAL-16**; on a double rail, each of the two lines at `--ls-stroke-line`), drawn over the idle line from the `from` end as far as the message has come. That is the whole route after a `receive`, and half of it while the packet rests at the midpoint (**MOT-15**) or after a `drop` there. A dropped rail keeps its half in `--ls-color-failed`. In a still frame and in reduced motion the lit part is shown at once and carries static chevrons: three 6 px chevrons, 16 px apart, centred on the lit part and pointing to the `to` end. A packet that rests on the route is drawn over the chevrons (**ID-4**) and may cover them; the chevrons must not be moved aside for it (R23) (Live Rails, P1-151 for the lit line as a still, P1-148 for its motion. Until P1-151 merges the lit edge is the 1.5 px line in the state colour with the static chevrons).
- **NEP-22a** **Rail fill and flow dashes** (Live Rails, P1-148; this replaces the travelling chevrons that P1-141 specified and nobody built). In compare mode the lit line shows at once, with no fill motion and no dashes. In full motion the lit line must be revealed from the `from` end in step with the packet: each straight segment of the route is scaled along its own axis by `transform`, in route order, over the packet's travel time and with its easing, and a corner appears with the segment after it. No static chevrons are drawn in full motion. While the packet travels on a `sync` rail and the transport is playing, **flow dashes** must run on the lit line: gaps 5 px long every 16 px, in `--ls-color-canvas`, on straight segments of 24 px or more that are at least one third of the route's length (a shorter segment has no dashes, so two packets stay inside the 12 elements of **MOT-13**), moved along the segment by one 16 px period per `--ls-motion-settle`, linear, inside a `clipPath`. This is a `transform` on a line, never an animated dash offset (**MOT-8**). The dashes are the one loop allowed inside a lesson scene (**MOT-7a**): they exist only while that packet is travelling, they are removed when it is absorbed, dropped or comes to rest, and they pause with the transport. An `async` or `replication` rail has no flow dashes, so its own line style stays readable. Every animated element counts toward **MOT-13**.

### Packet

| Kind     | Shape                                                  | Chosen when                                             |
| -------- | ------------------------------------------------------ | ------------------------------------------------------- |
| Request  | Pill                                                   | A message on a `sync` edge that is not a response       |
| Response | Notched pill: a 4 px V notch cut into the trailing end | A message on a `sync` edge that answers an open request |
| Event    | Hexagon: both ends pointed, 4 px deep                  | A message on an `async` or `replication` edge           |

- **NEP-23** A packet (a **slip**) must be 22 px high with fully rounded ends (`--ls-radius-pill`). It holds its role's glyph at 12 px (**PAL-15**; the chevron for a message in flight), a gap of 4 px, and its label, both in the label's colour. Its width must be 28 px plus 8 px for each label character: 44 px for two characters, 52 for three and 60 for four. The chevron must point to the slip's leading end, so it is mirrored when the slip travels to the left. On a vertical rail the slip keeps its left-to-right form. The chevron shows the direction only: the notch of **NEP-26** marks a reply (Live Rails, P1-151: until then 16 px high, 12 px plus 8 px a character, and no glyph).
- **NEP-24** A packet label must be two to four characters in the chip type role. It is made from the message's `op` this way: an `op` of four characters or fewer without a hyphen is shown in upper case (`pay` gives `PAY`). Any other `op` gives the first letter of each hyphen-separated part, at most four (`get-balance` gives `GB`). If that is one letter, the label is the first three letters of the `op` (`balance` gives `BAL`).
- **NEP-25** Two different `op` values in one lesson must not give the same label. The lesson author must rename one.
- **NEP-26** A packet's shape must follow the table above. [`kind-to-visual.md`](design-language/kind-to-visual.md#which-shape-a-message-gets) defines "answers an open request".
- **NEP-27** A packet must travel along its edge's route, centred on the line, without rotating. Its label must stay upright and readable for the whole journey.
- **NEP-28** A duplicate message must be drawn as a ghost packet for its whole life: no fill, a `--ls-dash-ghost` outline in `--ls-color-ghost`, and its label in `--ls-color-muted`. A rail that only ghost messages light must take `--ls-color-muted` for its lit line, because `--ls-color-ghost` is under 3:1 on the rail's bed.

### Direction and order

- **NEP-29** Direction must be shown twice: by the arrowhead and by the packet's motion. In reduced motion, the packet's motion is replaced by an order badge (**A11Y-3**).
- **NEP-30** An order badge must be a sequence stamp (**MON-9**) placed at the `from` end of the edge, 8 px outside the node.

### Latency badge

- **NEP-34** After a `receive`, a badge beside the midpoint of the rail must show the time the hop took, as "30 ms": the `t` of the `receive` minus the `t` of the `send`. It is a box 20 px high with `--ls-radius-chip`, a `--ls-color-card` fill, a 1 px solid outline and its text in the data type role, both in the state colour of the lit line. After a `drop` the badge shows the cross glyph and the word "lost", in `--ls-color-failed`, with a `--ls-dash-broken` outline; it is the cross badge of the state cue table. The badge sits 14 px from the line at the midpoint of the rail, on the left of or above a request and on the right of or below a reply, never under a packet (**A11Y-33**). On a bent pair (**NEP-18** rule 3a) the badge is on the outer side of its own rail. A rail shorter than 96 px draws no badge, and the hop list carries the number (**LSN-8**). A badge appears with a fade of `--ls-motion-instant`, clears when the next step begins, and is silent: the transcript already gives both times (Live Rails, P1-148).

### Scale limit

- **NEP-31** A scene must have at most 9 nodes and 12 edges. A larger system must be taught by a sub-scene. The Design Lab (P5-07) is the one exception, under its own specification.
- **NEP-32** At most four packets may be visible at once in a scene, and at most two may travel at once.
- **NEP-33** Every node box must lie wholly inside the scene. For a node, 136 ≤ x ≤ 1064 and 32 ≤ y ≤ 640. For a store node of height h, 176 ≤ x ≤ 1024 and h / 2 ≤ y ≤ 672 − h / 2.

## Money-specific glyphs

Figure: [money glyphs](design-language/figures/money-glyphs-sheet.svg). These eight glyphs are how the language shows money. They are the reason a ledger engineer can read a scene without the prose.

| Glyph               | Form                                          | Use                                          |
| ------------------- | --------------------------------------------- | -------------------------------------------- |
| Amount tag          | Mono pill: `120.00 EUR`                       | Travels on a packet that moves money         |
| Idempotency key tag | Key mark, pattern swatch, short hash `k:7f3a` | Attached to a packet or shown in a store row |
| T-account           | Three-column table: account, `Dr`, `Cr`       | Inside ledger nodes                          |
| Balance meter       | A number with a thin bar under it             | Account rows and nodes                       |
| Hold marker         | Bracketed amount: `[120.00 EUR]`              | Funds authorised but not captured            |
| Sequence stamp      | Pill with a number                            | Order in logs, outbox rows, saga steps       |
| Version stamp       | `v12`                                         | Optimistic locking, replication lag          |
| Seal                | Chain-link mark                               | Rows covered by a tamper-evident audit chain |

### Amount tag

- **MON-1** An amount tag must be a box 20 px high (`--ls-size-chip`) with `--ls-radius-chip`, a 1 px outline in `--ls-color-ink`, a `--ls-color-card` fill and the amount in the data type role. It must follow the amount rules **TYP-10** to **TYP-13** (Live Rails, P1-151: until then a pill 16 px high).
- **MON-2** Tags must travel with their packet, 4 px apart, the amount tag first and then the key tag. On a route through top and bottom ports they form a row to the right of the packet. On a route through side ports they form a stack below it, centred on the packet. The arrangement must not change during a journey. A packet whose message has an `amount` must carry the tag; no other packet may.
- **MON-3** An amount tag must never take a state colour. The amount is the same money whether the message succeeds or fails.

### Idempotency key tag

- **MON-4** A key tag must be a box like the amount tag (**MON-1**) that shows, left to right: the key mark at 12 px, a pattern swatch of 12 by 12 px, and `k:` plus the last four characters of the key, in the data type role.
- **MON-5** Every appearance of one key in a scene must show the same swatch pattern. Different keys must show different patterns. The patterns are hue-neutral, drawn in `--ls-color-ink`: diagonal lines, dots, horizontal lines and a cross-hatch, assigned in the order the keys first appear. Each pattern in use must also have a twin drawn in `--ls-color-dim`, for dimmed key tags, because the content of an SVG pattern can't take its colour from the element that uses it.
- **MON-6** A scene must show at most four distinct keys. The pattern must never sit behind the hash text.

### T-account

- **MON-7** A T-account must be a store table with the columns account, `Dr` and `Cr`, in that order. A 1 px vertical rule in `--ls-color-ink` separates `Dr` from `Cr`, and a 1 px rule under the header completes the T. The widest amount of the shown legs can take width from the account column. When that column cannot then hold the longest account name whole, the table switches to journal form instead. An amount that needs more than half the table (more than 15 code points at scale 0.72, 22 at scale 1) always has this result. Journal form is: one line per leg, a narrow `Dr` or `Cr` side label, then the account, then one right-aligned amount column across the rest of the table, under the headers ACCOUNT and AMOUNT. The row height stays the same. Journal form holds an amount of up to 28 code points at 0.72 and 42 at 1. Amounts are never written in compact units, and the currency code never wraps to a second line (see R22).
- **MON-8** A debit amount must appear only in the `Dr` column and a credit amount only in the `Cr` column. Both sides use the same colour. In journal form (**MON-7**) there is one amount column, so the leg's `Dr` or `Cr` side label carries its side instead.
- **MON-15** The legs of one journal entry must be drawn one at a time, in `seq` order, `--ls-motion-gap` apart. This stagger is visual only. In the trace the legs stay in one `concurrent` group, the player must not reorder them, and the timeline keeps their bracket (**MOT-5**). A model emits the `Dr` leg first.
- **MON-16** A reversal of a posted entry must be drawn as a new entry with the sides swapped, with the back-arrow glyph in the gutter of each of its rows. The original entry must never be struck through, changed or removed, because a posted entry is immutable. An entry is a reversal when one earlier entry has the same number of legs, and each leg has the same `transfer`, account and amount on the opposite side. One leg that matches is not enough: a transfer through a clearing account debits what it credited. The rule applies to the whole entry, so its first leg never shows a different glyph. A negative (storno) posting keeps its column and carries a minus sign.

A journal entry is atomic. A model evaluates "debits equal credits" only after the last leg of an entry, so the invariant bar never shows an imbalance between two legs.

### Balance meter, hold marker and stamps

- **MON-9** A sequence stamp must be a number in the data type role inside a pill with a 1 px outline. The pill is 16 px high (`--ls-size-stamp`) with fully rounded ends. It is 16 px wide for one character and 8 px wider for each further character: 24 px for two, 32 px for three. Numbers above 99 are written `99+`. The attempt number of a resend is this stamp, as before; the specification's 18 px stamp inside the slip is not used.
- **MON-10** A balance meter must be an amount with a bar 2 px high under it. The bar's filled length is the balance as a share of the greatest balance that account reaches in the run. A balance meter must never be a dial, gauge or pie.
- **MON-11** A new balance must replace the old one by a crossfade of `--ls-motion-quick`. The digits must never count up or down, and the bar must change in one step at the midpoint of the crossfade.
- **MON-12** A hold marker must be the amount in square brackets, in the data type role: `[120.00 EUR]`. A held amount must never be added into the available balance shown beside it: the available balance is the ledger balance minus the holds. A balance meter's label must say which of the two it shows.
- **MON-13** A version stamp must be `v` and the integer, in the data type role, with no box.
- **MON-14** A seal must be the chain-link mark at 12 px in the row gutter of every row the audit chain covers. A row whose chain check fails must show the cross glyph in `--ls-color-failed` in place of the seal.

## The invariant bar

Figure: [invariant bar](design-language/figures/invariant-bar-sheet.svg). The bar is the signature element. It states, in money, whether the design kept its promise. In Live Rails it is the **invariant strip**: the first part of the stage card (**LSN-3**).

- **INV-1** The invariant bar must sit directly above the scene, as the top part of the stage card, and must be as wide as the scene. It is page content, not part of the scene, so it never scales, crops or moves with the camera.
- **INV-2** The bar must show one row for each of the lesson's one to four invariants, in the order the lesson declares them, one under the other, separated by 1 px rules in `--ls-color-rule`. At 1000 px and wider, a lesson with exactly two invariants shows its two rows side by side, each with its gauge under its value line. In compare mode the rows are always one under the other. A row is the "cell" of the rules below (Live Rails, P1-152: until then the cells share the width at 768 px and wider).
- **INV-3** A row must show, left to right: a 24 px icon (**INV-4**), the invariant's label in the node-name type role with its value line under it (**INV-11**), and the gauge of **INV-12** at the right. A row is at least 44 px high. For a quantity invariant (trace 1.1) the value is the count with its unit, never a currency: "45 ms". When the invariant has an at-most bound (trace 1.2) the value is read against the bound: "110 of 500 ms".
- **INV-4** A cell must be in exactly one of these states:

| State    | When                                          | Icon                                                                     | Word            |
| -------- | --------------------------------------------- | ------------------------------------------------------------------------ | --------------- |
| Unknown  | Before the first `invariant` event for its id | A dash in a ring with a 1 px solid outline, both `--ls-color-muted`      | Not checked yet |
| Holds    | The latest event has `status` `holds`         | A tick in `--ls-color-on-state` on a disc filled `--ls-color-committed`  | Holds           |
| Violated | The latest event has `status` `violated`      | A cross in a ring with a 1.5 px broken outline, both `--ls-color-failed` | Violated        |

- **INV-4a** (specified, not drawn yet) A cell may later take a fourth state, Outcome unknown, for an invariant that cannot be judged because the outcome of an action is unknown (**K-25**). It shows the question-mark glyph at 16 px, a 1 px long-dash-short outline (`--ls-dash-unknown`), the words "Outcome unknown" in place of the measured value, and `--ls-color-muted`. It is told apart from the first state, Unknown, whose word is "Not checked yet": that cell was never checked, and this one was checked and cannot be judged. It crossfades like every state (**INV-7**), is announced once through the polite live region, and never raises a flag on the timeline. The trace contract has no status for it today (`status` is `holds` exactly when the discrepancy is zero), so the bar does not draw it until the contract names a source. Recorded for batch 11 with the bar's labels (#164).
- **INV-4b** The state of a row is carried by its icon's shape and by its word, never by colour alone. The row itself has no outline of its own: the stage card has one outline (**LSN-3**). The specification's hourglass for "before the first check" is not used, because the hourglass is the Waiting role's glyph; the dash stays (Live Rails, P1-152: until then each cell has the outline of its state).
- **INV-5** A violated cell must show the discrepancy as money, on a second line, in this form: the label, the word "violated", the measured amount, the expected amount and the signed difference. For example: "Customer charged exactly once: violated. 240.00 EUR, expected 120.00 EUR (+120.00 EUR)." For a quantity the amounts are counts with their unit and never money, and each amount stays whole when the line wraps. With an at-most bound the violated line says the measured amount passed the limit, in place of the expected amount and the signed difference, whatever the amount: "Reply in budget: violated. Past the 500 ms limit (501 ms measured)." It never reads "N of M" or "over by" (those are for a cell that holds: "110 of 500 ms"). This replaces "the violated line gives the overrun" for at-most until contract 1.3 (#229) can tell a late reply from one still awaited (wave 2 ruling 1). Without a bound it keeps the form above: "Answer latency: violated. 45 ms, expected 0 ms (+45 ms)." A count is a decimal string and is never held as a number. The state diff and the transcript use the same text. (Live Rails, P1-152: the row shows its label once (**INV-3**), and its value line is the text of **INV-11**, not this sentence. The live region, the state diff and the transcript keep this sentence whole. Until P1-152 merges the cell shows this sentence on its second line.)
- **INV-6** A cell that holds after an earlier violation in the same run must add, in `--ls-color-muted`, the note "Violated earlier, at step n", which links to that step. The note is not built yet: in every published trace, no invariant holds after a violation. A lesson with such a trace must build it first.
- **INV-7** A cell must change state by a crossfade of `--ls-motion-instant`. It must not shake, flash, pulse or grow.
- **INV-8** A change to violated must be announced once through the assertive live region, with the sentence of **INV-5**; for an at-most bound that sentence reads "Past the 500 ms limit (501 ms measured)." and never gives "N of M" or an overrun (until contract 1.3, #229). A repeat of the same status must not be announced.
- **INV-9** Each change to violated must add a flag to the timeline (**TL-6**).
- **INV-10** In compare mode each design must have its own bar above its own scene, with the same invariants in the same order.
- **INV-11** The value line of a row must be in the amount type role and must begin with the row's word. Unknown: "Not checked yet". Holds: the word, a middle dot, the measured value and the expected value, as "Holds · 120.00 EUR, expected 120.00 EUR"; with an at-most bound, "Holds · 110 of 500 ms". Violated: the word, a middle dot, then the amounts of **INV-5**, without the label, as "Violated · 240.00 EUR, expected 120.00 EUR (+120.00 EUR)"; with an at-most bound, "Violated · past the 500 ms limit (501 ms measured)". The value line never repeats the label, because **INV-3** shows it on the line above. The live region does not read the value line: it says the sentence of **INV-5**, whole, with the label (**INV-8**). The line holds only values of the trace: no verb such as "charged" is added, because the label already says what is measured (Live Rails, P1-152).
- **INV-12** **Gauge.** A row whose invariant has an expected value or bound greater than zero at any check of the run must show a gauge for the whole run: a track 240 px wide and 6 px high with a fixed mark at its half. So the row does not change its form when the first money moves. Three labels sit over the track: "0" at its start, the label of the mark at its half, and "2×" at its end. The label of the mark is "expected", or "limit" for an at-most bound. The first half fills in `--ls-color-committed` to min(measured, expected) / expected of its length. A measured value above the expected one fills the second half to min(measured − expected, expected) / expected of its length, in `--ls-color-failed` with a 45 degree hatch drawn as an SVG pattern. The fills change by a `transform` scale over `--ls-motion-settle` with `--ls-ease-travel`, and by a cut in reduced motion. Before the first check, and while the expected value is zero, the track is empty. An invariant that no check of the run reads against a value above zero has no gauge. Where two rows stand side by side (**INV-2**) the labels sit on the track's own line: "0", the track, then "2× expected" or "2× limit", and the track may be narrower than 240 px. Below 640 px the gauge goes under the value line at the row's width (Live Rails, P1-152). In compare mode from 1240 to 1599 px the track is 160 px wide (**CMP-12**).
- **INV-13** The gauge must be hidden from assistive technology (`aria-hidden="true"`) and must never be the only place a fact appears: the value line carries the whole meaning. A gauge is a straight bar and never a dial (**MON-10**).

## Motion principles

### Tokens

| Token                                              | Duration      | Use                                                      |
| -------------------------------------------------- | ------------- | -------------------------------------------------------- |
| `--ls-motion-instant`                              | 120 ms        | Chip changes, ticks, focus rings, invariant cells        |
| `--ls-motion-quick`                                | 240 ms        | Row inserts, value changes, highlights, card changes     |
| `--ls-motion-travel-min`, `--ls-motion-travel-max` | 320 to 900 ms | A packet crossing one edge                               |
| `--ls-motion-settle`                               | 480 ms        | A layout change between steps, a pan of the focal region |
| `--ls-motion-scene`                                | 720 ms        | Entering or leaving compare mode, zooming to a sub-scene |
| `--ls-motion-gap`                                  | 80 ms         | The pause between a cause and its effect                 |
| `--ls-motion-loop`                                 | 6000 ms       | One turn of a lesson preview on the home page (P1-149)   |

| Easing token       | Curve                          | Use                                         |
| ------------------ | ------------------------------ | ------------------------------------------- |
| `--ls-ease-travel` | `cubic-bezier(0.4, 0, 0.2, 1)` | Packet travel, pans, layout changes         |
| `--ls-ease-arrive` | `cubic-bezier(0, 0, 0.2, 1)`   | Elements that enter                         |
| `--ls-ease-stop`   | `cubic-bezier(0.4, 0, 1, 1)`   | A packet that is dropped: it stops at speed |
| `--ls-ease-fade`   | `linear`                       | Every opacity crossfade                     |

- **MOT-1** A motion must use one duration token and one easing token. No other duration or curve may appear in code.
- **MOT-2** A packet's travel time must be 320 ms plus twice the message's simulated latency in milliseconds, clamped to 900 ms. The latency is the `t` of the matching `receive` or `drop` minus the `t` of the `send`.

### Rules

- **MOT-3** **Causality first.** An effect must start only after its cause has ended and `--ls-motion-gap` has passed. Nothing may move without a cause that is visible on screen.
- **MOT-4** **One focal motion.** Only one packet may travel at a time, unless the trace marks events as concurrent (**MOT-5**). Everything that is not lit is dimmed (**PAL-11**).
- **MOT-5** **Parallelism is explicit.** Events that share a `concurrent` group must start together and must be joined by a bracket on the timeline (**TL-7**). Nothing else may run in parallel. There is one exception: a group of `post-entry` events is drawn one leg at a time (**MON-15**), and keeps its bracket.
- **MOT-6** **Arrivals ease out; failures stop.** A dropped packet must stop with `--ls-ease-stop` at the midpoint of its route. A failure must never bounce, shake, flash or overshoot. The one drop mark of **MOT-17** is none of these: it is a single ring that plays once.
- **MOT-7** **No decoration.** There must be no idle loop, parallax, particle, glow, pulse or looping animation. A paused or finished scene must be perfectly still, with no timer and no animation frame running.
- **MOT-7a** (Live Rails, P1-148 and P1-139; it replaces the first sentence of **MOT-7** and keeps the second word for word) Inside a lesson scene there must be no motion without a cause in the trace, and none that outlasts its step. There must be no parallax, particle, glow or pulse anywhere in the product. A looping animation is allowed in exactly three places: (a) the flow dashes of **NEP-22a**, only while a packet travels on that rail and the transport plays; (b) the trace loop of the home hero (**HOME-4**); (c) the lesson previews of the home page (**HOME-9**). The hero and the previews have a visible Pause control (**HOME-5**). Nothing else loops: the brand mark moves once (**HOME-11**). A paused or finished scene must be perfectly still, with no timer and no animation frame running: an accent pauses with the clock, and a finished step leaves no ring in the document.
- **MOT-8** **Transform and opacity only.** An animation must change only `transform` and `opacity`. Layout properties, colours, stroke dashes and sizes must never be animated.
- **MOT-9** **No timers for numbers.** A number must change by replacing its text with an opacity crossfade, driven by the Web Animations API. No number may count.
- **MOT-10** Nothing may flash more than three times in any one second.
- **MOT-11** **Speed.** The speeds are 0.5x, 1x and 2x. A speed must scale every duration and the gap by the same factor, through the playback rate. Token values are the 1x values. The home hero is not a transport and has one fixed rate of its own (**HOME-4**).
- **MOT-12** **Step by step is the default.** A lesson must open paused on its first step. Continuous play must start only on the learner's action, and must be pausable at any moment with one key or one tap. The home hero is the one player that starts by itself (**HOME-4**), and never in reduced motion.
- **MOT-13** A scene must animate at most 12 elements at once.
- **MOT-14** Every motion must have the reduced-motion equivalent that [Reduced motion](#reduced-motion) gives it.
- **MOT-15** A packet whose `receive` or `drop` belongs to a later step must travel to the midpoint of its route in the step of its `send`, and must rest there until that later step. Each half of the journey takes half of the travel time of **MOT-2**. When another packet already rests on that rail, the later one rests behind it, 4 px clear of it and its tags. It keeps that place until it leaves (#303).

#### Motion accents (Live Rails, P1-148)

ADR-009 point 3 lets motion accent a cause, and ADR-010 point 1 sets where a loop is allowed. An accent adds no information: the chip, the row, the badge and the transcript already say what happened.

- **MOT-16** **Arrival.** When a packet is received, two things must happen at the port where it is absorbed. The slip fades over `--ls-motion-instant`. One ring plays: a circle with a `--ls-stroke-line` outline and no fill, in the state colour of the lit rail, growing from 16 px to 42 px across while its opacity goes from 1 to 0, over `--ls-motion-settle` with `--ls-ease-arrive`. The ring plays once, starts with the absorption and is removed when it ends. A ghost packet and a packet that comes to rest at a midpoint (**MOT-15**) get no ring. No ring plays on a page without the accent script (**PERF-8**) or in compare mode; there the latency badge marks the arrival.
- **MOT-17** **Drop mark.** When a packet is dropped, it stops at the midpoint with `--ls-ease-stop`, takes its failed form (card fill, broken outline in `--ls-color-failed`, cross) and stays there for the step. One ring must play around it at the point where it stopped, with the geometry and timing of **MOT-16**, in `--ls-color-failed`. It plays once. The dropped packet itself must not move, grow, shake or change opacity with it (**MOT-6**).
- **MOT-18** An accent must start from one trace event (`send`, `receive` or `drop`) or travel with one packet, and must end inside the step that started it. It must animate `transform` and `opacity` only (**MOT-8**), and each animated element counts toward the 12 of **MOT-13**. It must not start in the scene's commit frame. It must not move the start or change the length of any other motion: the effect of an arrival still waits for `--ls-motion-gap` after the arrival, not after the ring (**MOT-3**). A ring is not a focal motion (**MOT-4**) and adds no state colour to the count of **PAL-8**, because it takes the colour of the element it marks. An accent is never the only sign of an arrival or a failure (**PAL-1**, **A11Y-5**).
- **MOT-19** **Node bump.** Not built. A node must not scale when it receives a packet: the bump was the first accent to drop, and P1-148 dropped it for the toy frame row. `NODE_BUMP_SCALE` stays reserved. The flow dashes are now the first accent a build drops if a frame row gets worse.
- **MOT-20** Every animation must be created through the player's Web Animations driver or by a rule of an external stylesheet. A value that script computes, such as a gauge fill or a meter bar, is held in the SVG `transform` attribute. `Element.animate` plays only the change from the old value to the new one, with no `fill`, so nothing animates at rest. A meter bar (**LSN-9**) is the exception: its attribute changes and nothing plays. In reduced motion the attribute changes and nothing plays. The value is never set through a `style` attribute or a script-set style (**PERF-5**).

#### Honesty of ambient motion (Live Rails)

- **MOT-21** Inside a lesson scene nothing may move unless a trace event of the current step caused it. Flow dashes exist only on a rail that holds a travelling packet.
- **MOT-22** Ambient motion outside a scene (the brand mark, section reveals, card lifts, button presses) must never use a state colour, the shape of a slip, or a rail drawn between two actors.
- **MOT-23** The home hero and a lesson preview must play real events of a real trace of the lesson they name, in trace order, and must show the amount that the trace carries.
- **MOT-24** The reduced form of every row of the [motion table](#motion-table) must show the same facts as the moving form (**A11Y-5**).

#### Motion table

Every motion of the product is one row here. Durations are the tokens. "Reduced" applies under `prefers-reduced-motion: reduce` and under the player's "Reduce motion" setting.

| #   | Trigger                         | What moves                                  | Property           | Duration, easing                             | Reduced form                                                  | Rule                    |
| --- | ------------------------------- | ------------------------------------------- | ------------------ | -------------------------------------------- | ------------------------------------------------------------- | ----------------------- |
| M1  | `send`                          | Slip along the rail                         | transform          | **MOT-2**, travel                            | Slip at rest at its end point (**A11Y-33**); order badge      | **NEP-27**              |
| M2  | `send`                          | Rail fill                                   | transform (scale)  | With M1                                      | Lit part shown at once, with three static chevrons            | **NEP-22a**             |
| M3  | Packet on a rail, playing       | Flow dashes                                 | transform, loop    | One period per settle, linear, until M1 ends | None; the static chevrons                                     | **NEP-22a**             |
| M4  | `receive`                       | Slip fade; ring at the port                 | opacity, transform | instant; settle, arrive                      | None; the chip, the row and the badge appear                  | **MOT-16**, **MOT-19**  |
| M5  | `receive`                       | Latency badge                               | opacity            | instant                                      | Shown at once                                                 | **NEP-34**              |
| M6  | `drop`                          | Slip stops; failed ring; "lost" badge       | transform, opacity | Half of M1, stop; settle, arrive; instant    | Failed slip at the midpoint, with the badge                   | **MOT-17**              |
| M7  | `row-insert`, `post-entry`      | Row rises 6 px and fades in; mark fill      | transform, opacity | quick, arrive                                | Row and mark fade in 120 ms, no rise                          | **NEP-14**, **NEP-15a** |
| M8  | `row-update`                    | Cell crossfade; mark fill                   | opacity            | quick, fade                                  | A crossfade of 120 ms                                         | **NEP-14**              |
| M9  | `state`, `timeout`              | Chip                                        | opacity            | instant, fade                                | Unchanged                                                     | **NEP-9**               |
| M10 | Step begins; in-step target     | Camera                                      | transform          | settle, travel                               | 864 px and wider: no move. Narrower: a cut                    | **CAM-7**, **CAM-14**   |
| M11 | Step changes                    | Step-card content fades and rises 8 px      | opacity, transform | quick, arrive                                | A crossfade of 120 ms, no rise                                | **CARD-5**              |
| M12 | Step changes                    | Route: current stop grows, done stops fill  | transform, opacity | quick                                        | A cut                                                         | **LSN-5**               |
| M13 | `invariant`                     | Gauge fill                                  | transform (scale)  | settle, travel                               | A cut                                                         | **INV-12**              |
| M14 | Hop recorded                    | Hop row fades in and drops 6 px             | opacity, transform | quick, arrive                                | A crossfade of 120 ms, no drop                                | **LSN-8**               |
| M15 | App screen changes              | Phone content fades and rises 8 px          | opacity, transform | quick, arrive                                | A crossfade of 120 ms, no rise                                | **PANE-11**             |
| M16 | Pointer on a button; press      | Lift 1 px; press down onto its 3 px plate   | transform          | instant                                      | No transform                                                  | **HOME-10**             |
| M17 | Pointer or focus on lesson card | Lift 4 px, plate to ink; preview runs       | transform          | quick                                        | No lift; the preview stays still                              | **HOME-10**             |
| M18 | Section enters view             | Rise 16 px and fade, 80 ms apart            | transform, opacity | settle, arrive                               | Shown at once                                                 | **HOME-12**             |
| M19 | Home hero                       | Trace loop: rows M1 to M9                   | As those rows      | A loop with a Pause control                  | No autoplay: the last chunk's still, and a "Next step" button | **HOME-4**, **HOME-6**  |
| M20 | Page navigation                 | Cross-document view transition: a root fade | opacity            | quick                                        | None                                                          | **HOME-13**             |
| M21 | Page load                       | The dot of the brand mark crosses once      | transform          | scene, travel                                | Still                                                         | **HOME-11**             |
| M22 | An option is chosen             | The disc of the radio                       | transform (scale)  | instant, arrive                              | Shown at once                                                 | **PRD-16**              |
| M23 | Card on the path enters view    | Line grows to next card; stop grows         | transform (scale)  | scene, travel; the stop: quick, arrive       | Shown at once                                                 | **HOME-14**             |

- **MOT-25** A motion that is not a row of this table must not ship. A new motion enters by a change to this table, with its reduced form.

## Timeline track

The timeline is the evidence view: what happened, to which actor, at what simulated time. In Live Rails it is not part of the default lesson view (**TL-15**); the rules below bind it wherever it is shown.

- **TL-1** The timeline, when it is shown, must sit below the bench (**LSN-2**), at the full width of the shell. It has one lane per actor, in the order the scene declares the actors, on one shared axis of simulated milliseconds.
- **TL-2** A lane must be 24 px high. Its label is the actor's 16 px icon and name in the control type role, in a gutter at the left. Axis ticks use the data type role in `--ls-color-muted`.
- **TL-3** A message must be a bar 12 px high with `--ls-radius-bar`, on the sender's lane, from the `t` of its `send` to the `t` of its `receive`, `drop` or `timeout`. A bar is at least 8 px wide.
- **TL-4** A bar must be outline-only in `--ls-color-in-flight` while the playhead is inside it. After that it must show its outcome as the timeline-bar column of the state cue table says, with a 12 px glyph: delivered is Committed, dropped is Failed, timed out is Waiting, a duplicate is Ghost, a reversal is Compensating. When a bar is narrower than 16 px, its glyph must sit 4 px after the bar's right end instead of inside it, so that two solid bars never differ by colour alone.
- **TL-5** A money event (`post-entry`, or a `row-insert` or `row-update` that carries money) must be a diamond of 12 px on the lane of the store that changed, outlined at 1.5 px in `--ls-color-ink` and filled with `--ls-color-card`.
- **TL-6** An invariant violation must be a flag: a 1.5 px vertical line the full height of the lanes with a 12 px pennant at the top, in `--ls-color-failed`, and the cross glyph in the pennant.
- **TL-7** A concurrent group must be joined by a square bracket at the left of its bars, 1.5 px in `--ls-color-ink`, labelled `concurrent` in the data type role.
- **TL-8** The current step must be a band the full height of the lanes, filled with `--ls-color-band` and edged left and right with 1 px lines in `--ls-color-zone-rule`. No text may sit on the band.
- **TL-9** The playhead must be a 2 px vertical line in `--ls-color-ink` with a handle of at least 44 by 44 px. The scrubber must move freely to any point of the trace.
- **TL-10** The scrubber must be operable without dragging: by a click or tap on the track, by the step buttons and by the keys of the [key map](#key-map).
- **TL-11** Selecting a bar, diamond or flag must select that event, move the playhead to it and move focus to the related node. Each mark must be a control with an accessible name that states the event. A mark's pointer target must be at least 24 by 24 px, centred on the mark, and must not overlap another mark's target. Each event's row in the transcript must offer the same action as a target of 44 px.
- **TL-12** The same events must be available as a table (the transcript, **A11Y-8**).
- **TL-13** Up to four metric counters must sit at the right end of the track: elapsed simulated time, retries, messages sent and money moved. Money moved is the sum of the debits of all entries but the opening one, for each currency: an entry whose `transfer` is `opening` never counts. A debit before the first `send` event counts, because a withdrawal of B3 commits before its reply. The retry counter is labelled "Retries N", counts the sends whose attempt is 2 or more, and is shown only when N is 1 or more, so a path with no retry shows three counters. They use the amount type role and must update once per step, by the crossfade of **MOT-9**. The run meters of **LSN-9** show the same counts in the default view, by the same definitions.
- **TL-14** Below 640 px the timeline must be reduced to a strip that shows the current step's marks only. From 640 to 999 px it must be collapsible. Its open or closed state is kept in memory for the page visit only.
- **TL-15** The timeline must not be in the default view of a lesson page, and its script must not be in the script the page loads to draw and play (Live Rails, P1-152, which moves it out of the player core). The route (**LSN-5**), the hop list (**LSN-8**), the run meters (**LSN-9**) and the transcript carry its facts in the default view. Its entry in the "More" menu (**LSN-6**) is specified here and built by a later task; until that task merges the timeline is not reachable on a lesson page, and **INV-9** and **TL-11** bind nothing there.

## Step card typology

- **CARD-1** Each step must have exactly one card, of exactly one type. The type label must be shown at the top of the card in the chip type role.
- **CARD-2** A card must show, top to bottom: the label row with its accent, a title in the card-title type role, and a body in the body type role of 60 words or fewer. The label row holds the step label of **CARD-9** at its start and the type label at its end; where the two do not fit on one line the type label goes under the step label. Amounts and keys in the body are marked facts (**TYP-16**).
- **CARD-3** The accent must be a rule across the top of the card and, for some types, a 16 px glyph before the label, as this table says. Only FAILURE may use a state colour, because only a failure is a state.

| Type      | Purpose                                                   | Accent rule                      | Glyph   |
| --------- | --------------------------------------------------------- | -------------------------------- | ------- |
| SITUATION | What the system is doing now, and what we expect          | 2 px solid, `--ls-color-muted`   | None    |
| FAILURE   | What just went wrong, as a money or compliance outcome    | 2 px broken, `--ls-color-failed` | Cross   |
| MECHANISM | How the design under study works at this step             | 2 px solid, `--ls-color-ink`     | Chevron |
| TRADE-OFF | What this costs: latency, storage, complexity, operations | Double, `--ls-color-ink`         | None    |
| DECISION  | A choice point, with options and when each applies        | 2 px dotted, `--ls-color-ink`    | None    |
| EVIDENCE  | What an auditor or regulator could verify from this state | 2 px solid, `--ls-color-ink`     | Seal    |

- **CARD-4** A FAILURE card must state the outcome as money or as a compliance outcome, with the amount where there is one. It must not blame the learner or use alarm words.
- **CARD-5** A card must change by a crossfade of `--ls-motion-quick` on its content, which also rises 8 px as it enters; in reduced motion it only fades. The card's box must not move or resize during the change.
- **CARD-6** Under the card, a **state diff** must list what the step changed: rows added, values changed, messages sent, entries posted. Each line has a 16 px glyph and one sentence in the control type role. At most six lines are shown; the rest are counted in a link to the transcript.
- **CARD-7** A "you will be able to" checklist must tick an item when the step that teaches it completes. A tick is the tick glyph, drawn with `--ls-motion-instant`; a ticked item must also change its accessible state. The checklist sits at the end of the script (**LSN-10**), not beside the scene.
- **CARD-8** The card must be reachable and fully readable with the animation paused, in reduced motion, and in the transcript.
- **CARD-9** In a lesson that uses stages, a card must show a step label at the start of its label row: "STEP 2 / 5", and "STEP 2 / 5 · LEDGER WRITE" when the step has a stage. A lesson with no stage keeps the card of **CARD-2** with the type label alone. The label uses the chip type role, with the count in `--ls-color-muted` and the stage in `--ls-color-ink`. The stage is one of the closed list of [`design/lesson-companions.md`](design/lesson-companions.md#the-closed-stage-list), and the rules **STG-1** to **STG-13** of that page govern the label. A stage tag must never take a state colour: a stage is a place in the payment's life, not a state. The specification drew the stage in an outlined box and coloured the type label by type; neither is used, because a boxed word reads as a state chip (**STG-3**) and only FAILURE is a state (**CARD-3**).

## Scenarios and fault injection

- **FLT-1** A lesson's scenarios must be offered as a single-choice group of buttons, labelled in plain words such as "Happy path" and "Response lost".
- **FLT-2** The fault deck must be a row of toggle buttons, one for each fault the lesson's `supported_faults` lists and no other. The row wraps; it never scrolls sideways.
- **FLT-3** A fault toggle must be at least 44 px high. Off: a 1 px `--ls-color-ink` outline on `--ls-color-card`. On: a solid `--ls-color-ink` fill, the label in `--ls-color-canvas`, and the tick glyph before the label. It must expose its state as a pressed state.
- **FLT-4** The toggle labels must be: Drop, Delay, Duplicate, Reorder, Crash before commit, Crash after commit, Dependency slow, Dependency down, Partition, Clock skew, Inject message, Replica lag and Policy bypass. Named presets (Concurrent pair, Late return, File replay) must be buttons in a separate group after the toggles.
- **FLT-5** An active fault must mark its target in the scene with a fault tag: the fault's label in the chip type role, in a 16 px box with a 1 px `--ls-dash-broken` outline in `--ls-color-ink`. On an edge the tag sits above the route midpoint; on a node it sits at the top-right corner.
- **FLT-6** A fault tag must use ink, not a state colour. An armed fault is a condition of the experiment, not yet a failure.
- **FLT-7** Changing a fault, a scenario or the seed must replace the whole trace and return the player to the first step, paused. The scene must change by a crossfade of `--ls-motion-quick`, with no intermediate frame.
- **FLT-8** The re-run must be announced once through the polite live region, for example "New run with Drop on the reply. 14 events. Customer charged exactly once: violated."
- **FLT-9** The seed control must be a labelled text field that accepts an unsigned integer, with a "New seed" button beside it. It must appear only in lessons that declare a race, and it is reached from the "More" menu (**LSN-6**), not shown in the default view.
- **FLT-10** Scenario, faults and seed must be kept in the URL fragment, never the query string. A "Copy link" button must copy the address that reproduces the exact run.
- **FLT-11** The fault deck must open with the `F` key and from a visible entry of the "More" menu (**LSN-6**). Below 640 px it must open as a bottom sheet that the learner can close. The sheet also closes when keyboard focus moves on to the page behind it, and focus stays where it went (**A11Y-26**). It is a panel the learner opened, not chrome over the scene (**CAM-13**).

## Compare mode

Figures: compare layouts at [1200 px](design-language/figures/compare-1200-sheet.svg), [900 px](design-language/figures/compare-900-sheet.svg) and [375 px](design-language/figures/compare-375-sheet.svg).

- **CMP-1** Compare mode must show exactly two designs. A lesson with more than two designs must put a selector above each side; the two selectors must never hold the same design.
- **CMP-2** The layout must follow this table (P1-257). In compare mode the stage card must span the whole shell and the rail of **LSN-2** moves under it. In a window wider than the shell, the stage card takes the width of the window, less the padding of the shell, up to 2416 px. Nothing may scroll sideways at any width: not the page, and not a scene in its box. The one exception is the sample lesson, which has no camera (**PERF-10**): below 1240 px each of its scenes scrolls in its own box, and the page never does. At every width the scenes and the deck must show together in a window that is 650 px high or more. On a phone the sample lesson needs 750 px. So the page brings the stage card to the top of the window when the learner turns compare mode on. From 768 px the row of the scenes takes the height that the selectors, the bars and the deck leave in the window. What sums up the two runs comes after the deck. From 1000 px the controls of the deck stand in one row.

| Width             | Layout                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1240 px and wider | "Fit". Two columns. Each has its design's selector, invariant bar and scene. The two bars have one height, so the two scenes start on one line. Each scene viewport shows the whole scene: no edge cuts a node, a name, a chip, a slip or a tag, at rest or in motion. The scene is as wide as its side, or as wide as the height of its row allows. Then it stands in the middle of its side. Then the deck. Then the compare strip at full width; its caption is for a screen reader only |
| 768 to 1239 px    | The same columns. The whole scene would be at scale 0.3 to 0.49 there, which is too small to read. So each scene viewport is a window on its scene (**CMP-5**, **CAM-12**) at 3:4, at most 486 px high, and lower in a low window. Below 1200 px the gauge of a bar is under its value line                                                                                                                                                                                                 |
| Below 768 px      | Tabs: two buttons, the scene of one design, then the deck. Then a summary: the compare strip and both invariant bars, each with its name. A selector shows above the scene where the lesson has more than two designs                                                                                                                                                                                                                                                                       |

- **CMP-3** Both designs must run on the same inputs, faults and seed, from one clock and one transport bar. There must be one play control, one scrubber and one speed control.
- **CMP-4** An actor that appears in both designs must sit at the same scene position in both. An actor that a run does not have (it is not in the `actors` of the trace) must not be drawn in that run, nor its rails: an empty box says that the design has that part. Its place stays free (#303).
- **CMP-5** Both scenes must show the same scene scale and the same crop at all times. When the scenes are cropped, the crop is the smallest window that holds both focal regions: the parts that the two runs light at that step (**CAM-12**). Below 768 px one scene shows, so the crop is that of its run.
- **CMP-6** The compare strip must show four deltas: latency, messages, storage writes and invariant status. Each row has the label, design A's value, design B's value and the difference, in the amount type role.
- **CMP-7** A delta must state its direction in words or with a sign, such as "+2 messages". It must never rely on colour, and "better" must never be shown by green or "worse" by red.
- **CMP-8** Entering and leaving compare mode must use `--ls-motion-scene`. Each side must have its own focal motion; the two motions run in step with the shared clock.
- **CMP-9** Each side must be a labelled region named after its design. An announcement that concerns one side must begin with that design's name.
- **CMP-10** The limits of **PAL-8**, **NEP-31**, **NEP-32** and **PERF-1** apply to each scene separately. The limit of **MOT-13** applies to the page.
- **CMP-11** The order of the compare regions in the document must match their visual order in each layout. The strip must not be moved by styling alone.
- **CMP-12** **Type in "Fit".** From 1240 to 1793 px a side is narrower than 864 px, and in a low window the height makes the scene narrower. So the whole scene is at a scale under 0.72, and its text is under its token size. This is an exception to **ID-5** and to **TYP-4**, for compare mode only. The reason: the learner must see the two whole scenes side by side without a scroll, and a text of 12 px needs a side of 864 px. In this view node names, state chips and slips must be larger in relation to the scene. The factor goes by the drawn width of the scene, not by the width of the window: 1.3 times below 660 px, 1.15 times from 660 px, 1.05 times from 760 px, and 1 from 864 px. So a node name is about 11 px at 1280 px, and it must never be under 10 px in a window that is 1240 px wide and 680 px high, or more. A name must stay in its node. A chip grows up and to the left from its corner of the node, and the tags of a slip make room for the slip. Table text and money tags keep their size in relation to the scene, which is about 8.4 px at 1280 px. A longer row does not fit its node, and a row of larger tags does not fit some scenes. The invariant bars and the compare strip say the result of each run in 14 px. Follow, a zoom entry or a drag shows each text larger (**CAM-12**). From 1240 to 1599 px the gauge of a bar is 160 px wide, not the 240 px of **INV-12**, so that a bar has fewer lines and the scenes more height.

## Reduced motion, keyboard and screen readers

Target conformance is WCAG 2.2 level AA. It is a release gate.

### Reduced motion

- **A11Y-1** When `prefers-reduced-motion: reduce` is set, or the learner turns on the player's "Reduce motion" setting, every motion must use its equivalent from this table.

| Motion                               | Equivalent in reduced motion                                                                              |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Packet travel                        | No travel. The route is lit, an order badge appears, and the packet is shown at rest at its end (A11Y-33) |
| Dropped packet                       | The packet is shown at rest at the route midpoint, in its failed form, with the "lost" badge              |
| Chip, tick, invariant row            | Unchanged: a crossfade of 120 ms                                                                          |
| Row insert, value change, card, pane | A crossfade of 120 ms. Nothing rises or drops                                                             |
| Layout change between steps          | A cut, with a crossfade of 120 ms                                                                         |
| Entering compare mode, sub-scene     | A cut, with a crossfade of 120 ms                                                                         |
| Regulated scope change               | Unchanged: it is already two states                                                                       |
| Concurrent packets                   | Each route is lit with the same order number on both badges                                               |
| Rail fill (NEP-22a)                  | No reveal. The lit part is shown at once with three static chevrons (A11Y-4)                              |
| Flow dashes (NEP-22a)                | None. The static chevrons show the direction                                                              |
| Arrival ring                         | None. The packet at rest at the route's end, the chip, the row and the latency badge show the arrival     |
| Drop mark (MOT-17)                   | No ring. The packet in its failed form at the midpoint and the "lost" badge show the drop                 |
| Gauge fill, meter bar, route stop    | A cut                                                                                                     |
| Camera move to a new target          | Narrower than 864 px: a cut. At 864 px and wider: no move, with Follow on or off (**CAM-10**)             |
| Camera zoom or pan by the learner    | A cut                                                                                                     |
| Home hero loop                       | No autoplay. The still of the last chunk, and a "Next step" button (**HOME-6**)                           |
| Lesson preview, brand mark           | Still: the preview's last frame, the mark at rest                                                         |
| Lifts, presses, reveals, lesson path | None. The element is shown in place                                                                       |
| Page navigation                      | No transition                                                                                             |

The [motion table](#motion-table) gives the same forms row by row.

- **A11Y-2** In reduced motion nothing may change position on screen. The only animated property is opacity, and no animation may last longer than 120 ms.
- **A11Y-3** In reduced motion, each message of the current step must show an order badge at the `from` end of its route. Badges are numbered from 1 in each step, in trace order; concurrent messages share a number. A late packet that an earlier step sent, and that was still on its way when the step began, is not a message of the step and has no badge. The badge sits within about 20 px of its own line at the `from` end, or on its own packet's tag row; its one exception is named in **A11Y-33**.
- **A11Y-4** A lit route must show the lit line of **NEP-22** in the message's state colour, with its static chevrons. The route must stay lit until the next step begins (**NEP-22**), in reduced motion and in full motion alike.
- **A11Y-5** Reduced motion must lose no information. Every state, amount and order that the full motion shows must be readable from the still frame.
- **A11Y-6** Continuous play in reduced motion must advance one step at a time, and must hold each step for at least 2 seconds.

### Transcript view

- **A11Y-7** The transcript must be a complete substitute for the animation. A learner who never sees the scene must be able to answer every "Decide" question from the transcript and the step cards.
- **A11Y-8** The transcript must render the trace as an ordered list of steps. Each step has its card text and a table of its events with these columns: number, simulated time, actor, event, detail and invariant status.
- **A11Y-9** Each event's sentence must follow the template for its kind in [`kind-to-visual.md`](design-language/kind-to-visual.md#transcript-sentences). Amounts follow **TYP-10** to **TYP-13**. An event of an unknown kind must be listed as "Unknown event skipped".
- **A11Y-10** The transcript must open with the `T` key and from a visible button, must show the same run as the scene, and must mark the current step.

### Structure and names

- **A11Y-11** The scene must be a labelled group, named "Scene:" and the lesson title. It must hold the nodes in reading order: by zone, then left to right.
- **A11Y-12** A node must be focusable and must expose a name made of its actor name, its icon's title, its zone and its current state, for example "Payments API, payments service, Services zone, state: replaying".
- **A11Y-13** An edge and a packet must not be focusable. What they show must be in the node names, the live region and the transcript.
- **A11Y-14** Every control must have a visible label or an accessible name, a role and a state. Every icon-only button must have a tooltip that also appears on keyboard focus, can be dismissed with Escape, and stays while the pointer is over it.

### Live regions

- **A11Y-15** There must be exactly one polite and one assertive live region for each player. Three controls have a polite region of their own, and each speaks only after the learner uses its control. The status line of the seed form (**FLT-9**) sits in the "More" menu under its field. The status line of the fault deck sits in the deck's panel and speaks when a fault toggle starts or ends a re-run (**FLT-8**). The status region of compare mode speaks when the learner turns compare mode on or off, or changes a design (**CMP-9**).
- **A11Y-16** When a step begins, the polite region must announce the step number, the step count, the card type and the card title, for example "Step 4 of 12. Failure. The reply is lost." Nothing else about the step is announced. A step with a stage (**CARD-9**) adds the stage's label in sentence case after the count: "Step 4 of 12. Reply. Failure. The reply is lost."
- **A11Y-17** A single trace event must never be announced on its own. Packets, chips and rows are silent.
- **A11Y-18** The assertive region must be used only for a change to violated (**INV-8**). Each such change is announced once.
- **A11Y-19** While the scrubber is being moved, announcements must wait until it rests.

### Key map

| Key                | Action                                               | Scope                       |
| ------------------ | ---------------------------------------------------- | --------------------------- |
| Right arrow        | Next step                                            | Player focused              |
| Left arrow         | Previous step                                        | Player focused              |
| Space              | Play or pause                                        | Player focused              |
| Home               | Go to the first step and pause                       | Player focused              |
| End                | Go to the last step and pause                        | Player focused              |
| 1 to 9             | Go to that step                                      | Player focused              |
| R                  | Replay the current step                              | Player focused              |
| P                  | Play or pause                                        | Player focused              |
| F                  | Open or close the fault deck                         | Player focused              |
| C                  | Turn compare mode on or off                          | Player focused              |
| T                  | Open or close the transcript                         | Player focused              |
| I                  | Open or close the message inspector                  | Player focused              |
| W                  | Open or leave full screen                            | Player focused              |
| 0                  | Fit view                                             | Player focused              |
| + or =             | Zoom in one level                                    | Player focused              |
| -                  | Zoom out one level                                   | Player focused              |
| Shift + arrow keys | Move the view                                        | Player focused              |
| /                  | Open search                                          | Player focused              |
| ?                  | Show the keyboard shortcuts                          | Player focused              |
| Escape             | Close the open panel or dialog, or leave full screen | Anywhere in the player      |
| Tab, Shift+Tab     | Next or previous control or node                     | Anywhere                    |
| Enter              | Use the focused control                              | A control                   |
| Left, Right arrow  | Move by one event                                    | Position slider focused     |
| Page Up, Page Down | Move by one step                                     | Position slider focused     |
| Up, Down arrow     | Move between options                                 | A selector, tabs or a group |

Shift with an arrow key pans the camera by a quarter of the scene viewport (**CAM-15**). No key is pending.

A pending key is not in the key map above. A key that a rule specifies before its task is built gets a row in a table here, and moves into the key map and the player's key list in the pull request of its task.

- **A11Y-20** The player must implement exactly this key map, and each pending key from the merge of its task on. Every action in it must also be reachable from a visible control: a button of the deck or an entry of the "More" menu (**LSN-6**). The pan keys have four buttons in the deck, which "Move the view" in "More" shows (**CAM-15**).
- **A11Y-21** A single-key shortcut must act only while focus is inside the player, and never while focus is in a text field. A setting must turn all single-key shortcuts off. A shortcut must never act while Control, Alt or the Command key is held: Control or Command with `R`, `P`, `0`, `+` or `-` reloads, prints or zooms the page, and those must keep working (WCAG 1.4.4). From P1-142 on, `R` and `P` must not repeat while the key is held down.
- **A11Y-22** An embedded player must never bind a key on the host page or take focus on load.
- **A11Y-23** When a control has its own use for a key, as the scrubber has for the arrows, the control's use must win while it has focus. This covers the pending keys too. A letter, a digit, `+` or `-` typed in a text field, or in a select or list that finds an option by its first letter, must go to that control. Shift with an arrow key must go to the scrubber, a selector, tabs or a group while one of them has focus, and must pan the camera only otherwise. `R` and `P` belong to the player alone: the predict card and the customer-app pane are outside it, so they never receive these keys and must never bind them.
- **A11Y-24** There must be no keyboard trap, in fullscreen or anywhere else. Closing a panel must return focus to the control that opened it.

### Focus and targets

- **A11Y-25** Keyboard focus must always be visible as a ring of `--ls-stroke-ring` (2 px) in `--ls-color-focus-ring`, offset 2 px from the element, following its shape.
- **A11Y-26** The focused element must never be hidden by the bottom sheet, a sticky bar or the crop of a scene. A cropped scene must move its crop to show a node that receives focus, and must keep that node in its crop until the focus leaves (**CAM-9**).
- **A11Y-27** Every pointer target must be at least 44 by 44 px, counting padding. There are two exceptions, each with a 44 px equivalent: timeline marks (**TL-11**), and the stops of the route, which are 28 by 24 px, or 24 by 24 px from 640 px of width, with no overlap (**LSN-5**; WCAG 2.5.8 by size and spacing).
- **A11Y-28** Every action that can be done by dragging must also be possible with a single click or tap and with the keyboard.
- **A11Y-29** The key list (the `?` key) and the help link must be in the same place on every page that has a player.

### Content rules

- **A11Y-30** A page must reflow to a width of 320 px with no sideways scrolling, except inside the scene, the route (**LSN-5**) and data tables. It must work in both orientations.
- **A11Y-31** Meaning must never depend on colour, position or motion alone. Each state has a word, a glyph or a line style that carries it.
- **A11Y-32** Text and its background must reach 4.5:1. Outlines, glyphs and controls that carry meaning must reach 3:1 against what they touch. `tokens.md` lists every measured pair.

- **A11Y-33** Where a packet rests in reduced motion (A11Y-1, A11Y-5). A resting packet keeps to its own route and rests short of the receiving node, not on it: its leading edge, the far end of its shape and its tags along the route, lies 4 px (**TAG_GAP**) clear of the 8 px arrowhead, so it never covers the name or a chip of the node at the `to` end (#212, #216). No two packets at rest share a spot (#214): a packet takes the nearest place to that one that keeps 4 px from every packet already shown (a dropped packet at the midpoint, then the packets before it), first toward the node (down to its side), then back along the route. No packet at rest and no tag covers the text of a store that has a row, from its name to the baseline of its last row, if there is another place (P1-22). First the packets of a level rail share the free space at its two ends, over the free edge of each node. If a packet still covers text, it goes beside its rail, to the nearer side. In the same way, a packet takes the nearest place that is clear of the chips of its two nodes, if there is one: a reply on the 56 px pair must not cover the `REJECTED` chip of its sender (P1-18.B2). If the order of the messages gives no such place, the reverse order is tried (P1-18). A latency badge and an order badge keep off each chip. When no such place is free, the packet covers the chip: it then takes the nearest place that keeps 4 px from the other packets. Where a short route cannot hold the packets that way, a packet may rest over the node's side, as far as centred 4 px past the route's end, but never on another packet: a packet under another one is lost (A11Y-5), a name only partly covered is not. It then moves toward the node only as far as a 4 px gap between the packets needs (P1-151: a slip is 22 px high). Three or more packets on rails too short for two packets each, or packets that still do not fit together, rest in a row across the rail. The row starts at the clear spot of the first one, and its packets are 4 px apart. It goes to the right (up from a rail that ends sideways), in the order of the messages. Each packet's order badge has its place directly after the packet's tags (#300). The packet dropped at the route midpoint (**MOT-15**) keeps the midpoint, and an edge badge that a packet would cover (the cross or the hourglass) takes the nearest free slot beside it, in full motion as in reduced motion (#215). An order badge keeps A11Y-3 here too, with one exception: on the 56 px pair with a dropped reply on the route midpoint, where the badge cannot reach its line, it sits in the `from` half, on its own side of the pair, clear of every packet and never on another packet's tag row; `reduced-stills.spec.ts` pins the (scenario, step, message) cases that use it, so the set cannot grow silently (moving the dropped reply, MOT-15, is #230). The rule is geometry only: no event, no animation and no frame changes with it.

## Responsive behaviour

| Width             | Home page                                                                                                        | Lesson page                                                                                                                                     |
| ----------------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 1000 px and wider | Hero in two columns; the four moves in one row; lesson cards at the two sides of the path                        | The bench: stage card and a rail of 320 to 480 px; under it the hop list and the run meters in the same two columns                             |
| 640 to 999 px     | Hero stacked; the moves two by two; lesson cards in one column                                                   | One column: stage card, step card, customer-app pane, hop list, run meters                                                                      |
| Below 640 px      | Hero title at 36 px; hero stage 300 px high or more, with the camera following; the moves as a list; cards stack | One column. Scene viewport at 20:17 with the camera following; the route scrolls inside itself; the deck's buttons show icons only, except Play |

Until P1-152 and P1-139 merge, the earlier table holds: scene left and step card right at 1200 px and wider, the step card below from 768 to 1199 px, and a bottom sheet below 768 px.

- **RSP-1** The page must use the layout this table gives for its width.
- **RSP-2** The widths of the bench are those of **LSN-2**. The scene must take the height that the window has left, at 16:9: the window's height less `BENCH_CHROME`, which is the header, the head, the invariant strip and the deck. It is never narrower than 864 px, where it is whole at scale 0.72, and never wider than 1920 px. The rail takes the width that is left, from 320 to 480 px. So the invariant strip, the scene, the deck and the step card are in one view in a window of 1260 by 768 px or more. Below a window of about 1260 px the camera crops the scene (**ID-7**). The home page grows by the same rule: its shell is 1232 to 1920 px wide, and its hero stage and bar are in the first view at 1280 by 768 px and more. For that, in a window 1000 px or more wide and less than 900 px high, the hero title is 44 / 46 and the band is closer (P1-258). The bars of a browser can leave a laptop 680 to 730 px of height. There the scene stays whole, and the header, the head and the band stand closest. The stage card is no higher than 680 px, so the strip, the scene and the deck are in one view when the header is scrolled away. The home page does the same with its hero stage and bar.
- **RSP-3** A lesson's scene viewport must keep the ratio 16:9 of its 1200 by 675 grid at 640 px and wider, whole or cropped, with one exception. From 640 to 863 px it has the full height of the scene, 486 px at scale 0.72, so that it cuts no ledger from below. From 640 to 999 px it is no higher than the window less 136 px, and never lower than 288 px, so that the deck is in one view with it in a low window (P1-258). Below 640 px it is 20:17, so that a phone shows more of the scene's height, and the camera follows (**CAM-6**). The deck stands closer there: at 360 px the strip, the scene and the deck take less than 660 px together (P1-258). The home hero has its own viewport (**HOME-3**).
- **RSP-4** A scene must be authored once. No lesson may carry a second layout for a narrow screen. The home hero's scene is not a lesson's second layout: it is one scene of the home page, authored once (**HOME-3**).
- **RSP-5** When a scene is cropped (**ID-7**), the visible window is the container's width divided by 0.72, in scene px, at the height that **RSP-3** gives for the viewport: the full 675 scene px at 640 px and wider in a window that is high enough, and the ratio 20:17 below. At 375 px that is 520 by 442 scene px. The window must show the focal region: the source and target nodes of the focal motion, with 16 scene px around them.
- **RSP-6** When the focal region is larger than the window, the window must start on the source node and pan to the target node with the packet, over the packet's travel time. In reduced motion it must show the target node, and a label in the control type role at the window's edge must name the source, as "from Mobile app". A later task builds the label (**CAM-15**); until then the step card and the state diff name the source.
- **RSP-7** Between steps, a cropped window must move to the next focal region over `--ls-motion-settle`. With no focal motion, the window shows the nodes the step changed, or the scene's top-left region when the step changed nothing.
- **RSP-8** A cropped scene must offer a "Whole scene" button that shows the full scene as a still overview with node names only, for orientation. The button is an entry of the "More" menu (**LSN-6**), at least 44 px high, and the menu holds it only while the scene is cropped. The overview opens in the scene viewport, Escape or a second press closes it, and focus returns to "More". A later task builds it (**CAM-15**); until then the menu has no such entry. The overview is exempt from **ID-5**; it must show no text below 12 px, so it shows only names that fit.
- **RSP-9** Withdrawn by Live Rails (P1-152). There is no bottom sheet for the step card: below 1000 px the step card sits directly under the stage card, in the page flow. Until P1-152 merges the earlier form holds: below 768 px the step card is a bottom sheet that shows the type label and title when collapsed and covers no more than 96 px of the scene.
- **RSP-10** No label may be clipped, overlapped or cut at 1280, 768 and 375 px, in both themes. These three widths are the reference widths for captures and for visual regression. At 1280 px the scene is whole at scale 0.72; at the earlier reference width of 1200 px it is cropped, which is why the width changed. From 640 px the route is whole in its card and shows the name of each part (**LSN-5**).
- **RSP-11** Text must not get longer lines on a wide page: prose keeps `--ls-measure-prose` (**TYP-6**). The script of a lesson has two columns of steps, and two of outcomes, where the shell is 1476 px wide or more. A step stays whole, and the order goes across and then down (P1-258).

### Scene camera

Built by P1-147, under ADR-009 point 2 and its amendment line of 2026-12-21. The camera is how a learner looks at a scene. It is not part of the lesson: the same step gives the same automatic view on every machine.

- **CAM-1** The scene must sit in a viewport that clips it. The viewport keeps the ratio that **RSP-3** gives for its width and is as wide as the scene's container. The camera is one transform on the scene inside that viewport. Nothing else may pan or zoom a scene.
- **CAM-2** Camera zoom 1 is the scene at its scene scale (**ID-5**). At 864 px and wider that shows the whole scene. Narrower than 864 px it is the crop of **ID-7** and **RSP-5**: scale 0.72, with the window on the focal region. The levels the learner steps through are 1, 1.25 and 1.5. The levels the camera chooses by itself are 1.3, 1.15 and 1, tried in that order, because 1.5 crops a store table in an 872 px stage; from an automatic level, "Zoom in" goes to the next learner level above it and "Zoom out" to the next below. The camera must never zoom below 1 at any width, so it never shows a text below its token size (**TYP-4**).
- **CAM-3** "Fit view" must return the camera to zoom 1. At 864 px and wider that is the whole scene. Narrower than 864 px it is the window of **RSP-5** on the focal region of the current step, because the whole scene cannot be shown there without text below 12 px. The whole scene at those widths stays the "Whole scene" overview of **RSP-8**: a still with node names only. The overview is not a camera state. The camera keys do nothing while it is open, and Escape closes it.
- **CAM-4** The camera's window must never leave the scene: no pan or zoom may show space outside the 1200 by 675 grid. The home hero is the one exception: its scene has 240 scene px of empty space at each side, which the window may show (**HOME-3**).
- **CAM-5** The automatic target must be a pure function of the step and of the viewport's size. At 864 px and wider it is the lit elements of the step (**PAL-11**), centred, at the highest automatic level (**CAM-2**) at which their bounding box fits the viewport with 56 px to spare on every side; where they do not fit at zoom 1, or the step lights nothing, the target is the whole scene. Narrower than 864 px it is the focal region of **RSP-5** with its 16 scene px of margin, at zoom 1, and **RSP-6** applies where that does not fit. Camera state must never be written to the trace, the URL fragment or the progress store. The Follow setting is the one thing kept, in the player's settings.
- **CAM-6** The camera must follow at every width while the learner's "Follow" control is on: at each step it moves to that step's automatic target (**CAM-5**, **RSP-6**, **RSP-7**). Outside compare mode Follow is on by default; ADR-009 left that default to the design gate, and the captures of the prototype settled it. The control is a toggle button with a pressed state, in the deck (**LSN-6**), and its setting is stored: only a stored `false` turns it off. Narrower than 864 px, with Follow off, the camera still shows the window of **RSP-5** at each step, because the whole scene cannot be shown there. A view the learner set by hand must hold until the next step begins. If a step begins during a drag, the camera does not move for that step. A pan by hand, with a pointer, a key or a button, turns Follow off for the page, and is never stored: only a press of the control is. A press of Follow turns it on and brings the view of the step back. In reduced motion a pan does not change Follow, which has no effect there (**CAM-10**); "Fit view" brings the view back. In compare mode a pair of designs starts with Follow off (**CAM-12**).
- **CAM-7** A camera move must use `--ls-motion-settle` and `--ls-ease-travel`, must animate `transform` only, and counts as one element toward **MOT-13**. It must start in the card's frame and never in the scene's commit frame. With the camera at rest, no timer and no animation frame may run (**MOT-7**), and the scene must be drawn sharp at the resting zoom.
- **CAM-8** Every camera action must work without a pointer and without a drag: its keys in the [key map](#key-map), and a visible control for each (**A11Y-20**, **A11Y-28**). "Fit view", "Zoom in" and "Zoom out" are entries of the "More" menu (**LSN-6**), each at least 44 px high. The menu stays open after a zoom, so the learner can press again. A plain wheel must scroll the page and must never zoom or pan the scene. A drag pans the scene (**CAM-15**). More pointer input comes later: a pinch zooms, and so does the wheel with Control or Command held; a double click fits the view. No camera control is placed over the scene viewport.
- **CAM-9** A node that receives focus must be brought inside the window (**A11Y-26**), by the smallest pan that shows the whole node with its chip. This holds at every zoom and with Follow off. While a node has the keyboard focus (`:focus-visible`), every view keeps it whole: each view at rest, each view in a step, and the hero loop. Where the node and the receiver do not both fit, the node with the focus wins until the focus leaves. At 864 px and wider an automatic view that would cut that node becomes the whole scene. A node that gets the focus in the middle of a step changes the remaining moves of that step, by a cut. A table can be wider than the window at zoom 1.5. At 320 px this also occurs at zoom 1.25. Then the table fills the window.
- **CAM-10** In reduced motion every camera change is a cut (**A11Y-1**). At 864 px and wider the camera must not change by itself, with Follow on or off (ADR-009: "no automatic camera move above 864 px"). The Follow setting is kept and has no effect while reduced motion is on; its button stays in place with `aria-disabled="true"`, reads "Follow, off in reduced motion" and looks disabled, not pressed. When the motion setting changes on an open page, the camera makes its plan again. A change the learner makes still acts, as a cut: a zoom, a pan, "Fit view", and the pan that brings a focused node into the window (**CAM-9**).
- **CAM-11** Camera changes must be silent: no live region announces a pan or a zoom. The zoom buttons expose the level in their names, as "Zoom in. Zoom is 1.25×." At zoom 1.5 "Zoom in" is disabled with `aria-disabled`, and at zoom 1 "Zoom out" is; neither is removed.
- **CAM-12** (built by P1-257) In compare mode the two scenes share one camera: the same zoom and the same window at all times (**CMP-5**). Each scene viewport clips its scene, and neither scrolls. Follow, "Fit view", the zoom entries, a drag on one of the two scenes and the pan by key or by button act on the two as one. From 1240 px a side shows the whole scene (**CMP-2**), and a pair of designs starts with Follow off: when compare mode starts, and when the learner chooses a design. The view is then the whole scene at each step. This start setting is not stored, but a press of the control is (**CAM-6**). The stored one comes back when compare mode ends. When the learner turns Follow on, the automatic target is that of **CAM-5** for the lit elements of the two runs, so the two scenes zoom to them as one. From 768 to 1239 px a side is a window, and it shows each step with Follow on or off (**CAM-6**). There a step has one move, at its start, over `--ls-motion-settle`: to the smallest window that holds the lit elements of the two runs, with 16 scene px around them and 24 scene px above them for a chip (`CHIP_SPACE`). Where these do not fit, the window holds the node that receives last in each run, with its chip and the slip that it got. The window then takes in each node that its edge would cut, where there is room. A step that lights nothing shows the scene's top-left region (**RSP-7**), moved by the least that keeps whole a node at its edge. The window does not follow the packets of one run (**CAM-14**), because the two runs differ. An edge of the window can cut a part that is not of the step; this is an exception to **RSP-10**. Below 768 px one scene shows at a time: the camera then goes with the run of that scene, as on the lesson page (**CAM-14**). In reduced motion each change is a cut (**CAM-10**).
- **CAM-13** HTML chrome must never be placed over the scene viewport, with two exceptions. One is the first-frame "Play the lesson" button of **LSN-11**, which is removed at the learner's first action on the player. The other is the line that a question waits (**PRD-27**): one line of text on the top edge of the deck, over the lower margin of the scene. A panel the learner opened, such as the fault deck's sheet or a dialog, is not chrome over the scene. The predict question and the customer-app pane sit outside the viewport at every width and are not moved or scaled by the camera ([`design/lesson-companions.md`](design/lesson-companions.md), **LAY-1** to **LAY-10**).
- **CAM-14** **In-step tracking.** Narrower than 864 px, with Follow on, the camera must also move inside a step: to the window that holds both ends of the rail on a `send`, to the receiving node on a `receive`, and to the changed place (a store table, an account or a chip) on a row event, a `post-entry` or a change of state. Each move is a part of one transform animation, over `--ls-motion-settle` (**CAM-7**). It ends as the event starts, so that the learner sees the event. The window does not move when it shows the target already. Where a long rail does not fit the window, the window follows the slip and settles on the receiver (**RSP-6**). On a bent pair it goes by the bend at the time when the slip turns there (P1-256). Up and down, it settles on the receiver's node only, so that a chip above the node is whole or out of the window. If a drop left a packet there, the window leans to that packet, so that its tags and its "lost" badge show. The hero does not lean. A change of place that a packet follows within two settle times gets no move, because the window would leave before the learner can read it. When two places change one after the other, the window goes to the first one, which the card names. It also holds each next one, and each node that its edge would cut, where they fit. So the edge does not cut a chip that comes later in the step. In reduced motion, and with Follow off, there is one change in a step: to the window on which the step ends. An exception to **RSP-10** stays until issue [#335](https://github.com/william-atienza/system-design/issues/335) closes. In reduced motion the edge of that window can cut a slip, a tag or an order marker. The cut part is of an earlier message of the step. At 375 px this occurs in these steps: A2 4 and 6; B1 6, 8 and 9; B7 1, 3, 5, 6, 11, 13, 14 and 16; C1 1, 2, 3, 4, 7, 8, 9, 11, 14 and 19; C2 1, 2, 3, 4, 5, 6, 7, 8, 10, 11 and 13; D1 2 and 12; E1 2, 3, 5, 6, 7 and 9; E2 2, 3, 4, 6, 8 and 14; G1 3 and 5. In C1 steps 2 and 7 at 375 px the edge also cuts the latency badge of the long rail, with motion too. At 864 px and wider the camera moves once per step.
- **CAM-15** **What P1-147 builds.** Follow, "Fit view", zoom in and out by key and by menu entry, the automatic target, in-step tracking, and the pan that brings a focused node into the window (**CAM-9**). Its second slice builds the pan by hand:
  - **Drag.** One finger, a pen or the mouse drags the scene, on a lesson page, where the scene has more to show. The scene goes with the pointer, as a cut for each move, with no motion after the pointer goes up. A drag starts after 5 px; a shorter press is a click. A touch that starts up or down is a scroll of the page and never a drag (`touch-action: pan-y pinch-zoom`). A touch that starts sideways then has both ways. The page zoom of the browser keeps working.
  - **Keys and buttons.** Shift with an arrow key, or one of four buttons, moves the window by a quarter of its size. "Move the view" in "More" shows and hides the buttons "Left", "Up", "Down" and "Right" as a row below the controls of the deck, so that the menu does not hide the scene while they are used. The focus goes to the first button. A button that can move the view no farther has `aria-disabled="true"`.
  - **Limits.** A pan stays on the scene (**CAM-4**) and keeps the node with the keyboard focus whole (**CAM-9**). With the pointer still, nothing runs (**MOT-7**).

  These parts are specified and wait for issue [#335](https://github.com/william-atienza/system-design/issues/335): pinch, wheel with Control or Command, double click, the "Whole scene" entry and its overview (**RSP-8**), and the source label at the window's edge (**RSP-6**). They need a new size plan (**PERF-8**). A zoom by hand keeps the centre of the window. From the whole scene it takes the centre of the nodes, so that it never goes to an empty part.

## Home page

Live Rails, built by P1-139 unless a rule names another task. The home page is one page with no carousel. Its order is: header, hero, four moves, lessons, footer.

- **HOME-1** **Hero band.** The hero must be a band across the full width of the window, in the Vault values in both themes (**ID-26**), on `--ls-color-vault-band`. It may carry a dot grid: hard-edged dots of `--ls-color-rule` (its Vault value) on a 24 px pitch, drawn by a CSS background or an inline SVG pattern, never an image file and never a soft gradient. This is the only texture in the product, and it sits where no lesson is taught. Row 1 of the band holds the title at the left and the lead with two buttons at the right; they stack below 1000 px. Row 2 holds the hero stage and its bar.
- **HOME-2** **Hero title.** The title uses the hero-title type role in the band's ink. One phrase of it, "money goes" in English, is marked: `--ls-color-accent-ink` text on a `--ls-color-accent` fill with `--ls-radius-chip`. The marked phrase must not wrap. Its fill must stay inside its own line: the fill's top edge is at or below the cap line of the phrase, its bottom edge is at most 0.24 em below the baseline, so that the descenders of the phrase stay on the fill, and it is painted behind the text of the whole title, so that it covers no part of any glyph of the line above or below, descenders included. The 60 / 62 line is tight, and a plain inline background is taller than the line, so it must not be used: the prototype's capture shows it cutting the line above. The primary button ("Open this lesson") is an accent button with its plate and opens the lesson the hero plays; the second button has a 1 px outline and no plate.
- **HOME-3** **Hero stage.** The hero stage is a stage card (`--ls-radius-card`) at the full width of the shell. Its scene is 1248 by 504 scene px, authored once for the home page on the 8 px grid (**ID-2**). At a shell of 1232 px the scene scale is 0.96, and above that the scene grows with the shell (**RSP-2**), so names take their 14 px role and no text is under 12 px (**TYP-4**). The scene has two columns. The app, the gateway and the keys are at the left. The payment records, the payments service and the core banking ledger are at the right. The gateway and the service share one long horizontal rail. The rail of the app and the rail of the core banking ledger are vertical, so a slip has its tags in a row at its right (**MON-2**). Every rail is at least 96 px long, so that the two slips of a still rest on it clear of each other and of every node. A window under 934 px is too narrow for the whole scene (**ID-5**). The viewport then shows a part of the scene at that scale, and the camera follows the packets (**CAM-14**), with 8 scene px of margin. The hero has no Follow button and no zoom: its Pause button stops the camera too. No edge of the window may cut a slip, a tag or a marker of a still, or of the loop at rest, in a window of 320 px or more. A marker can be completely outside the window. A node outside the window comes into view when it gets the focus (**CAM-9**), and the view of the step returns when the focus leaves the scene (**A11Y-26**). The scene is not a lesson's scene and it draws no trust zone: no zone band, zone rule or zone label, and no invented zone name. Everything else in it follows the scene rules of this document. Under the viewport a bar holds the caption of the current chunk, the Pause button, and a live dot with the label "Playing a real run", which show only while the loop runs.
- **HOME-4** **Hero loop.** The hero must play the `keyed-reply-lost` trace of B1 in four chunks, which begin at the markers `start`, `key-inserted`, `debit-sent` and `app-retry`. It plays at one fixed rate of two thirds, so every duration and the gap take 1.5 times their token value (**MOT-11**). It waits `--ls-motion-scene` between chunks and four times that after the last, then starts again. Nothing is drawn in the hero that the trace did not cause (**MOT-23**), and the amount shown is the trace's 120.00 EUR. The caption of a chunk is a fixed string from i18n that states what the chunk shows.
- **HOME-5** **Pause.** The loop runs longer than 5 seconds, so a Pause button at least 44 px high must always be visible in the hero's bar (WCAG 2.2.2). It pauses the hero in place, with no frame running, and it pauses every lesson preview on the page; pressed again, it resumes both. The loop must also stop while the hero is out of the viewport and while the tab is hidden, and must leave the idle check clean while stopped.
- **HOME-6** **Reduced motion.** In reduced motion the hero must not start by itself. It shows the still of the last chunk, and the Pause button is replaced by a "Next step" button that steps through the stills of the four chunks, each in its reduced form (**A11Y-1**). The four stills together show every fact the loop shows (**MOT-24**).
- **HOME-7** **Four moves.** One rail with four numbered stops: Watch, Break, Fix, Choose. The five state chips, drawn exactly as **PAL-15** draws them, sit under the stops they belong to: In-flight under Watch, Failed and Waiting under Break, Committed and Compensating under Fix. This replaces a separate legend. The rail here joins no two actors and carries no slip (**MOT-22**).
- **HOME-8** **Lessons.** A published lesson is a card with a living preview (**HOME-9**), an ink outline and a plate. The cards are in curriculum order on one drawn line, the lesson path (P1-253). Each curriculum module with a published lesson has one group. A group starts with a name on the line: the letter of the module and a short label. The first published lesson is a wide card across the line. Its preview is above its text, and at 1000 px and wider at the left of it. The card has the mark "Start here", an accent fill (**PAL-17**). The other lessons are row cards with a preview at the left, 200 px wide, and 36% of the card up to 300 px at 1000 px and wider. At 1000 px and wider the line is in the middle, and two cards are at its two sides. The second one is 48 px lower. A card without a partner is on the line. Below 1000 px the line is at the left of one column. Each card has a stop on the line or goes across it. The line joins no two actors, carries no slip and uses no state colour (**MOT-22**). It is hidden from assistive technology: the lists and the group names carry the order. A planned lesson is not a card: it is a row of a two-column list, "Next lessons", that shows a stop dot, the lesson's code, its title and the word "Planned". The list comes from the planned-lessons data file and is not drawn when that file is empty. The sample lesson is one text link under the list.
- **HOME-9** **Living preview.** A preview is a small SVG that the build generates from the lesson's own trace: the lesson's actors as stops on one rail (at most three stops in a row card), and up to five packet movements taken from real `send` events with their `receive` or `drop`, in trace order (**MOT-23**). A row card has no room for more stops or for a long name. When the actors do not fit, it shows the longest part of the run that fits. A run with one or two messages shows only those, and the preview never invents one. The amount on the card is that of the lesson's stakes card. When no message carries an amount, the preview shows no amount. It moves by CSS keyframes on `transform` and `opacity` only, one turn per `--ls-motion-loop`, and it ships no script of its own. The build writes the generated keyframes into an external stylesheet, never into a `<style>` element or a `style` attribute (**MOT-20**, **PERF-5**). It runs while its card is under the pointer or holds focus. The home page's script also runs it while at least 20% of the card is in view, once the hero's Pause works, and stops it when the hero's Pause is on (**HOME-5**); with script off it runs on pointer and focus only. In reduced motion it is the still of its last frame. A preview is decoration of a card whose text names the lesson: it is hidden from assistive technology. A preview uses the In-flight slip of the scene because it plays real messages; that is the one place outside a scene where a slip appears.
- **HOME-10** **Lifts.** A button lifts 1 px under the pointer and, when pressed, moves down onto its plate, over `--ls-motion-instant`. A lesson card under the pointer or with focus lifts 4 px over `--ls-motion-quick` and its plate turns to ink. Both are `transform` only, and neither happens in reduced motion (Live Rails, P1-149 for buttons).
- **HOME-11** **Brand mark.** The mark in the header is a rail with a dot. On page load the dot crosses the rail once, over `--ls-motion-scene` with `--ls-ease-travel`, and rests. It does not loop, so it needs no pause control; in reduced motion it is still. The specification's 4 second loop is not used: on a lesson page there is no hero and so no Pause control to stop it (WCAG 2.2.2) (Live Rails, P1-149).
- **HOME-12** **Section reveal.** A section of the home page may rise 16 px and fade in over `--ls-motion-settle` when it first enters the viewport, its parts `--ls-motion-gap` apart. It happens once, by a rule of the external stylesheet, and with script off or in reduced motion the section is simply shown. No content may depend on it.
- **HOME-13** **Page navigation.** Site pages may use a cross-document view transition: a fade of the root over `--ls-motion-quick`. The `@view-transition` rule must be only in the external token stylesheet, inside a `prefers-reduced-motion: no-preference` block. It adds no script and is ignored where unsupported (ADR-009 point 6) (P1-149).
- **HOME-14** **Path motion.** The line of the lesson path (**HOME-8**) draws one time. When a card first enters the viewport, its stop grows over `--ls-motion-quick`. Then the line goes on to the next card over `--ls-motion-scene` with `--ls-ease-travel`. The segment under a group name draws when the name enters. A stop is 1.5 times larger while its card is under the pointer or holds focus. The external stylesheet does all of it, on the reveal state of **HOME-12**. It adds no script. In reduced motion, in print and with script off the whole line is shown (P1-253).

## Lesson page

Live Rails, built by P1-152 unless a rule names another task. Figure: the prototype capture `after-b1-1280-first.png` of the batch 14 design folder, read together with the rules below, which win where they differ.

- **LSN-1** **Head.** One compact block: the back link, the lesson's code badge, the title in the page-title type role, and a meta line at the right in the data type role (kind, level, duration, the status badge and the "Simplified model" tag of **SMP-1**). The parts share one row. The meta line goes under a title that leaves it no room. Below 640 px the page header is one row with no "Lessons" link, which stays in the footer; below 360 px it shows the mark without the name. Below 640 px the code badge ends the row of the back link, and the title has the whole width. The lesson's summary sentence is not shown in the head when step 1 says the same thing; it stays in `<meta name="description">`. In a window 1000 px or more wide and less than 860 px high, and below 640 px, the header and the head stand closer and the title takes 24 / 32, so that the bench is nearer to one view (**RSP-2**, P1-258).
- **LSN-2** **Bench.** At 1000 px and wider the page is a grid: a stage column, a rail and a gap of 24 px, inside a shell with 24 px of padding. The stage column is as wide as the scene of **RSP-2**, 864 to 1920 px. The rail is 320 to 480 px and takes what is left. The shell is as wide as the two, at most. The scene viewport spans the stage card from outline to outline, so at a 1280 px window it is about 880 px wide and the scene is whole (**ID-5**). Full screen has a layout of its own (**FSV-2**). Below 1000 px everything is one column (**RSP-1**). In compare mode the stage card spans the shell and the rail moves under it (**CMP-2**).
- **LSN-3** **Stage card.** One card with one ink outline and one plate. Top to bottom: the invariant strip (**INV-1** to **INV-13**), the scene viewport, the deck. The parts are separated by 1 px rules in `--ls-color-rule`; none has an outline of its own.
- **LSN-4** **Deck.** The deck is the transport. It sits on `--ls-color-canvas` and has two rows: the route (**LSN-5**) and the controls (**LSN-6**).
- **LSN-5** **Route.** Every step is a stop on one line, grouped under its part's name in the zone-label type role (Stakes, Naive, Break, Fix and so on). A stop that is done is a disc filled `--ls-color-ink`. A stop to come is a ring with a 1.5 px outline in `--ls-color-muted`. The current stop is 1.5 times larger, filled `--ls-color-accent` with its `--ls-color-accent-ink` outline (**PAL-17**). A step with a predict question is a diamond in each of the three forms. So position, size and shape carry the route, and colour only repeats them. For assistive technology and the keyboard the route is the one scrubber: a single slider with the keys of the [key map](#key-map) and a value text of "Step 4 of 18" and the step's title. Each stop is also a pointer target of 28 by 24 px that seeks to its step; a stop is not a tab stop and is hidden from assistive technology, because the slider, the Back and Next buttons and the step titles of the script (**LSN-10**) give the same jump with 44 px targets (**A11Y-27**). The route grows and fills by `transform` and `opacity` over `--ls-motion-quick`. From 640 px the route never scrolls, and a stop is 24 by 24 px or more. Where the card is too narrow for the names of all parts, the parts that have no room go to a second row. A part is never divided (P1-258). Below 640 px it scrolls sideways inside itself and keeps the current stop in view (**A11Y-30**).
- **LSN-6** **Controls.** In this order: Restart (icon only), Back, Play or Pause (an accent button 112 px wide with its plate), Next (ink outline), speed (one segmented control: 0.5×, 1×, 2×), Follow (icon only, with its name as a tooltip; **CAM-6**), Transcript, Compare, "More" (icon only) and Full screen (icon only; **FSV-1**). Every control is at least 44 px high (**A11Y-27**). "More" is a menu button; its menu holds the key list, "Move the view" (**CAM-15**), "Fit view", "Zoom in" and "Zoom out", "Whole scene" while the scene is cropped (**RSP-8**, a later task), the fault deck's entry (**FLT-11**), and the seed field in a lesson that declares a race (**FLT-9**). Below 640 px every button but Play shows its icon only (**A11Y-14**). Below 360 px Play shows its word only, so that the controls stay in two rows, and Transcript and Compare move into "More". The `?` key and the help link stay where **A11Y-29** puts them. The timeline's entry joins the menu with the task that builds it (**TL-15**).
- **LSN-7** **Rail.** The rail holds the step card first and the customer-app pane second. The step card has the ink outline and a plate, and shows the label row, the title and the body as **CARD-2** gives them. The predict question, when one is in view (**PRD-25**), is the lower part of the step card: same box, under a 1 px dashed rule (`--ls-dash-zone`, `--ls-color-zone-rule`), at every width. It stays site HTML outside `<sd-player>`, and the document order is card, question, pane (**LAY-2**). The pane is a secondary panel (**ID-27**) with the phone of **PANE-1** beside its caption.
- **LSN-8** **Hop list** (P1-153). Under the bench, in the stage column: the last five hops of the run so far, newest first. A hop is one message: its number in the run, "from → to" by actor name, the packet label with its amount, and the latency of **NEP-34**. A lost message shows the cross glyph and the word "lost" in `--ls-color-failed` in place of the latency. A new row fades in and drops 6 px over `--ls-motion-quick`. The list is derived only from trace events already played, so a seek back shortens it. It is not a live region: the step announcement and the transcript already speak. With script off it is not shown, and the static script and the transcript carry the same facts. The toy page has no hop list (**PERF-10**).
- **LSN-9** **Run meters** (P1-153). Beside the hop list, under the rail: three meters, elapsed simulated time, messages sent and money moved, by the definitions of **TL-13**. Each is a label, a number in the amount type role and a bar 4 px high whose length is the value as a share of the value at the end of the run. A number changes by a crossfade and never counts (**MOT-9**); a bar changes by a cut in every motion mode: its value is held in the SVG `transform` attribute (**MOT-20**) and nothing plays. The bars are hidden from assistive technology; the numbers are text. The specification's "money debited" is not used: "money moved" already has a definition. The toy page has no run meters (**PERF-10**).
- **LSN-10** **The script.** The static step text, which is the whole lesson with script off, is a reading list in two columns at 1000 px and wider: the part's title, sticky at the left with its step count, and its steps at the right as number, title and body, separated by 1 px rules and with no card boxes. Below 1000 px it is one column. The current step has a `--ls-color-card` fill and a 4 px bar in `--ls-color-accent` with its `--ls-color-accent-ink` edge at its start. With script on, a step's title is a button at least 44 px high that seeks the player to that step. Each item keeps the order of **COM-5**. The outcomes checklist (**CARD-7**) and the fixed sentence of the simplified model (**SMP-2**) come at the end of the script.
- **LSN-11** **First frame.** Before the first play the page shows the scene at rest, step 1 in the step card, and one "Play the lesson" button centred over the scene viewport: an accent button with its plate. It is the only HTML over the scene at that time (**CAM-13**), it is in the tab order straight after the page's head, and it is removed at the first play, the first seek or the first use of compare mode, by any means. If the button holds focus when it is removed, focus moves to the deck's Play or Pause button. The lesson still opens paused (**MOT-12**), and the first frame is still the build-time still of **PERF-6**.
- **LSN-12** **What leaves the default view.** The Gantt timeline (**TL-15**), the seed form (**FLT-9**), the fault deck's notice (**FLT-11**) and the checklist beside the scene (**CARD-7**) are not in the default view. Nothing they said is lost: each has the place its rule names.
- **LSN-13** **Part panels** (P1-26). In the script, three kinds of content sit in a panel with the card radius and the card plate (**ID-24**, **ID-25**). The trade-off table has the ink outline; the other two have the 1 px `--ls-color-rule` outline (**ID-27**). A row or a note starts with a glyph in `--ls-color-card` on an ink tile, as a node does; the glyph is decorative and carries no state. The head of the trade-off table shows "Indicative" as a chip and ends with the double rule of its card type; the head of the "do not use" list ends with the dotted rule (**CARD-3**). The table is a real table with column and row headers. Below 640 px each row is a name with its value under it, and its roles keep the table's semantics. The last compliance note of a lesson ends with the disclaimer of [`docs/disclaimer.md`](disclaimer.md), word for word, so the part shows it once. It is in the control type role and `--ls-color-muted`; nothing can turn it off. A step of these parts with no table or no list stays plain prose. The print form is in **LSN-16**.
- **LSN-14** **Lesson route** (P1-252). A lesson page must end with the lesson route: two cards, then a rail of the Release 1 lessons in the order of the plan. It is HTML and CSS with no script. A card is a link to the nearest published lesson on its side, with its label, title, code and duration. A side with no lesson has no card. The rail has one stop for each lesson, with its code, its title and one word or time under it. A published stop is a ring of 20 px in ink, and its whole box is the link. A planned stop is a ring of 12 px in `--ls-color-muted` with the word "Planned". The stop of this lesson is 1.5 times larger, has the accent fill (**PAL-17**) and the words "This lesson", and is not a link. The line from the first stop to this lesson is ink, `--ls-stroke-lit`. It shows a place on the route, and never what the reader has read. The rail has rows of seven from 1200 px, rows of six from 800 px, rows of four from 640 px, so that no name breaks inside a word, and a list of rows below 640 px. Nothing moves until the reader acts. While the next card has the pointer or the focus, the line runs from this stop to the next published stop over `--ls-motion-quick`, and then that stop grows by a fifth. The previous card grows its stop in the same way. A card lifts as a lesson card does (**HOME-10**). In reduced motion the line lights at once, and nothing lifts or grows. Print leaves the route out.
- **LSN-15** **Decide card** (P1-27). In the script, a decide step must be a panel (**LSN-13**) with the ink outline. It shows the situation, then the question in the strong weight. The dotted rule of its card type (**CARD-3**) is under the question. The answer and its reason are in a native disclosure closed when the page opens. Its label is "Show the answer", and "Hide the answer" while it is open. The text divides at its one question mark, and no word changes. A step that has not exactly one question mark, or that has no answer after it, stays plain prose. The card has no script, and it scores and stores nothing. The answer rises 8 px and fades in over `--ls-motion-quick`; in reduced motion it only fades, over `--ls-motion-instant`. In print the answer shows under the label "Answer", and the control does not. The build cuts the text that the player gets at the question. So the step card, the live text and the transcript of the player show the situation and the question, and never the answer. The answer is only in the script, and the player says so after the question: "The answer is in the lesson text."
- **LSN-16** **Decision card for print** (P1-254). A printed lesson page must be one page, on A4 and on US Letter paper. It has the title and the meta line, the part "What is at stake", the design, the trade-off table, the "do not use" list and the decide questions with their answers. The design is the part "The fix"; a lesson with no fix prints its naive design. The model sentence (**SMP-2**), the disclaimer, the trademark line and the licence end the page. Nothing else is printed: no player, no menu, no other step, no predict question and no text form of the app. The build marks the steps from their parts, and the external stylesheet does the rest, with no script. The card has two columns, text of 12 px or more and margins of 9 mm. It is black on white in both themes. No meaning depends on a fill, and a tile has an outline and no fill, so its glyph shows with and without printed backgrounds. A step is never cut between two columns.

### Full screen

A reader can put the lesson on the whole screen while it runs (P1-152). The style sheet is `packages/site/src/styles/full-screen.css`.

- **FSV-1** **Button and key.** The deck must have a Full screen button after "More", and the key `W` must do the same. The two open the view and leave it. Escape leaves it too, because the browser does that.
- **FSV-2** **Contents.** The view must hold all parts of the bench: the strip, the scene, the controls, the step card, the question, the message inspector, the fault deck and the customer's app. The page asks the browser for full screen on the bench, and not on the player alone.

| Window                                                 | Layout                                                                                                                                                                     |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 5:4 or wider                                           | The stage card is at the left and does not move. The cards are in a column at the right, 320 to 480 px wide, and the column scrolls                                        |
| Narrower than 5:4                                      | The stage card is at the top and does not move. The cards scroll under it                                                                                                  |
| 5:4 or wider, 520 px high or less: a phone on its side | The first layout. The gauge and the names of the parts do not show. The controls are icons in one row. Below 900 px the speed and Follow do not show; they are on the page |
| Compare mode                                           | The deck is a bar at the bottom and does not move. The two scenes, the strip and the cards scroll above it. From 1000 px the strip is at the left of the step card         |

- **FSV-3** **Size.** The scene must have the largest size that the window permits, with the controls always in view. It can be wider than 1920 px (**RSP-2** gives the limit on the page). Where its card is narrower than 864 px, the camera crops it (**ID-7**). The view must not scroll sideways.
- **FSV-4** **State.** The button must say what a press does: its name is "Full screen", then "Exit full screen", and its icon changes too. Play must go on when the reader opens or leaves the view: no pause, no seek and no new start. When the reader leaves, the focus must go to the button.
- **FSV-5** **Focus.** Nothing behind the view can have the focus. Tab goes around the controls of the view, and the button, `W` and Escape leave it, so there is no trap (**A11Y-24**). The key list and the transcript open on top of the view.
- **FSV-6** **No support.** Safari on an iPhone cannot put an element on the whole screen. There the button must not show, and `W` must do nothing.
- **FSV-7** **Panels.** In the view the message inspector and the fault deck are cards of the column at each width, and not a sheet (**INS-7**, **FLT-11**), because a sheet covers the controls.
- **FSV-8** **Cost.** The view must add no work to the frame of a step. The browser and the style sheet do the layout.

## Cloud view

ADR-017, built by P1-305 (the box) and P1-306 (the site). A lesson has four views: General, AWS, Azure, Google Cloud. Each view is a static page. A General page changes only where **CLD-1** to **CLD-4** say so.

### The control

- **CLD-1** **Form.** The control must be a `nav` with the accessible name "Cloud" that holds one list of four links, in this order: General, AWS, Azure, Google Cloud. It has no script, no `button` and no `select`. The list is one group with the form of the theme switch: a `--ls-stroke-line` outline in `--ls-color-ink`, `--ls-radius-control`, a `--ls-color-card` fill, and a 1 px `--ls-color-rule` line between two links. The group must not clip its content, so that a focus ring shows. A link uses the control type role in `--ls-color-ink` with no underline. Each link is 44 by 44 px or more (**A11Y-27**), with `--ls-space-12` of padding at its sides, and `--ls-space-8` below 640 px. From 360 px a link name never breaks. Below 360 px it can use two lines, with `--ls-space-4` of padding, for wide text spacing (WCAG 1.4.12). The word "Cloud" shows before the group in the data type role and `--ls-color-muted`, hidden from assistive technology, because the `nav` has the name. Below 640 px the word does not show.
- **CLD-2** **Current view.** The link of the view of the page must have `aria-current="page"`, a `--ls-color-ink` fill and `--ls-color-canvas` text (16.3:1 in Sheet, 15.2:1 in Vault). It stays a link. Its weight does not change, so each link has the same place and width on the four pages. Under the pointer, a link that is not current has a `--ls-color-band` fill. A link with keyboard focus has the ring of **A11Y-25** and is drawn above the links beside it. The control uses no accent, no state colour, no logo and no brand colour.
- **CLD-3** **Place on the home page.** The control must come in the document between the head of the lessons section and the lesson path. It shows on the General home page and on each cloud home page. From 640 px it is in the row of the first group name, at the end of the row, and its top edge is in line with the top edge of the name. The control and the path share one grid row, so the path does not move: the General home page keeps its height. Below 640 px the control has a row of its own above the first group name, as wide as the shell, and each link grows to fill the row. This adds 78 px to the page.
- **CLD-4** **Place on the lesson page.** In the head (**LSN-1**) the order in the document and on the page must be: back link, code and title, control, meta line. From 1000 px the control is at the end of the row of the title, and the meta line is the next row. A title that leaves no room moves the control to the next row, before the meta line. Below 640 px the control has a row of its own between the title and the meta line, as wide as the shell, and each link grows to fill the row. The head of a General page grows by one row: 22 px at 1280 px, 50 px at 768 px and 46 px at 375 px.

### The box

- **CLD-5** **Three forms.** In a cloud view a box must have one of three forms. (1) Service: line 1 is the label of the service, line 2 is the General name of the box (the job). (2) Your code: line 1 is the General name, line 2 is "Your code". (3) Kept name: one line, drawn as today (**NEP-2**). The compiled lesson gives forms 1 and 2 as `name` and `job`; the renderer does not know which of the two it draws. A box of a General page, and a box with no `job`, has form 3 and must not change by one pixel. The icon, the tile, the size of the box, the chip and the table do not change in any form. A page with a box of form 2 must say what the words mean before the scene: "“Your code” on a box: no service of this cloud does this job. Your team builds it." The sentence is the last item of the meta line of the head, in the data type role.
- **CLD-6** **Type.** Line 1 uses the node-name type role as today: 14 / 20, and 12 / 16 below scale 0.86, weight 600, `--ls-color-ink`. Line 2 uses the 12 / 16 form of the node-name role at each scale, in `--ls-color-muted` and `--ls-weight-regular`. Muted on the card is 6.76:1 in Sheet and 7.32:1 in Vault. In a dimmed box the two lines take `--ls-color-dim` (**PAL-12**), 5.36:1 and 4.96:1. Each line has 20 characters at most (**NEP-4**) and gets the fit of the name (WCAG 1.4.12). No line is cut, and no line has an ellipsis.
- **CLD-7** **Baselines.** The two lines start at the x of the name today: 48 px in a node, 42 px in a store. Let h be the height of the name row in px: 64 at scale 1, 46 at scale 0.72. The baselines must be:

  | Case                  | Line 1 (name) | Line 2 (job) | Row 64 | Row 46 |
  | --------------------- | ------------- | ------------ | ------ | ------ |
  | One line, as today    | h / 2 + 5     | none         | 37     | n/a    |
  | One line, below 0.86  | h / 2 + 4     | none         | n/a    | 27     |
  | Two lines             | h / 2 − 4     | h / 2 + 13   | 28, 45 | n/a    |
  | Two lines, below 0.86 | h / 2 − 1     | h / 2 + 13   | n/a    | 22, 36 |

  A node and a store use the same values. The icon tile stays in the middle of the row. In compare mode the names are larger (**CMP-12**), so line 2 is 3 px lower. In each case line 1 is 2 px or more below the chip, which ends 10 px below the top edge (**NEP-7a**).

- **CLD-8** **Hidden rows.** The count of hidden rows of a store (**NEP-12**) must be on the baseline of line 1. The two lines end 4 px before the count, or 8 px inside the box when there is no count. One room value serves the two lines.
- **CLD-9** **Chip reference.** The reference of a chip keeps its place (**NEP-7a**). Below scale 0.95 it is at the height of line 2, so the two must not meet. For each box with a job and each reference that a run of the lesson gives it: 7.9 × the characters of the job + 4 + 8.64 × the characters of the reference must be 138 or less in a node, and 201 or less in a store. The values are the advances with the text spacing of WCAG 1.4.12, at scale 0.72. With a key reference of 6 characters (`k:3f9a`), a job has 10 characters at most in a node and 18 in a store. A row of the cloud file that breaks this limit must not be merged: the content task of the lesson checks each run. No renderer code does this check.
- **CLD-10** **Markup and classes.** Line 2 must be one more `text` element, written directly after the name, by a second call of `nameText` with the job, the same x and room, and the compact form. So line 2 has the classes `ls-node__name ls-node__name--compact` and no class of its own. The style sheet finds it as `.ls-node__name + .ls-node__name` and sets only `fill` and `font-weight`. The job is set as text content only.
- **CLD-11** **Names for assistive technology.** The accessible name of a box with a job must be: name, job, zone, state (**A11Y-12**), for example "API Gateway, API gateway, Services zone, state: timeout". The job takes the place of the icon word. A job that repeats the service name is said one time, as an icon word is: "API Gateway, Services zone". The transcript, the timeline, the hop list and the live text use the one actor name of the page, which is line 1.

### The claim sentence and the fixed sentences

- **CLD-12** **Claim sentence.** A claim that is not `same` (ADR-017 rule 8) must show as one more paragraph at the end of the body of its step card, and of the same step in the script (**LSN-10**). The build adds it as a prose block, so the player and the site need no code and no markup for it. It is in the body type role, with no label, no box, no glyph and no colour of its own. The sentence must begin with the label of the service as it is on the box, then a colon: "API Gateway: a usage plan limit is a target, not a hard limit." The lesson's own body keeps its limit of 60 words (**TYP-6**), and the sentence is 20 words at most, so a card on a cloud page has 80 words at most. The live text and the transcript read it with the body.
- **CLD-13** **Same design.** A cloud page of a lesson that the cloud file marks `same` must show the fixed sentence "This design is the same on each cloud." in two places: as the item before the "Simplified model" tag in the meta line of the head, in the data type role of that line, with no outline; and as the body of the part "On the three clouds" (**CLD-14**), in the body type role. Such a page has no table.
- **CLD-13a** **No verified names.** A cloud page that shows the General names must show the fixed sentence "This lesson does not have verified cloud names yet. It shows the General names." in the meta line, in the place of **CLD-13**. There are two causes: the cloud file has no row for the lesson, or a row has no verified claim (ADR-017 rule 9). In the first case the page has no table. In the second case its table stays.

### The table

- **CLD-14** **Place.** A cloud page with a table or with the sentence of **CLD-13** must have one more part at the end of the script, after the outcomes and before the sentence of the simplified model: a part with the heading "On the three clouds" in the part-title form of **LSN-10**. A General page does not have this part. The table is in a panel of **LSN-13** with the 1 px `--ls-color-rule` outline, as wide as its column.
- **CLD-15** **Columns and rows.** The table must be one real `table` with a hidden caption, four columns and two row groups. The columns are: Job, AWS, Azure, Google Cloud, always in this order. Group 1 has one row for each job of the lesson; the row header is the General name of the box. Group 2 starts with a row "In the runs" that spans the table, then has one row for each behaviour of the cloud file; the row header is the name of the behaviour. Column headers and the "In the runs" row use the zone-label type role in `--ls-color-muted`. Row headers use the control type role at weight 600. Cells use the control type role and start at the top.
- **CLD-16** **A cell.** A cell must show these lines, top to bottom, and leave out a line that has no data.
  1. In group 1: the official name of the service, weight 600. For `own_code`: "Your code", then "This cloud has no service for this job." in `--ls-color-muted`.
  2. In group 2: the claim. `same` is the plain sentence "As the lesson shows." `differs` is the tag "Differs", and `absent` is the tag "Not in this service"; then the sentence of the claim in `--ls-color-ink`. A tag has the form of the status badge: a 1 px ink outline, `--ls-radius-chip`, 12 / 16, weight 600, no glyph, no state colour.
  3. The setting, in `--ls-color-muted`.
  4. One line in the data type role: the link "Source", then the check date as `YYYY-MM-DD` in a `time` element, in `--ls-color-muted`. The link is 44 by 44 px or more. Its accessible name adds the cloud and the row: "Source: Amazon API Gateway". The date has the hidden word "Checked" before it.
     A cell with no verified row shows only "Not verified" in `--ls-color-muted`.
- **CLD-17** **Cloud of the page.** The column of the cloud of the page must have three signs: the words "This page" under the cloud name in its header; a `--ls-color-band` fill on its header and cells; and an ink bar of `--ls-stroke-lit` at the start edge of each. The words carry the meaning; the fill and the bar repeat it. Muted text on the band is 5.44:1 in Sheet and 6.67:1 in Vault. No `--ls-color-dim` text is on the band (**PAL-18**). The column order does not change.
- **CLD-18** **Notes and the last line.** The notes of the cloud file (3 at most) must come under the table in the panel: the cloud name at weight 600, the text, then the source line of **CLD-16**. The panel must end with this text, in the control type role and `--ls-color-muted`: "No test of this site runs in a cloud account. Each statement comes from the documentation of the provider. Each date is the day of the last check." Nothing can turn it off.
- **CLD-19** **Below 640 px.** Each row must become a block: the row header, then the three cells one under the other, in the column order. The column headers go out of view and stay for assistive technology, and the table keeps its roles (`table`, `row`, `rowheader`, `cell`), as the trade-off table does (**LSN-13**). Each cell starts with its cloud name in the zone-label type role, hidden from assistive technology; the cell of the cloud of the page adds "· This page" and keeps its fill and bar. A dashed 1 px `--ls-color-rule` line is between two cells, and a solid 1 px ink line ends a row. Nothing scrolls sideways.
- **CLD-20** **Print.** A printed cloud page must have two pages at most (**LSN-16**). Page 1 is the decision card of the General page, and its head adds "Cloud" and the name of the view in the place of the control. Page 2 starts with the table across the two columns, then has the closing lines of **LSN-16**. The table prints at 12 / 16 with its outline, no fill and no bar; the words "This page" stay. Its first column is 16% wide, and each cell is one paragraph. The link "Source" does not print; the date does. The printed General page does not change and shows no control.

### The home card

- **CLD-21** **Service line.** On a cloud home page a lesson card must show one line between its title (or its summary on the wide card) and its facts line: the labels of the services on the boxes of that lesson for that cloud, in scene order, each one time, 3 at most. "Your code" is not a label. The line uses the data type role in `--ls-color-ink`, with " · " in `--ls-color-muted` after each label but the last. With more than 3 labels the line ends with "and {count} more" in `--ls-color-muted`. A label never breaks; the line can wrap between labels. The line starts with the hidden word "Services:". The preview, the amount and the other lines of the card do not change (**HOME-9**).
- **CLD-22** **Card with no service.** The card of a lesson of **CLD-13** must show the fixed sentence "This design is the same on each cloud." in the same place, role and `--ls-color-muted`. The card of a lesson of **CLD-13a** shows no line. A card on the General home page shows no line.

### Limits

- **CLD-23** A service name must be plain text. No part of the cloud view may use a logo, a provider icon, a provider colour, a new token, a new icon, a new type size or the accent. The trademark line of the footer is on each page.
- **CLD-24** No part of **CLD-1** to **CLD-22** may need script, but the stored selection and the step in the link of P1-306, which change only the `href` of the four links. With script, a link keeps the step in view, and the page opens at that step with its scroll place at the top.

## Payload inspector

Added by P1-278 for slice 1 of the payload inspector. Each rule here is **pending**: it binds no component until its task merges. P1-280 builds the panel, P1-281 puts it on the page, and P1-284 builds the marks. The worked design is in [`design/payload-inspector.md`](design/payload-inspector.md): the layouts at each width, the marked steps, the interface texts and the size allowance.

The panel shows one message of the current step. In slice 1 a message has five fields (`op`, `ref`, `key`, `amount`, `attempt`) and two flags (`injected`, `duplicate_of`).

### Where it shows

- **INS-1** The inspector must show only in a lesson that has a step with `inspect = true`. A lesson with no such step must have no button, no panel, no sheet and no inspector script.
- **INS-2** The step card must show the "Inspect message" button only on a marked step. In compare mode it must not show on a step where neither design has a message. An open panel stays there and says so (**INS-16**). The button is under "What changed". It is an outline button, 44 px high, with its glyph and its words. It has `aria-expanded` and names the panel with `aria-controls`.
- **INS-3** The panel must not be a modal dialog. It has no scrim and no focus trap. The reader can play, pause and step while it is open.
- **INS-4** The page must build the panel at the first open. A closed panel must add no node, no listener and no timer.

### Layout

- **INS-5** The panel must be one box: `--ls-color-card` fill, `--ls-stroke-line` outline in `--ls-color-ink`, `--ls-radius-card`. It has no plate. Its parts, from the top: the head (the name "Message inspector", Pin, Close), the route line, the meta line, the tools row, the field table.
- **INS-6** **Side pane.** At 1000 px and wider the panel must be in the rail, after the step card and its question and before the customer-app pane. The customer-app pane goes one place down. The panel is as wide as the rail, 320 to 480 px. It must not cover the scene, the deck or the step card. When it opens, the page scrolls only as far as the panel needs to be whole in the window.
- **INS-7** **Bottom sheet.** Below 1000 px the panel must be a sheet at the bottom of the window, at the full width of the window. It is at most half of the window high and at most 420 px. Its contents scroll inside it, and its head stays in view. Its top corners have `--ls-radius-card`, and only its top edge has the outline. Its contents are at most 640 px wide and stand in the middle. When it opens, the page scrolls so that the scene viewport ends at the top edge of the sheet. While it is open, the page has free space at its end as high as the sheet, so the reader can scroll each part of the page above the sheet (**A11Y-26**).
- **INS-8** **Compare mode.** At 1000 px and wider the panel must be in the second column of the row under the stage card, beside the step card. The customer-app pane goes under the panel. Below 1000 px the panel is the sheet. The panel shows one design at a time. From 768 px the tools row has a control with two buttons, one for each design, and the pressed button names the design that shows. Below 768 px the panel shows the design of the open tab, and the meta line starts with its name.
- **INS-9** The document order must be: step card, question, panel, customer-app pane. It is the same as the visual order at each width (**CMP-11**).
- **INS-10** Nothing may scroll sideways at any width from 320 px: not the page, and not the panel (**A11Y-30**). The panel is not an exception of **A11Y-30**.
- **INS-11** Each text of the panel must be 12 px or larger, and each control must be 44 by 44 px or larger (**TYP-4**, **A11Y-27**). The panel must stay readable at 200% text size: no box has a fixed height.

### The parts

- **INS-12** **Head.** The name is in the zone-label type role and `--ls-color-muted`. Pin is a toggle button with `aria-pressed`. Close is a button with the cross glyph and the name "Close the message inspector".
- **INS-13** **Route line.** The names of the sender and the receiver, with the arrow glyph between them, in the node-name type role. The text for a screen reader is "From (sender) to (receiver)". A long name goes to a second line.
- **INS-14** **Meta line.** "Request" or "Reply", then the simulated send time, in the data type role and `--ls-color-muted`. A flag or a lost message adds a fault tag in the form of **FLT-5**: `INJECTED`, `DUPLICATE` or `LOST`, in ink, never in a state colour. One sentence under the line says what the tag means.
- **INS-15** **Tools row.** Two buttons, "Previous message" and "Next message", with the count "Message 1 of 2" between them. They move through the messages of the step in trace order. After the last message of a step, "Next message" goes to the next step. Before the first one, "Previous message" goes to the step before. At the first message of the first step, "Previous message" is disabled. At the last message of the last step, "Next message" is disabled. A disabled button has `aria-disabled`, stays in its place and keeps the focus. So a reader of the sheet can step with the deck out of view.
- **INS-16** **Follow and pin.** The panel must show the first message of the current step, and it must change when the step changes. While Pin is pressed, the panel keeps its message, the two buttons of **INS-15** are disabled, and a status line says "Pinned at step 6. The panel keeps this message." On a step with no button, an open panel says "This step has no message to inspect." in place of the route line, the meta line and the field table. The tools row stays, with no count. "Previous message" goes to the step before and "Next message" goes to the next step, with the limits of **INS-15**. Pin is disabled there, because the panel has no message to keep.
- **INS-17** **Field table.** A real table with a caption and two column headers. The caption and the headers are for a screen reader only. Slice 1 has five rows in this order: Operation, Reference, Idempotency key, Amount, Attempt. A field that the message does not carry keeps its row and says "Not in this message" in `--ls-color-muted`. So the panel has the same height for each message. The name of a field is in the control type role. A value is in the amount type role.
- **INS-18** **Long values.** A value must show whole at each width. It goes to a new line at any character. The panel must never cut a value, never end it with an ellipsis and never scroll it sideways.
- **INS-19** **Value detail.** The name of a field that the message carries is a button with `aria-expanded`. Its pointer target is the whole row. The detail opens under the row and shows the type (Text, Whole number or Money) and the name of the field in the trace. For money it also shows the display form and the wire form. More than one detail can be open. The amount comes from `formatAmount`. For a message with content the detail starts with the field note of the lesson, when there is one, in the text type role at the full width. It ends with "Set by", in place of the name in the trace.
- **INS-20** Each name and each value must reach the page as text. The panel has no HTML sink (**PERF-5**).

### Marks

P1-284 builds the marks. They need a message with content (trace contract 1.3). A message without it shows none.

- **INS-21** A changed field must show a mark: a sign on an ink tile, and a word in the chip type role. Added is the plus sign and "Added". Changed is the tilde and "Changed". Removed is the minus sign (U+2212) and "Removed".
- **INS-22** A mark must never use colour only. The three marks have the same colours. The sign and the word carry the mark (**A11Y-31**).
- **INS-23** The mark is on a `--ls-color-mark` fill with `--ls-radius-chip`, as a marked fact is (**TYP-16**), and its text is `--ls-color-ink` (**PAL-18**). A marked row has a bar 3 px wide in `--ls-color-ink` at its start. In forced-colours mode the bar is a border.
- **INS-24** A changed field shows the new value, and under it the old value after the word "Before:" in `--ls-color-muted`. A removed field shows its old value with a line through it. A screen reader hears the mark as the first word of the row: "Removed, Idempotency key, k-1578".
- **INS-25** A summary line above the table gives the base and the totals: "Compared with the message before it. Added: 1. Changed: 2. Removed: 1."

### Keys, focus and speech

- **INS-26** The `I` key must open and close the panel on a marked step, under **A11Y-21**. Escape closes the open panel. The key list gets the row "Open or close the message inspector".
- **INS-27** While the focus is in the panel, the key map of the player must act as it does while the focus is in the player. So the arrow keys step and the panel follows. This is an addition to **A11Y-21**. The panel binds no other key.
- **INS-28** When the panel opens, the focus must move to its name. When it closes, the focus must go back to the "Inspect message" button. If that button is not on the page, the focus goes to the Play or Pause button of the deck (**A11Y-24**).
- **INS-29** The panel must be a region named "Message inspector". The tab order in it is: Pin, Close, the design buttons, the two message buttons, then the field buttons from the top.
- **INS-30** The panel must have one polite status line of its own. It speaks only after the reader uses a control of the panel: "Message 2 of 2. Pay, from API gateway to Payments service." It says nothing when a step starts, because the step announcement speaks then (**A11Y-16**). It is silent while the scrubber moves (**A11Y-19**).
- **INS-31** The transcript carries the same facts. Each message row of a marked step gets an "Inspect" button, which closes the transcript and opens the panel on that message.
- **INS-32** A packet and an edge must stay out of the keyboard focus order.

### Motion and themes

- **INS-33** The side pane must open as a card changes: it fades in and rises 8 px over `--ls-motion-quick` (**CARD-5**). The sheet slides up from the bottom edge over `--ls-motion-quick`. A close has no motion. Only `transform` and `opacity` move (**MOT-8**).
- **INS-34** In reduced motion the panel must only fade in, over `--ls-motion-instant`. Nothing slides or rises, the page scrolls with no animation, and a new mark has no flash.
- **INS-35** The panel must use only tokens, and it adds none. It must pass **A11Y-32** in Sheet and in Vault. In print it does not show.

### Size

- **INS-36** The panel script must load at the first open, as its own script (**PERF-8**). Its ceiling is 6,000 B, and the ceiling of its hook in the script of the first frame is 600 B. The limits of the first frame and of all script (75,000 B) still bind. The style sheet of the panel is linked only on a lesson with a marked step.

## Performance budget

The budgets are the plan's. This section adds how the design keeps inside them.

| Budget                     | Limit                                                      |
| -------------------------- | ---------------------------------------------------------- |
| Main-thread work per frame | 8 ms or less unthrottled; 16 ms or less at 4x CPU throttle |
| Frame rate                 | 60 fps on a 2019 mid-range laptop (manual release check)   |
| CPU when paused            | No timer and no animation frame running                    |
| Lesson page transfer       | 300 KB gzipped or less, excluding fonts                    |
| Script, first load         | 60 KB gzipped or less                                      |
| Script, all, with features | 75 KB gzipped or less (ADR-014)                            |
| Simulation WASM            | 150 KB gzipped or less for the WASM one lesson loads       |
| Lesson data                | 20 KB gzipped or less per lesson                           |
| JS heap on a lesson page   | 50 MB or less after ten replays                            |
| Scene complexity           | 400 SVG elements or fewer; 12 or fewer animating at once   |
| Simulation run             | 50 ms or less per scenario in the browser                  |
| Fonts                      | 70 KB or less for Latin, three files                       |
| First render               | Static first frame visible before the WASM loads           |

- **PERF-1** A scene must hold 400 SVG elements or fewer, counting every element inside the scene's root, including symbols in use and pattern definitions.
- **PERF-2** A component must stay inside its element allowance: node 12, with its plate and tile; store node 14 plus 7 for each row; rail 6 at rest and 12 while lit, with its clip and flow dashes; packet with its tags 12; zone 3; latency badge 3; ring 1; regulated-scope region 4; order badge 3; pattern definitions 28 in all (the hatch and up to eight key patterns). The prototype measured at most 231 elements and 6 animations at once on B1; the renderer's own count is the gate, and P1-151 states it (Live Rails, P1-151: until then node 9, store node 12 plus 6 a row, edge 4, packet 10, zone 2).
- **PERF-3** A sprite's device-size scaling must be computed when the scene's size changes, never per frame.
- **PERF-4** The hatch and the key swatches must be SVG patterns defined once per scene: one hatch, and for each key pattern in use an ink pattern and its `dim` twin, eight key patterns at most. The icons and glyphs must be `<use>` references to the one sprite.
- **PERF-5** No element may carry a `style` attribute, and no style may be set through script. State is expressed by classes and data attributes that the token stylesheet styles.
- **PERF-6** The first frame of every lesson must be meaningful as a still: all nodes, edges and zones, with no state. It is rendered at build time by the same renderer.
- **PERF-7** No filter, mask, blur, blend mode or `foreignObject` may be used in a scene.

### Script size plan (Live Rails)

This plan is for row 1 of the script budget, the first load. [ADR-014](adr/ADR-014-two-row-script-budget.md) adds row 2 for the scripts that a page loads when the reader opens a feature. The limit of 60,000 B of player JavaScript per page is unchanged, and no task edits `tools/budget/budgets.json`. Measured on `ebc8917`: A1, A2 and B1 54,146 B each, toy 59,231 B, home 49,301 B.

- **PERF-8** A feature that not every page needs must be its own script, emitted only on the pages that use it, with its own ceiling. The ceilings are: scene skin 600 B of growth in the core (P1-151); accent script 1,800 B and its hook in the core 200 B (P1-148; measured: the script is 1,798 B, and all accent support in the core, with the badge placement and the hop times, is about 323 B, so it is over this line by about 123 B); camera script 3,900 B and its hook 200 B (P1-147; it was 3,000 B, the lead added 300 B for the rules on focus and on cut chips, **CAM-9** and **CAM-14**, and slice 2 added 600 B for the drag, the pan keys and the pan buttons, **CAM-15**; measured: 3,900 B after P1-256, so it is at its ceiling); accents and camera in one script on a page that uses both, 5,900 B (P0-84 slice 3, a decision of the lead; measured: 5,816 B, and the two separate scripts had 6,119 B on the same page); hop list and meters 1,150 B (P1-153). The accent and camera scripts are emitted on lesson pages that carry no re-run script and on the home page. A ceiling is not a grant: the page limit binds first.
- **PERF-9** The timeline leaves the player core as its own script (P1-152), and the saving is measured before anything else in that task. After P1-152 a lesson page must be at or under 56,000 B and toy at or under 59,800 B. After every later task a lesson page must be at or under 59,800 B and the home page at or under 56,000 B (53,000 B before the camera). If the timeline split frees less than 3,500 B, the hop list ships only if the page stays at or under 59,800 B. A task that cannot stay under its line stops with `needs:lead`.
- **PERF-10** Toy carries the re-run script and has 769 B of room. It gets the skin and the page layout. It gets the accents and the camera only where the page stays at or under 59,800 B. It does not get the hop list or the run meters (P1-153). With them, the toy frame row at 1x rose.

## Examples

A worked reading of two steps, from the [`idempotent-retry`](contracts/examples/idempotent-retry.json) example trace, shows how the rules combine. The amount is 120.00 EUR.

Step "first-attempt" (a MECHANISM card):

1. A request packet, a slip with a chevron and the label `PAY`, leaves the Mobile app for the Payments API. It carries the amount tag `120.00 EUR` and the key tag `k:7f3a`. The two nodes and the rail are lit, and the two nodes have ink plates. The key store and the ledger are dimmed and have no plate.
2. The packet travels for 380 ms: 320 ms plus twice the 30 ms of simulated latency. It eases out on arrival and is absorbed over 120 ms.
3. After the 80 ms gap, a row fades into the key store over 240 ms, with a tick in its gutter. The mark is behind the row. Then the ledger posts `120.00` in the `Dr` column, and 80 ms later in the `Cr` column. The two legs share a `concurrent` group in the trace; the stagger is visual only, and the timeline joins them with a bracket. Both amounts are ink. Neither is red or green.
4. The first row of the invariant strip changes from a dash to a tick. Its value line reads: "Holds · 120.00 EUR, expected 120.00 EUR".
5. A response packet, a slip with a notch and the label `PAID`, leaves the Payments API. Its `drop` belongs to the next step, so it rests at the midpoint of its route, still in flight.

Step "reply-lost" (a FAILURE card, "The reply is lost", with a broken vermilion rule and a cross):

1. The resting packet loses its fill and takes a broken outline and a cross, over 120 ms. Nothing moves.
2. After the 80 ms gap, the rail shows a cross badge at the break. Its lit half takes the Failed colour.
3. The invariant strip still shows a tick. The money is safe and only the reply is lost. The client doesn't know that, which is what the next step is about.
4. In reduced motion the still frame is the same, with order badge 1 at the Payments API end of the route.
5. The transcript line reads: "33 ms. Message PAID from Payments API to Mobile app is lost (fault)."

The figures show each component in every state, in both themes. They are drawn at scene scale 1.

| Figure                  | Sheet                                                                      | Vault                                                                      |
| ----------------------- | -------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Node and store node     | [node-sheet.svg](design-language/figures/node-sheet.svg)                   | [node-vault.svg](design-language/figures/node-vault.svg)                   |
| State chips             | [chip-sheet.svg](design-language/figures/chip-sheet.svg)                   | [chip-vault.svg](design-language/figures/chip-vault.svg)                   |
| Edges                   | [edge-sheet.svg](design-language/figures/edge-sheet.svg)                   | [edge-vault.svg](design-language/figures/edge-vault.svg)                   |
| Packets                 | [packet-sheet.svg](design-language/figures/packet-sheet.svg)               | [packet-vault.svg](design-language/figures/packet-vault.svg)               |
| Money glyphs            | [money-glyphs-sheet.svg](design-language/figures/money-glyphs-sheet.svg)   | [money-glyphs-vault.svg](design-language/figures/money-glyphs-vault.svg)   |
| Invariant bar           | [invariant-bar-sheet.svg](design-language/figures/invariant-bar-sheet.svg) | [invariant-bar-vault.svg](design-language/figures/invariant-bar-vault.svg) |
| A whole scene           | [scene-sheet.svg](design-language/figures/scene-sheet.svg)                 | [scene-vault.svg](design-language/figures/scene-vault.svg)                 |
| Compare mode at 1200 px | [compare-1200-sheet.svg](design-language/figures/compare-1200-sheet.svg)   | [compare-1200-vault.svg](design-language/figures/compare-1200-vault.svg)   |
| Compare mode at 900 px  | [compare-900-sheet.svg](design-language/figures/compare-900-sheet.svg)     | [compare-900-vault.svg](design-language/figures/compare-900-vault.svg)     |
| Compare mode at 375 px  | [compare-375-sheet.svg](design-language/figures/compare-375-sheet.svg)     | [compare-375-vault.svg](design-language/figures/compare-375-vault.svg)     |

## Deviations and refinements

Before Live Rails, no plan value was contradicted except in the three deviations below. D3 goes further in journal form (R22). A refinement adds a value the plan left open. Live Rails changes plan values on purpose; [Amendments of 2026-12-21: Live Rails](#amendments-of-2026-12-21-live-rails) lists each one, and the plan's design section now points here.

### Deviations

| #   | Plan value                                                               | Measured                                                                                                     | This specification                                                                                                                                                                                                                         |
| --- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D1  | Ghost is "Muted at 60%" with an outline of 3:1 or better, in both themes | In Sheet, Muted at 60% over the canvas is `#98A1AB`: 2.41:1 on the canvas and 2.61:1 on a card. It fails 3:1 | Ghost in Sheet is Muted at 78% over the canvas, `#7D8793`: 3.36:1 on the canvas, 3.64:1 on a card and 3.12:1 on the band. Vault keeps 60% (`#626C78`)                                                                                      |
| D2  | The compare strip sits "between" the two designs                         | At 1200 px, a strip between two columns would leave each scene under 500 px wide                             | At 1200 px and wider the strip runs at full width directly under the two scenes. From 768 to 1199 px it sits between the stacked designs, as the plan says                                                                                 |
| D3  | The T-account is a "two-column mini table, Dr left, Cr right"            | One ledger node holds several accounts, and each `post-entry` names its account                              | The T-account has three columns: account, `Dr` and `Cr` (**MON-7**). `Dr` is still left of `Cr`, and the rule between them still forms the T. When an amount leaves too little width for an account name, the T becomes journal form (R22) |

D1 is the case the task's "Escalate if" names. The corrected value is proposed to the Product and Team Lead with this document and takes effect with the design sign-off.

### Refinements

| #   | Topic                                  | What this specification adds                                                                                                                                                                                                  | Why                                                                                                                                                                                                 |
| --- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Derived colour tokens                  | `dim`, `ghost` (as an opaque colour), `on-state`, `rule`, `zone-rule`, `hatch`, `band`, `focus-ring`, `scrim`                                                                                                                 | The plan fixes the role colours only. The task assigns the rest here                                                                                                                                |
| R2  | Dimming                                | A colour swap to `--ls-color-dim`, discrete, not an opacity                                                                                                                                                                   | The plan asks for a token that keeps text at 4.5:1. No opacity can do that for the teal at 4.83:1                                                                                                   |
| R3  | Frames and sprites                     | Text and small marks are drawn at device size; boxes and routes scale; the scene scale stays between 0.72 and 1                                                                                                               | The plan asks for viewBox scaling and for labels of 12 px or more. This is the rule that gives both                                                                                                 |
| R4  | Node sizes                             | Node 272 by 64 scene px; store node 352 wide, 96 + 24 × n high                                                                                                                                                                | The plan gives the radius and content only. The sizes hold a 20-character name at scale 0.72                                                                                                        |
| R5  | Zone layout                            | Zones are placed from the actors' `y` values; unused zones are not drawn                                                                                                                                                      | `lesson.toml` gives each actor a zone and a position, and no zone heights                                                                                                                           |
| R6  | Edge routing                           | A fixed four-step routing rule with at most two bends                                                                                                                                                                         | `lesson.toml` has no waypoints, and build-time and browser rendering must agree                                                                                                                     |
| R7  | State on edges                         | Colour and a glyph badge; the line style never changes with state                                                                                                                                                             | The line style already shows the channel type. A waiting async edge would lose it                                                                                                                   |
| R8  | Packet labels, shapes                  | The label is derived from `op`; the shape from the edge style and open requests                                                                                                                                               | The trace has no label or reply field                                                                                                                                                               |
| R9  | State vocabulary                       | A fixed list of state words and `op` words that select a palette role ([`kind-to-visual.md`](design-language/kind-to-visual.md#state-vocabulary))                                                                             | `state.to` and `op` are free slugs in trace version 1.0                                                                                                                                             |
| R10 | Amount format                          | Narrow no-break space for digit groups; full stop as decimal mark; U+2212 for minus; code after the amount in every locale                                                                                                    | Banking teams read mixed-locale documents. One unambiguous form avoids the comma and point confusion                                                                                                |
| R11 | Hold marker                            | `[120.00 EUR]` with the currency code inside the brackets                                                                                                                                                                     | The plan's example `[120.00]` omits the code that its own rule requires after every amount                                                                                                          |
| R12 | Key tag                                | The hash is the last four characters of the key; at most four patterns per scene                                                                                                                                              | The plan gives the form only                                                                                                                                                                        |
| R13 | Font files                             | Three files: Sans 400 and 600, Mono 400                                                                                                                                                                                       | Keeps the 70 KB Latin budget reachable for P0-09                                                                                                                                                    |
| R14 | Card accents                           | Rule style and glyph per card type; a state colour for FAILURE only                                                                                                                                                           | "Colour carries state, never identity" applies to card types too                                                                                                                                    |
| R15 | Keys                                   | End, Escape, Enter, and the scrubber and selector keys, added to the plan's list                                                                                                                                              | Needed for a complete key map with no trap and no drag-only action                                                                                                                                  |
| R16 | Travel time                            | 320 ms plus twice the simulated latency, clamped to 900 ms                                                                                                                                                                    | The plan says "scaled from simulated latency, then clamped" without the scale                                                                                                                       |
| R17 | Scope change                           | Shown as two states with a crossfade, not as a shrinking shape                                                                                                                                                                | Layout must not be animated, and two states are readable in reduced motion and in a still                                                                                                           |
| R18 | Packet limit                           | At most four packets visible and two travelling                                                                                                                                                                               | Keeps "one focal motion" true when a race needs two                                                                                                                                                 |
| R19 | Journal legs                           | The legs of an entry are drawn 80 ms apart, in trace order, though they share a `concurrent` group. A reversal is a new entry with the sides swapped                                                                          | The plan says "entries post one at a time". A posted entry is immutable                                                                                                                             |
| R20 | Key pattern twins                      | Each key pattern has a `dim` twin                                                                                                                                                                                             | An SVG pattern can't take its colour from the element that uses it                                                                                                                                  |
| R21 | Node bounds, timeline targets          | Node boxes stay inside the scene. Timeline marks have 24 px targets, with a 44 px equivalent in the transcript                                                                                                                | The plan gives no bounds. A 44 px target can't fit a 24 px lane                                                                                                                                     |
| R22 | T-account journal form                 | MON-7's T switches to journal form when an amount leaves too little width for an account name, or needs more than half the table; compact units and a wrapped currency code are rejected                                      | An amount is never cut (TYP-10). A balanced entry puts the same amount on both sides, so the classic T cuts from 1 000 000.00 EUR at 0.72                                                           |
| R23 | Chevrons under a packet                | A packet resting at the route midpoint may cover the chevrons. They keep their place                                                                                                                                          | The resting packet shows the same state by its own shape and tags (**PAL-15**), and the arrowhead still shows direction. Chevrons that jump aside when a packet stops would read as a second motion |
| R24 | Scrubber step                          | Until event positions exist (the timeline, P0-27, selects by mark), the scrubber's Left and Right arrows, and Page Up and Page Down, move the playhead by one step; Page keys are handled by the player, not the native range | The key map says one event for the arrows; the player has frames only at step boundaries, and a native range moves Page keys by a tenth of its range, which skips steps in long lessons             |
| R25 | Node name without a repeated icon word | The accessible name of a node leaves the icon word out when it is the node's own name ("Ledger, Services zone", not "Ledger, ledger, Services zone")                                                                          | A screen reader would say the same word twice. The icon word stays wherever it adds the kind of thing ("Payments API, payments service, ...")                                                       |

### Amendments of 2026-12-12

Superseded in part on 2026-12-21: the rows for **NEP-22a**, **MOT-7a**, **MOT-16** to **MOT-18** and **ID-22** to **ID-24** describe forms that were never built, and [Live Rails](#amendments-of-2026-12-21-live-rails) replaces them. The table is kept as the record of that day.

P1-141 made these changes under [ADR-009](adr/ADR-009-visual-stack.md) and batch 13 rulings 2, 6 and 7. A pending rule takes effect when its task merges; until then the earlier text is in force. ID-1 and PERF-7 are unchanged and hold in every scene.

| Rule                     | Before                                                | After                                                                                                             | Takes effect with |
| ------------------------ | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ----------------- |
| **NEP-22**, **NEP-22a**  | The chevrons must not move                            | They travel once with the packet, then rest centred as before                                                     | P1-148            |
| **MOT-6**, **MOT-17**    | A failure never flashes                               | Still true. One drop mark is allowed: a single ring in the Failed role, once                                      | P1-148            |
| **MOT-7**, **MOT-7a**    | No idle loop, parallax, particle, glow, pulse or loop | No motion without a cause in the trace, none that outlasts its step. "Perfectly still when paused" is kept whole  | P1-148            |
| **MOT-16**, **MOT-18**   | None                                                  | One arrival ring; the limits every accent keeps                                                                   | P1-148            |
| **ID-5**, **ID-7**       | The scene scale is the only magnification             | The scale rule stands. The camera magnifies by 1 to 1.5 times and never reduces                                   | P1-147            |
| **CAM-1** to **CAM-13**  | Crop and pan specified in RSP-5 to RSP-7, not built   | The scene camera builds them. Fit view below 864 px is the focal region; the whole scene stays the RSP-8 overview | P1-147            |
| **ID-22** to **ID-24**   | Cool Sheet canvas, no prose surface, no shadow        | A warm Sheet canvas, `--ls-color-paper`, `--ls-elevation-chrome` for HTML chrome only                             | P1-149            |
| **CARD-9**, **A11Y-16**  | The card opens with its type label                    | A step label, with a stage tag when the step has a stage, opens the card and joins the step announcement          | P1-142            |
| Key map, **A11Y-20**     | 17 rows                                               | `R` and `P` are in the map; `0`, `+`, `-` and Shift with the arrows stay pending                                  | P1-142, P1-147    |
| **A11Y-21**, **A11Y-23** | Single keys act in the player, outside text fields    | Also never with Control, Alt or Command held; a control's own use of a pending key wins                           | Now               |
| **A11Y-1**               | Nine motions with a reduced-motion form               | Five more rows: the chevrons, the two rings and the two kinds of camera change                                    | With each task    |

Sizes that these rules state (the ring's sizes, the zoom levels, the pan of a quarter viewport) become named constants in [`tokens.md`](design-language/tokens.md#player-constants) in the pull request that builds them (**ID-3**). The conformance checklist gains its rows the same way.

### Amendments of 2026-12-21: Live Rails

P1-150 made these changes from the redesign specification of batch 14 (`batch14/design/redesign-spec.md` in the project files, rules LR-1 to LR-92), under [ADR-010](adr/ADR-010-live-rails-visual-rules.md), which supersedes ADR-009 in part. The camera rules stay under [ADR-009](adr/ADR-009-visual-stack.md). The owner asked for a more appealing and more animated product; the flat sheet read as a wireframe.

The "Before" column is the form in force until the task in the last column merges. After that the rule's text above is the only form.

| Rule                                              | Before                                                                                  | After                                                                                               | Takes effect with |
| ------------------------------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------- |
| Introduction                                      | "A flat engineering sheet: ruled lines, dark ink"                                       | Rails, plates, one marker                                                                           | Now               |
| **ID-1**                                          | No shadow or depth anywhere in a scene                                                  | Still no blur, skew or gradient. A node may carry the solid plate of **ID-24**                      | P1-151            |
| **ID-4**                                          | Hatch, zone rules and labels, edges, edge badges, nodes, packets, tags, badges, ring    | Zone bands added; rail badges under nodes; plates; rings above packets                              | P1-151            |
| **ID-11**, **ID-12**                              | Zone rule solid; label at x = 8 scene px, left, Sans 600                                | Bands, a dashed rule, the label right-aligned in Mono                                               | P1-151            |
| **ID-22**, **ID-23**                              | In force: cool canvas `#F4F6F8`, no paper. Proposed and unbuilt: warm canvas and paper  | Paper, stage, card and band at the Live Rails values                                                | P1-149            |
| **ID-24**                                         | In force: no shadow. Proposed and unbuilt: one blurred elevation token for chrome       | The plate, on chrome and on nodes. A dot grid on the hero band only                                 | P1-149, P1-151    |
| **ID-25** to **ID-27**                            | Radius 8 px on nodes and cards, 4 px on chips; 1 px outlines on panels                  | The radius set, the Vault hero band, ink outlines on primary surfaces                               | P1-149, P1-139    |
| **PAL-5**, **PAL-6**                              | Text 4.5:1 on canvas and card, 3:1 on band                                              | Text 4.5:1 on paper, stage, card and band; `dim` text not on band (**PAL-18**)                      | P1-149            |
| **PAL-12**, **PAL-15**                            | A state-coloured spine on a node; dimmed keeps its outline width                        | No spine; the hanging chip carries the state; dimmed has a 1 px outline and no plate                | P1-151            |
| **PAL-16**                                        | State on an edge: colour and a 16 px glyph badge                                        | The lit line and the latency or glyph badge                                                         | P1-151, P1-148    |
| **PAL-17** to **PAL-19**                          | No accent                                                                               | Accent, accent-ink, mark and plate tokens, with their limits                                        | P1-149            |
| **TYP-1**, **TYP-4**, **TYP-15**, type roles      | Six sizes; zone label Sans 600; page title 32 px                                        | Three display sizes for chrome; Mono zone label with wide tracking; page title 36 px                | P1-149, P1-151    |
| **TYP-16**                                        | None                                                                                    | A marked amount or key in step-card prose                                                           | P1-152            |
| **ICO-2**, **ICO-3**                              | Icon at 24 px in ink beside the name                                                    | Icon at 18 px in card colour on an ink tile                                                         | P1-151            |
| **NEP-1** to **NEP-3**, **NEP-7a**                | Spine, icon, name, chip under the name                                                  | Plate, icon tile, centred name, chip hanging on the top edge                                        | P1-151            |
| **NEP-10**, **NEP-14**, **NEP-15a**               | Row fades in                                                                            | Ink rule under the name row; a row rises 6 px; a touched row takes the mark                         | P1-151, P1-148    |
| **NEP-16**, **NEP-20**                            | A 1.5 px edge; arrowhead 8 by 6 px                                                      | A 7 px bed under the line; arrowhead 8 by 9 px                                                      | P1-151            |
| **NEP-22**                                        | Lit edge: the 1.5 px line in the state colour, static chevrons                          | A 3 px lit line as far as the message has come; static chevrons in stills and reduced motion        | P1-151            |
| **NEP-22a**                                       | In force: none. Proposed and unbuilt: chevrons travel once with the packet              | Rail fill and flow dashes                                                                           | P1-148            |
| **NEP-23**, **MON-1**, **MON-4**                  | Packet 16 px high; tags are 16 px pills                                                 | Slip 22 px high with a glyph; tags are 20 px boxes                                                  | P1-151            |
| **NEP-34**                                        | None                                                                                    | Latency badge; "lost" badge after a drop                                                            | P1-148            |
| **INV-2** to **INV-4b**, **INV-11** to **INV-13** | Cells side by side, each with a state outline                                           | The invariant strip: rows with an icon, a value line and a gauge                                    | P1-152            |
| **INV-5**                                         | A violated cell shows the whole sentence, with the label, on its second line            | The row shows the label once and the value line "Violated · ..."; the sentence stays for speech     | P1-152            |
| **MOT-7**, **MOT-7a**                             | No loop of any kind                                                                     | Three bounded loops; "perfectly still when paused" kept word for word                               | P1-148, P1-139    |
| **MOT-11**, **MOT-12**                            | Three speeds; every player opens paused                                                 | The hero has its own rate and starts by itself, as it does today, and now loops                     | P1-139            |
| **MOT-16** to **MOT-19**                          | In force: no accent. Proposed and unbuilt: a ring of 16 to 32 px over quick             | A ring of 16 to 42 px over settle; the node bump                                                    | P1-148            |
| **MOT-20** to **MOT-25**, motion table            | None                                                                                    | How script sets a value; honesty of ambient motion; one table of every motion                       | Now               |
| **TL-1**, **TL-14**, **TL-15**                    | The Gantt track under the player                                                        | Not in the default view; its script out of the core                                                 | P1-152            |
| **CARD-2**, **CARD-5**, **CARD-7**, **CARD-9**    | Step label above the type label; checklist beside the scene                             | One label row; content rises 8 px; checklist at the end of the script                               | P1-152            |
| **FLT-9**, **FLT-11**                             | Seed field and fault deck button in the default view                                    | Both reached from "More"                                                                            | P1-152            |
| **CMP-2**                                         | Widths of the page                                                                      | The stage card spans the shell in compare mode                                                      | P1-152            |
| **A11Y-1**, **A11Y-4**                            | Fourteen motions with a reduced form                                                    | The table follows the motion table                                                                  | With each task    |
| **A11Y-20**, **A11Y-27**, **A11Y-30**             | Camera buttons; one target exception; two scroll exceptions                             | Camera entries in "More"; route stops and the route added as exceptions                             | P1-147, P1-152    |
| **RSP-1** to **RSP-4**, **RSP-9**, **RSP-10**     | Breakpoints 768 and 1200 px; card column 288 to 400 px; bottom sheet; 1200, 900, 375 px | Breakpoints 640 and 1000 px; the bench; no sheet; 1280, 768, 375 px                                 | P1-152            |
| **RSP-5**, **RSP-8**                              | A cropped window at 16:9; "Whole scene" has no place                                    | The window takes the ratio of **RSP-3** (20:17 below 640 px); "Whole scene" is in "More"            | P1-147            |
| **CAM-2**, **CAM-5**, **CAM-6**                   | Follow off at 864 px and wider; automatic zoom to 1.5; focal region with 16 scene px    | Follow on by default; automatic levels 1, 1.15, 1.3; lit elements with 56 px at 864 px and wider    | P1-147            |
| **CAM-8**, **CAM-12** to **CAM-15**               | All inputs at once; no HTML over the scene but the sheet                                | A trimmed first build; the first-frame Play button; in-step tracking below 864 px                   | P1-147, P1-152    |
| **CMP-2**, **CMP-5**, **CMP-12**, **CAM-12**      | Stacked from 768 to 1199 px; scenes that scroll sideways; no camera; the strip first    | Side by side from 768 px; the whole scene from 1240 px, with larger names; the deck, then the strip | P1-257            |
| **PERF-2**, **PERF-8** to **PERF-10**             | Node 9, edge 4, packet 10, zone 2                                                       | New allowances; the script size plan                                                                | P1-151            |
| **HOME-1** to **HOME-13**                         | Rules of the P1-140 task only                                                           | The home page                                                                                       | P1-139, P1-149    |
| **LSN-1** to **LSN-12**                           | The layout table of **RSP-1**                                                           | The lesson page                                                                                     | P1-152, P1-153    |

Unchanged on purpose: the trace as the only source of truth, **PAL-1** to **PAL-4** and **PAL-7** to **PAL-11**, **MOT-1** to **MOT-6**, **MOT-8** to **MOT-10**, **MOT-13** to **MOT-15**, **PERF-1** and **PERF-3** to **PERF-7**, every **A11Y** rule not listed, **TYP-10** to **TYP-14**, the icon set, the scene grid, the routing rule **NEP-18** and every lesson's scene data.

#### Where each LR rule lives

| Specification          | Rules here                                                                                   |
| ---------------------- | -------------------------------------------------------------------------------------------- |
| LR-1, LR-2             | **ID-22**, **ID-23**, **PAL-5**, **PAL-6**; values and ratios in `tokens.md`                 |
| LR-3, LR-4, LR-5, LR-6 | **PAL-18**; **PAL-17**, **PAL-19**; **ID-26**; **PAL-1** to **PAL-10** unchanged             |
| LR-10 to LR-13         | **TYP-3**; **TYP-4**, **TYP-15**, type roles; **TYP-1**; **TYP-16**                          |
| LR-20, LR-21, LR-22    | **ID-25**; **ID-24**, **ID-1**; **ID-27**                                                    |
| LR-30 to LR-32         | **HOME-1** to **HOME-6**                                                                     |
| LR-33                  | **NEP-15a**                                                                                  |
| LR-34, LR-35, LR-36    | **HOME-7**; **HOME-8**; **HOME-9**                                                           |
| LR-40 to LR-42         | **LSN-1**, **SMP-1**; **LSN-2**, **RSP-2**; **LSN-3**                                        |
| LR-43                  | **INV-2** to **INV-4b**, **INV-11** to **INV-13**                                            |
| LR-44                  | **LSN-4** to **LSN-6**, **A11Y-27**                                                          |
| LR-45, LR-46           | **LSN-7**, **CARD-2**, **CARD-9**, **LAY-2**; **PANE-1**, **PANE-6**                         |
| LR-47, LR-48, LR-49    | **LSN-8**, **LSN-9**, **LSN-12**, **TL-15**; **LSN-10**; **LSN-11**, **CAM-13**              |
| LR-50 to LR-53         | **ID-11**, **ID-12**; **NEP-1** to **NEP-3**; **NEP-7a**; **NEP-10**, **NEP-14**             |
| LR-54 to LR-57         | **NEP-16**, **NEP-20**; **NEP-22**; **NEP-22a**; **NEP-23**, **MON-1**, **MON-2**, **MON-4** |
| LR-58 to LR-61         | **MOT-16**, **MOT-19**; **MOT-17**; **NEP-34**; **PAL-12**, **ID-24**                        |
| LR-62, LR-63, LR-64    | **CAM-2**, **CAM-5**, **CAM-6**, **CAM-14**, **CAM-15**; **ID-4**; **PERF-2**                |
| Motion table M1 to M21 | [Motion table](#motion-table), **A11Y-1**                                                    |
| LR-70, LR-71           | **MOT-7a**, **HOME-5**, **HOME-11**; **MOT-20**                                              |
| LR-80 to LR-83         | **MOT-21** to **MOT-24**                                                                     |
| Breakpoints            | **RSP-1**, **RSP-3**                                                                         |
| LR-90, LR-91, LR-92    | ADR-010 point 4; **PERF-8**, **PERF-9**; **PERF-10**                                         |

#### Where the specification was settled

The specification disagreed with itself, with a rule it kept, or with a measurement in these places. The rule here is the settled form, and a builder follows it, not the specification or the prototype.

| #   | Specification                                                                   | Problem                                                                       | Settled as                                                                           |
| --- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| S1  | Idle rail line in the `zone-rule` value (LR-1, LR-54)                           | 2.69:1 on its bed; a meaningful line needs 3:1                                | Muted, as **NEP-16** had it                                                          |
| S2  | A new `--ls-color-stage` (LR-1)                                                 | A second name for what `--ls-color-canvas` already is                         | The stage keeps the name `--ls-color-canvas` (**ID-22**)                             |
| S3  | Titles of 30, 28 and 22 px, body of 15.5 px (LR-11, LR-45)                      | Not in the scale that LR-11 itself fixes                                      | 32, 24, 20 and 16 px from the scale (**TYP-15**)                                     |
| S4  | Durations of 160, 420, 520, 700 and 2,800 ms; loops of 4 and 6 s (section 9)    | "Durations are the existing tokens" in the same section; **MOT-1**            | Mapped onto tokens; one new token, `--ls-motion-loop`                                |
| S5  | Hero phrase marked with an inline background                                    | In the capture it covers the descenders of the line above                     | The fill stays inside its own line, behind the text (**HOME-2**)                     |
| S6  | Hero scene of 1200 by 430 scene px with two invented zone labels (LR-30)        | 430 is off the 8 px grid; the zone list is closed (**ID-9**)                  | 1248 by 504; no zones in the hero scene (**HOME-3**)                                 |
| S7  | Brand mark loops for 4 s and stops with "the header's" Pause (LR-70)            | No such control exists; a lesson page has no hero                             | The dot crosses once and does not loop (**HOME-11**)                                 |
| S8  | Previews with "zero script" that run when 20% in view (LR-36)                   | Being in view cannot be known without script                                  | No script of their own; the home script sets the run state (**HOME-9**)              |
| S9  | Node plate "in ink"; the `plate` token is black in Vault (LR-1, LR-21)          | Two colours for one plate                                                     | A node's plate is ink or rule; `plate` is for buttons (**ID-24**)                    |
| S10 | Hero stage radius 20 px, stage 18 px (LR-20)                                    | Two radii for one component                                                   | 18 px everywhere (**ID-25**)                                                         |
| S11 | Rail fill by `scaleX` (LR-55)                                                   | A route may have two bends (**NEP-17**)                                       | Scaled per straight segment (**NEP-22a**)                                            |
| S12 | A dropped rail takes the broken dash (LR-55)                                    | A rail's line style is its channel and never changes with state (**PAL-16**)  | The failed colour and the "lost" badge; the style stays                              |
| S13 | The two rails of a pair 14 px apart; store rows 22 px (LR-53, LR-54)            | "Sizes in scene px are unchanged" in the same section; **NEP-18**, **NEP-10** | 16 scene px and 24 scene px, as before                                               |
| S14 | A "back chevron" glyph on a reply; an 18 px attempt stamp (LR-57)               | The icon set is unchanged; a back arrow means Compensating                    | The notch marks a reply (**NEP-26**); the stamp of **MON-9**                         |
| S15 | Stage tag in a box; type label "coloured by type" (LR-45)                       | **STG-3**: a boxed word reads as a chip. **CARD-3**: only FAILURE is a state  | Plain stage text; type label in ink, FAILURE in the failed role                      |
| S16 | Hourglass before the first invariant check; "charged" in the value line (LR-43) | The hourglass is the Waiting glyph; the verb is not in the trace              | The dash of **INV-4**; values only (**INV-11**)                                      |
| S17 | Gauge fill with no rule for a zero expected value or for the excess (LR-43)     | Division by zero; an unbounded second half                                    | No gauge at zero; the excess is capped at the expected value (**INV-12**)            |
| S18 | Route stops of 28 by 24 px (LR-44)                                              | **A11Y-27** asks for 44 px                                                    | A named exception with 44 px equivalents; stops are pointer targets only (**LSN-5**) |
| S19 | The route scrolls sideways below 640 px (section 12)                            | **A11Y-30**                                                                   | A named exception, as the scene is                                                   |
| S20 | A phone of 112 px (LR-46)                                                       | **PANE-6** promised 22 characters on a line                                   | 13 characters in the data role; statement rows on two lines (**PANE-5**, **PANE-6**) |
| S21 | "Money debited" meter (LR-47)                                                   | No definition; **TL-13** already defines "money moved"                        | Money moved (**LSN-9**)                                                              |
| S22 | Timeline "behind More" (LR-47); "a later More entry" (plan ruling 3)            | The two differ                                                                | Out of the default view now; the entry is a later task (**TL-15**)                   |
| S23 | Viewports of 1:0.78 and 4:3.4 on a phone (section 12); 16:9 in LR-42            | **RSP-3**, **CAM-1**                                                          | 16:9 from 640 px; 20:17 below (**RSP-3**). The hero: **HOME-3**                      |
| S24 | Automatic zoom 1, 1.15, 1.3; "manual levels unchanged" (LR-62)                  | What a zoom key does from 1.15 is not said                                    | The next learner level above or below (**CAM-2**)                                    |
| S25 | Accent "never inside a scene"; a Play button over the scene (LR-4, LR-49)       | Reads as a contradiction                                                      | The button is HTML over the viewport, not part of the scene (**CAM-13**, **LSN-11**) |
| S26 | Whether a lit rail stays lit after the arrival                                  | Not said; reduced motion keeps it lit (**A11Y-4**)                            | Lit until the next step begins, in both forms (**NEP-22**, **A11Y-4**)               |
| S27 | Compare mode on the bench                                                       | Not said; two scenes do not fit a stage column                                | The stage card spans the shell (**CMP-2**, **LSN-2**)                                |
| S28 | Contrast figures rounded to nearest (LR-2)                                      | `tokens.md` rounds down                                                       | Re-run and rounded down; six figures are 0.01 lower                                  |

### Amendment of 2026-12-24: bent pairs

P1-256 made this change. The lessons C1 and C2 have three boxes and a pair of rails between each two. No straight place exists for them. The project lead chose a bend, and not a change of the models. No lesson of that day has a pair out of line, so no scene changed.

| Rule                       | Before                                                                 | After                                                                               |
| -------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| **NEP-18** rule 3          | The rails of a pair out of line had two bends each and lay on one line | Rule 3a: one bend, 16 scene px apart, only when no straight place exists            |
| **NEP-34**                 | The badge is on the left of or above a request                         | On a bent pair it is on the outer side of its rail                                  |
| **CAM-14**                 | The window goes from the source to the receiver                        | On a bent pair it goes by the bend                                                  |
| **ST-15** (scene template) | A pair must be in line                                                 | A pair must be in line, or be a bent pair of rule 3a. `sdc check` tests it (SDC092) |

### Amendment of 2026-12-24: side entries

P1-289 and P1-290 made this change. Lesson G3 shows the payment router as its parts. The failover controller sends `DENY` and `LEAD` to regions whose top port has a pair. No published lesson of that day has such an edge, so no other scene changed.

| Rule                       | Before                                             | After                                                                |
| -------------------------- | -------------------------------------------------- | -------------------------------------------------------------------- |
| **NEP-18** rule 3          | A single edge to a lower store ended at its top    | Rule 3b: it enters the side when a pair from above uses the top port |
| **ST-15** (scene template) | It had no words for a single edge to a paired port | It says where to put the box that sends the edge                     |

### Amendments of 2026-12-24: cloud view

| Rule                  | Before                                             | After                                                                                    |
| --------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Type roles, Node name | 14 / 20, weight 600; 12 / 16 below scale 0.86      | Adds: the job line of **CLD-6** is 12 / 16 at each scale, weight 400, `--ls-color-muted` |
| **NEP-2**             | The name is centred on the node's height           | A box with a job has two lines on the baselines of **CLD-7**                             |
| **NEP-12**            | The count is at the right of the name row          | In a box with a job it is on the baseline of line 1 (**CLD-8**)                          |
| **A11Y-12**           | Actor, icon, zone, state                           | With a job: name, job, zone, state (**CLD-11**)                                          |
| **TYP-6**             | A card body has 60 words or fewer                  | A cloud page can add one sentence of 20 words or fewer (**CLD-12**)                      |
| **CMP-12**            | A name is larger in compare mode                   | Line 2 is 3 px lower there (**CLD-7**)                                                   |
| **HOME-8**            | A group starts with a name on the line             | The row of the first name also holds the control from 640 px (**CLD-3**)                 |
| **LSN-1**             | Back link, code, title, meta line                  | Back link, code, title, control, meta line (**CLD-4**)                                   |
| **LSN-10**            | The outcomes and the model sentence end the script | On a cloud page the part of **CLD-14** is between them                                   |
| **LSN-16**            | One printed page                                   | A cloud page prints two pages at most (**CLD-20**). A General page prints one            |

### Requests to other owners

These are not design questions. They are schema additions that would let the renderer read a fact instead of deriving it. Until they land, the derivations above are normative, so no task is blocked.

| Request                                                                                                                 | Owner                       |
| ----------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| An optional regulated-scope list in `[scene]` of `lesson.toml`, as rectangles on the grid with a label                  | Solution Architect (P0-18)  |
| An optional `reply_to` on `send` in a trace minor version, to replace the open-request derivation                       | Solution Architect (P0-10)  |
| A lint in `sdc check` for **ID-10**, **NEP-4**, **NEP-19**, **NEP-25** and **PAL-9**                                    | Product Engineer (P0-19)    |
| A lint in `sdc check` for amounts longer than the T-account's journal-form capacity (28 code points at 0.72, **MON-7**) | Product Engineer (P0-19)    |
| The state vocabulary of R9 adopted by `sim-models` authors                                                              | Principal Software Engineer |
