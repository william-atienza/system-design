# Ledger Sheet design language

Owner: P0-05 (Motion and Visual Designer). Status: normative. Source: the plan's ["Graphics and animation design language"](plan/full-plan.md#graphics-and-animation-design-language). Amended on 2026-12-12 by P1-141 under [ADR-009](adr/ADR-009-visual-stack.md): see [Amendments of 2026-12-12](#amendments-of-2026-12-12).

Ledger Sheet is the one visual and motion system of the product. Every scene, page and lesson uses it without local variation. The look is a flat engineering sheet: ruled lines, dark ink, and money shown the way a ledger shows it.

The audience is banking and fintech architecture and development teams. They read the scenes to learn the trade-offs of a design, so the language favours evidence over decoration. Every pixel that moves has a cause, and every amount is exact.

Companion documents:

- [`design-language/tokens.md`](design-language/tokens.md): every token name, its value per theme and its measured contrast ratio.
- [`design-language/kind-to-visual.md`](design-language/kind-to-visual.md): the mapping from each trace event kind to its visual, motion token and transcript sentence.
- [`design-language/conformance-checklist.md`](design-language/conformance-checklist.md): the design-gate checklist.
- [`design-language/figures/`](design-language/figures/README.md): reference figures in both themes.
- [`design/lesson-companions.md`](design/lesson-companions.md): the step label with its stage tag, the predict card, the customer-app pane and the lens (P1-141).

## How to read this specification

- A rule is a sentence with "must". Each rule has an identifier, such as **PAL-3**, that a test or the conformance checklist cites.
- A sentence without "must" explains a rule or gives an example. It binds nobody.
- **px** means a CSS pixel on the device. **Scene px** means one unit of the 1200 by 675 scene grid. The two are equal only when the scene scale is 1.
- Token names are written as CSS custom properties, for example `--ls-color-ink`. P0-06 copies them verbatim. A value appears in this document only to explain a rule: `tokens.md` is the source of every value.
- Out of scope here: drawing the icons (P0-07), token code (P0-06), per-lesson scenes (P1-12), the threat grammar (P1-48) and the Design Lab (P5-07).
- A rule marked **pending** with a task ID is normative for that task and binds no component until the task merges. Until then the rule it replaces stays in force, and the tests keep checking the earlier form.

The 15 sections below carry the same names, in the same order, as the subsections of the plan's design section. [Deviations and refinements](#deviations-and-refinements) lists every place where this document changes or adds to a plan value.

## Identity and themes

### The sheet

- **ID-1** A scene must be strict 2D. No element is skewed, shaded, blurred or given a drop shadow to imply depth. Gradients must not be used. This holds in every scene after ADR-009 too: the one elevation token of **ID-24** is for HTML chrome outside the scene.
- **ID-2** A scene must be authored on a grid of 1200 by 675 scene px. Every node centre, edge bend, zone rule and regulated-scope corner must sit on a multiple of 8 scene px.
- **ID-3** **ID-2** governs positions on the scene grid only. A size or offset inside a component is whatever its rule or token gives, in px. Every such size that a rule states is normative, and is a named constant in the [Player constants](design-language/tokens.md#player-constants) table. A component must not use a size that is neither a token nor a constant.
- **ID-4** The layers of a scene must be drawn in this order, back to front: regulated-scope hatch, zone rules and zone labels, edges, edge badges, nodes, packets, tags and stamps, order badges, focus ring.

### Frames and sprites

A scene scales with its container, but a label must stay readable. So a scene has two classes of element.

| Class  | Members                                                                                                  | Scaling                                                               |
| ------ | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Frame  | Node boxes, store-table rules, edge routes, zone rules, regulated-scope regions                          | Positions and lengths scale with the scene scale. Stroke widths don't |
| Sprite | All text, icons, chips, packets, tags, stamps, badges, glyphs, arrowheads and the spine's 4 px thickness | Drawn at device size. Only the anchor point scales                    |

- **ID-5** The scene scale is the rendered scene width divided by 1200. It must never be greater than 1 or less than 0.72. The camera's zoom (**CAM-2**, pending P1-147) is not a scene scale: it magnifies the scene as drawn at its scene scale, by 1 to 1.5 times, and never reduces it. So the camera never takes a frame below scale 0.72 or a text below its token size (**TYP-4**).
- **ID-6** A sprite must be drawn at its token size in px at every scene scale. A frame's stroke must keep its token width in px at every scene scale.
- **ID-7** When the space for a scene is narrower than 864 px, the scene must crop to a focal region at scale 0.72 instead of shrinking further. [Responsive behaviour](#responsive-behaviour) defines the crop. The [scene camera](#scene-camera) builds this crop (pending P1-147): the crop is the camera at zoom 1.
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
- **ID-11** A zone rule must be a horizontal line across the full scene width, 1 px, `--ls-color-zone-rule`, solid. It sits 32 scene px above the top of the highest box of the lower zone. No rule is drawn above the first zone.
- **ID-12** A zone label must sit at x = 8 scene px, directly below its zone's rule (or the scene's top edge for the first zone). It uses the zone-label type role, in `--ls-color-muted`.
- **ID-13** A node must not straddle a zone rule.

### Regulated scope

A hatched region marks regulated scope, for example the cardholder data environment. A lesson can show the scope shrinking when a design takes components out of it.

- **ID-14** A regulated-scope region must be a rectangle on the grid, drawn behind every node. It has a hatch of 45 degree lines, 1 px wide at an 8 px pitch, in `--ls-color-hatch`, and a solid 1 px outline in `--ls-color-ink`. A scene must show at most one regulated scope, and its regions must not overlap.
- **ID-15** A region must carry a label tab inside one of its corners: the scope's short name in the zone-label type role, in `--ls-color-ink`, on a `--ls-color-canvas` plate with a 1 px ink outline. The corner is the top-left unless the lesson names another. The tab must cover no node and no edge. The hatch alone must never be the only sign of scope.
- **ID-16** A node must lie fully inside or fully outside a region. Text must never sit directly on the hatch: a label inside a region sits on a node or on a `--ls-color-canvas` plate.
- **ID-17** A change of scope must be shown as two states, not as a moving boundary. The former outline stays for that step as a 1 px `--ls-dash-ghost` line in `--ls-color-ghost`, with no hatch. The new region fades in over `--ls-motion-quick`. No geometry is interpolated.

### Themes

| Theme | Character                                                                                    | When               |
| ----- | -------------------------------------------------------------------------------------------- | ------------------ |
| Sheet | Cool off-white paper, fine ruled lines, dark ink. Warm off-white once **ID-22** takes effect | Light. The default |
| Vault | Deep blue-black, never neutral grey, pale ink                                                | Dark               |

- **ID-18** Both themes must define every colour token. A component must never use a colour that is not a token.
- **ID-19** The theme must follow the `prefers-color-scheme` setting unless the root element carries `data-theme="sheet"` or `data-theme="vault"`. The override must win.
- **ID-20** Both themes are first-class. Every visual regression suite and every contrast test must run in both.
- **ID-21** A theme changes colour tokens only. Geometry, type, spacing, line styles, glyphs and motion must be identical in both themes.

#### Paper tokens (pending P1-149)

ADR-009 point 5 lets the Sheet theme move toward warm paper. These three rules name the tokens and fix what their values must satisfy. P1-149 sets the values in [`tokens.md`](design-language/tokens.md), re-runs both contrast tables and re-records the golden frames and captures. Until it merges, the values of `tokens.md` stand.

- **ID-22** The Sheet value of `--ls-color-canvas` must move to a warm off-white: its red channel is greater than its blue channel by 4 to 12 of 255, and its relative luminance is 0.90 or more. `--ls-color-card` must stay `#FFFFFF`. Every row of the Sheet contrast tables must still pass, and `dim`, `ghost`, `zone-rule`, `band`, `rule` and `hatch` must be derived again from the new canvas at their present mixing shares. Vault must not change. The starting value for P1-149 is `#F7F5F0`: Committed is 4.80:1 on it, the lowest text pair, and `dim` derived again is 4.63:1.
- **ID-23** A new token, `--ls-color-paper`, must be the surface behind long prose on site pages: the lesson's step list, a note, a guide. It must not be used inside a scene, a player, a card or a dialog. Ink, Muted and the five state colours must reach 4.5:1 on it. In Vault it takes the value of `--ls-color-canvas`. The starting Sheet value for P1-149 is `#F8F3EA` (Committed 4.73:1). The reference sites' paper, `#F4EBE0`, is too dark for this palette: Committed is 4.44:1 on it, so it must not be used.
- **ID-24** A new token, `--ls-elevation-chrome`, must be the only shadow in the product. It may be used on HTML chrome only: the step card, the customer-app pane, the predict card, a dialog, a bottom sheet. It must never be used inside a scene (**ID-1**, **PERF-7**), on a node, or on anything drawn in SVG. It must never be the only sign of an edge: the element keeps its 1 px outline or rule. Its offsets and blur are the same in both themes and only its colour changes (**ID-21**). In forced-colours mode it is not drawn. No texture image or grain may be added to any surface.

## Palette roles

Colour carries state, never identity. An actor has no colour of its own: a ledger and a card network use the same ink. What changes colour is what happened to the money.

### The eight roles

| Role         | Token                     | Meaning                          | Shape or glyph cue             | Outline cue                                 |
| ------------ | ------------------------- | -------------------------------- | ------------------------------ | ------------------------------------------- |
| Ink          | `--ls-color-ink`          | Text, node outlines              | None                           | Solid                                       |
| Muted        | `--ls-color-muted`        | Secondary text, idle edges       | None                           | Thin solid line (1 px)                      |
| In-flight    | `--ls-color-in-flight`    | A request or message travelling  | Chevron glyph; solid packet    | Solid                                       |
| Committed    | `--ls-color-committed`    | Success, durable write           | Tick glyph; solid fill         | Solid                                       |
| Failed       | `--ls-color-failed`       | Error, invariant broken          | Cross glyph                    | Broken (`--ls-dash-broken`)                 |
| Compensating | `--ls-color-compensating` | Reversal, refund, rollback step  | Double-stroke back arrow glyph | Double                                      |
| Waiting      | `--ls-color-waiting`      | Timeout, retry, backoff, queued  | Hourglass glyph                | Dotted (`--ls-dash-dotted`)                 |
| Ghost        | `--ls-color-ghost`        | A duplicate or discarded message | No fill                        | Dashed (`--ls-dash-ghost`)                  |
| Unknown      | `--ls-color-muted`        | An outcome nobody has checked    | Question-mark glyph            | Long dash, short dash (`--ls-dash-unknown`) |

The five roles from In-flight to Waiting are the **state colours**. Ghost is a non-text state. Unknown is a cue role: it takes the Muted token, so it adds no colour and does not count toward **PAL-8**, and its glyph and outline carry it (see [K-25](design-language/kind-to-visual.md#state-vocabulary)). Its contrast is the Muted row of [`tokens.md`](design-language/tokens.md#measured-contrast): 5.25:1 on canvas and 5.68:1 on card in Sheet, 7.60:1 and 6.91:1 in Vault.

- **PAL-1** Colour must never be the only signal of a state. Every element that shows a state colour must also show that role's glyph cue, its outline cue, or both, as the [state cue table](#state-cues-per-component) says.
- **PAL-2** Colour must never show identity. Two actors, two accounts or two currencies must never differ by colour alone or by colour at all.
- **PAL-3** Debit and credit must never be coloured red and green, or given any two different colours. They differ by side (debit left, credit right) and by the labels `Dr` and `Cr`.
- **PAL-4** A negative amount must never be shown by colour or by parentheses. It carries a minus sign (U+2212).
- **PAL-5** Ink, Muted and the five state colours must reach 4.5:1 or better as text on `--ls-color-canvas` and on `--ls-color-card`, in both themes.
- **PAL-6** Ghost must reach 3:1 or better as an outline on `--ls-color-canvas`, `--ls-color-card` and `--ls-color-band`. Ghost must never colour text. A ghost element's label uses `--ls-color-muted`.
- **PAL-7** Text on a solid state fill must use `--ls-color-on-state`, which reaches 4.5:1 or better on every state colour of its theme.
- **PAL-8** At most three state colours may be lit in a scene at once. The focal element owns one of them. The invariant bar and the timeline are outside the scene and are not counted.
- **PAL-9** A step that would light more than three state colours in the scene is an authoring error. The lesson must split the step.
- **PAL-10** The five state colours must stay separable under simulated deuteranopia and protanopia. Visual regression must include both simulations (P0-43).

### Surfaces and lines

| Token                   | Use                                                                                |
| ----------------------- | ---------------------------------------------------------------------------------- |
| `--ls-color-canvas`     | The sheet: scene and page background                                               |
| `--ls-color-card`       | Node boxes, step cards, panels                                                     |
| `--ls-color-band`       | The current-step band on the timeline. No text sits on it                          |
| `--ls-color-rule`       | Decorative hairlines: table row rules, card borders. Carries no meaning on its own |
| `--ls-color-zone-rule`  | Zone rules and the edges of the current-step band. 3:1 or better                   |
| `--ls-color-hatch`      | The regulated-scope hatch. Texture only; the outline and label carry the meaning   |
| `--ls-color-focus-ring` | The keyboard focus ring. 3:1 or better against both surfaces                       |
| `--ls-color-dim`        | Text and lines of a dimmed element. 4.5:1 or better on both surfaces               |
| `--ls-color-scrim`      | The veil behind a modal dialog                                                     |

### Lit and dimmed

One focal motion needs a quiet background. The quiet is a colour, not an opacity, because an opacity that keeps teal text at 4.5:1 would be invisible.

- **PAL-11** An element is **lit** when the current step changed it or when the focal motion starts, ends or travels on it. Every other scene element is **dimmed**. When a step lights nothing, nothing is dimmed.
- **PAL-12** A dimmed element must replace `--ls-color-ink`, `--ls-color-muted` and every state colour with `--ls-color-dim`, for text, strokes, spine and glyphs. Its ghost outlines keep `--ls-color-ghost`. A dimmed key tag must use the `dim` twin of its swatch pattern (**MON-5**).
- **PAL-13** A dimmed element must keep its geometry, chip word, glyph and outline style, so its state stays readable without colour.
- **PAL-14** Dimming must be a discrete change that happens inside the 80 ms causal gap. It must not be an interpolated colour and it must not use opacity.

### State cues per component

| Role         | Node                                 | Chip                                   | Packet                                        | Edge                                   | Timeline bar                       |
| ------------ | ------------------------------------ | -------------------------------------- | --------------------------------------------- | -------------------------------------- | ---------------------------------- |
| None         | Muted spine, solid ink outline       | 1 px ink outline, ink word, no glyph   | n/a                                           | Muted line, 1 px                       | n/a                                |
| In-flight    | Blue spine, solid outline            | Solid outline, chevron                 | Solid fill, label in on-state                 | State colour, chevron badge            | Outline only, solid                |
| Committed    | Teal spine, solid outline            | Solid fill, tick, word in on-state     | Solid fill, tick tag                          | State colour, tick badge               | Solid fill, tick                   |
| Failed       | Vermilion spine, broken outline      | Broken outline, cross                  | No fill, broken outline, cross                | State colour, cross badge at the break | No fill, broken outline, cross     |
| Compensating | Purple spine, double outline         | Double outline, back arrow             | Solid fill, back arrow tag                    | State colour, back-arrow badge         | Solid fill, back arrow             |
| Waiting      | Amber spine, dotted outline          | Dotted outline, hourglass              | No fill, dotted outline, hourglass            | State colour, hourglass badge          | No fill, dotted outline, hourglass |
| Ghost        | n/a                                  | n/a                                    | No fill, dashed ghost outline, label in Muted | n/a                                    | No fill, dashed ghost outline      |
| Unknown      | Muted spine, long-dash-short outline | Long-dash-short outline, question mark | n/a                                           | n/a                                    | n/a                                |

- **PAL-15** A component must show a role exactly as its row of this table says. A "double" outline is two 1 px lines 2 px apart. "No fill" means a `--ls-color-card` fill and no state fill, so that a line behind the element never shows through its label.
- **PAL-16** An edge's own line style shows its channel type and must never change with state. State on an edge is carried by colour and by a 16 px glyph badge at the midpoint of the route.

## Typography

- **TYP-1** Interface text and prose must use `--ls-font-sans` (the IBM Plex Sans typeface, self-hosted as an OFL Modified Version named SDA Sans). Amounts, keys, identifiers, state chips, packet labels, timestamps and code must use `--ls-font-mono` (the IBM Plex Mono typeface, self-hosted as an OFL Modified Version named SDA Mono).
- **TYP-2** Fonts must be self-hosted, subset per language and loaded with `font-display: swap` over the system fallback stack in the token. No font is fetched from a third party.
- **TYP-3** Three font files are in the Latin budget of 70 KB: Sans 400, Sans 600 and Mono 400. No other weight or style may ship. Emphasis in mono text uses size or position, never weight.
- **TYP-4** Only the six sizes of the type scale may be used: 12, 14, 16, 20, 24 and 32 px. No text is smaller than 12 px in any layout, theme or scale.
- **TYP-5** Every amount must use tabular numerals (`font-variant-numeric: tabular-nums`). Amounts in a column must align on the decimal point.
- **TYP-6** Prose must be capped at `--ls-measure-prose` (70 characters). A step card's body must hold 60 words or fewer.
- **TYP-7** Uppercase text must be limited to chips, packet labels, zone labels, step-card type labels and step labels with their stage tags (**CARD-9**), and must use `--ls-tracking-caps`. Body text is never uppercase. The labels `Dr` and `Cr` are exempt wherever they appear, column headers included: they must always be written exactly so.
- **TYP-8** Text must stay readable when the reader sets line height to 1.5, paragraph spacing to 2 em, letter spacing to 0.12 em and word spacing to 0.16 em. No page text may be clipped under those settings.

### Type roles

| Role          | Font | Size / line | Weight | Case      | Used for                                                         |
| ------------- | ---- | ----------- | ------ | --------- | ---------------------------------------------------------------- |
| Page title    | Sans | 32 / 40     | 600    | Sentence  | Lesson title                                                     |
| Section title | Sans | 24 / 32     | 600    | Sentence  | Lesson part headings                                             |
| Card title    | Sans | 20 / 28     | 600    | Sentence  | Step-card title, dialog title                                    |
| Body          | Sans | 16 / 24     | 400    | Sentence  | Prose, step-card body                                            |
| Control       | Sans | 14 / 20     | 400    | Sentence  | Buttons, toggles, table cells, state diff, timeline labels       |
| Node name     | Sans | 14 / 20     | 600    | Sentence  | Actor name in a node. 12 / 16 when the scene scale is below 0.86 |
| Zone label    | Sans | 12 / 16     | 600    | Uppercase | Zone labels, scope label tabs, table column headers              |
| Chip          | Mono | 12 / 16     | 400    | Uppercase | State chips, packet labels, step-card type labels, step labels   |
| Data          | Mono | 12 / 16     | 400    | As given  | Store cells, tags, stamps, axis ticks                            |
| Amount        | Mono | 14 / 20     | 400    | n/a       | Invariant bar values, balance meters, metric counters            |

- **TYP-9** A component must use the type role this table gives it. A role's size must not be changed locally.

### Writing amounts

- **TYP-10** An amount must be written as the number, one space, then the ISO 4217 code: `120.00 EUR`. A currency symbol must never be used.
- **TYP-11** The number of decimal places must be the minor-unit exponent of the currency in the pinned ISO 4217 table (P0-12): `120.00 EUR`, `1 200 JPY`, `1.250 KWD`. Trailing zeros are kept.
- **TYP-12** The decimal mark must be a full stop. Groups of three integer digits must be separated by a narrow no-break space (U+202F), in every locale: `12 000.00 EUR`. A comma must never appear in an amount. The examples on this page show the separator as an ordinary space.
- **TYP-13** An amount is formatted from the integer minor-unit string by placing the decimal mark. It must never pass through a floating-point number.
- **TYP-14** In a table column where every amount has the same currency, the code may move to the column header (`Dr EUR`). Where currencies differ, every amount must carry its own code.

## Iconography for fintech actors

P0-07 draws the icons. This section fixes what the rest of the language needs from them.

- **ICO-1** There is one icon family of 21 actor icons. Each is drawn on a 24 px grid with a 1.5 px stroke, rounded joins and caps, one colour through `currentColor`, and no fill.
- **ICO-2** An icon must be shown at 24 px in a node and at 16 px in the timeline, the transcript and the state diff. It must stay recognisable at 16 px and distinguishable from every other icon without colour.
- **ICO-3** An icon must take the colour of the text beside it: `--ls-color-ink` when lit, `--ls-color-dim` when dimmed. An icon must never take a state colour.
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

- **NEP-1** A node must be a rounded rectangle of 272 by 64 scene px with `--ls-radius-node`, filled with `--ls-color-card` and outlined at `--ls-stroke-line` in `--ls-color-ink`. Its centre is the actor's `x` and `y`.
- **NEP-2** A node must show, left to right: a spine of `--ls-stroke-spine` on its left edge, the actor's icon at 24 px, then the actor's name with at most one state chip below it.
- **NEP-3** The spine must show the node's current state colour, or `--ls-color-muted` when the node has no state.
- **NEP-4** An actor name must fit on one line inside the node at scene scale 0.72, in the node-name type role. That is about 20 characters. A name must never be cut or shortened with an ellipsis.
- **NEP-5** A node must show at most one chip. The node's size must not change when a chip appears, changes or disappears.
- **NEP-6** A crashed node (a `state` event to `crashed`) must show the Failed row of the state cue table and the chip `CRASHED`. It stays that way until a later `state` event.

### State chip

- **NEP-7** A chip must be one word in the chip type role, in a box 20 px high with `--ls-radius-chip` and 6 px of horizontal padding. A glyph, when the role has one, sits 4 px before the word.
- **NEP-8** The chip word must be the state's slug in upper case with hyphens shown as spaces, for example `IN PROGRESS`. It must be 14 characters or fewer.
- **NEP-9** A chip must change by a crossfade of `--ls-motion-instant`. The old and new words must never be readable at the same time for longer than that.

### Store node

- **NEP-10** A store node must be a node 352 scene px wide whose box extends down to hold a mini table: a header row and at most four body rows, each 24 scene px high.
- **NEP-11** A store node's height must be 96 + 24 × n scene px, where n (1 to 4) is the greatest number of rows the store holds at any point of the run. The height must not change during a run.
- **NEP-12** When a store holds more rows than fit, the table must show the most recent rows and a count of the hidden ones at the right of the node's name row, as `+3`, in the data type role and `--ls-color-muted`.
- **NEP-13** A table must show at most three columns. The header uses the zone-label type role; cells use the data type role. A cell value that doesn't fit may be shortened with an ellipsis, and its full value must be in the transcript and in the row's accessible name.
- **NEP-14** A row must enter by fading in over `--ls-motion-quick`. A changed cell must crossfade over `--ls-motion-quick`. A voided row must be struck through with a 1 px line in its text colour and must stay visible. A T-account row must never be struck through (**MON-15**).
- **NEP-15** A row that the current step changed must show a 12 px glyph in the 16 px gutter at its left: a tick for an insert or update, a back arrow for a reversal, a cross for a void. One exception (**K-25**): while a row's `status` is `unknown`, the gutter shows the 12 px question mark in Muted in place of the tick, and keeps it on later steps until the status changes.

### Edge

| Lesson style  | Line                                  | Token             |
| ------------- | ------------------------------------- | ----------------- |
| `sync`        | Solid                                 | none              |
| `async`       | Dashed, 6 px on, 4 px off             | `--ls-dash-async` |
| `replication` | Double: two parallel lines 3 px apart | `--ls-gap-double` |

- **NEP-16** An edge must be drawn at `--ls-stroke-line` (each line of a double edge at `--ls-stroke-hair`), in `--ls-color-muted` when idle. Its line style must follow this table.
- **NEP-17** An edge must be routed with horizontal and vertical segments only, joined by corners of `--ls-radius-edge`. It must have at most two bends.
- **NEP-18** The route must be computed this way, so that every renderer draws the same scene. Let dx and dy be the distances between the two node centres.
  1. If |dy| is 48 scene px or more, the edge leaves and enters through the facing horizontal sides (top or bottom). Otherwise it uses the facing vertical sides (left or right).
  2. A port is the midpoint of its side. When two edges join the same pair of nodes, in either direction, the edge declared first in the lesson's `edges` list is shifted 8 scene px towards the top or left, and the other 8 scene px towards the bottom or right.
  3. If the two ports are in line, the route is straight. Otherwise it has two bends. Between top and bottom ports, both bends are 16 scene px above the lower of the two ports, which keeps the route clear of the zone rule. Between left and right ports, both bends are at the midpoint between the ports, rounded down to the grid.
  4. The corner radius is `--ls-radius-edge`, or half the length of the segment between the two bends when that is smaller: r = min(8, |dx| / 2) between top and bottom ports, and r = min(8, |dy| / 2) between left and right ports.
  5. Edges that leave or enter the same port share their first or last segment.
- **NEP-19** An edge must not pass through a node, a chip or a zone label. An author who sees this must move the nodes: the renderer does not route around obstacles.
- **NEP-20** An edge must end in one filled arrowhead, 8 px long and 6 px wide, at its `to` end, in the edge's colour. A double edge has one arrowhead. An arrowhead must be drawn as a path, not as an SVG marker, so that it follows the edge's state colour.
- **NEP-21** Where two edges cross, both lines must be drawn straight through. No bridge or gap is drawn.
- **NEP-22** While a message is travelling on an edge, the edge must take that message's state colour and show static chevrons: three 6 px chevrons, 16 px apart, centred on the route and pointing to the `to` end. The chevrons must not move. A packet that rests on the route midpoint (**MOT-15**) is drawn over the chevrons (**ID-4**) and may cover them; the chevrons must not be moved aside for it (R23).
- **NEP-22a** (pending P1-148; it replaces "The chevrons must not move") The three chevrons must travel with the packet: they start at the `from` end as a group, 16 px apart, move along the route for the packet's travel time with the packet's easing, and come to rest centred on the route as **NEP-22** draws them. They travel once and never loop. When the packet rests at the route midpoint (**MOT-15**) the chevrons rest centred at the same moment, under it (R23), and they do not travel again in the step of its `receive` or `drop`. The chevrons animate `transform` only, and each counts toward the limit of **MOT-13**. In reduced motion they are static and centred from the start of the step (**A11Y-4**).

### Packet

| Kind     | Shape                                                  | Chosen when                                             |
| -------- | ------------------------------------------------------ | ------------------------------------------------------- |
| Request  | Pill                                                   | A message on a `sync` edge that is not a response       |
| Response | Notched pill: a 4 px V notch cut into the trailing end | A message on a `sync` edge that answers an open request |
| Event    | Hexagon: both ends pointed, 4 px deep                  | A message on an `async` or `replication` edge           |

- **NEP-23** A packet must be 16 px high. Its width must be 12 px plus 8 px for each label character: 28 px for two characters, 36 for three and 44 for four.
- **NEP-24** A packet label must be two to four characters in the chip type role. It is made from the message's `op` this way: an `op` of four characters or fewer without a hyphen is shown in upper case (`pay` gives `PAY`). Any other `op` gives the first letter of each hyphen-separated part, at most four (`get-balance` gives `GB`). If that is one letter, the label is the first three letters of the `op` (`balance` gives `BAL`).
- **NEP-25** Two different `op` values in one lesson must not give the same label. The lesson author must rename one.
- **NEP-26** A packet's shape must follow the table above. [`kind-to-visual.md`](design-language/kind-to-visual.md#which-shape-a-message-gets) defines "answers an open request".
- **NEP-27** A packet must travel along its edge's route, centred on the line, without rotating. Its label must stay upright and readable for the whole journey.
- **NEP-28** A duplicate message must be drawn as a ghost packet for its whole life: no fill, a `--ls-dash-ghost` outline in `--ls-color-ghost`, and its label in `--ls-color-muted`.

### Direction and order

- **NEP-29** Direction must be shown twice: by the arrowhead and by the packet's motion. In reduced motion, the packet's motion is replaced by an order badge (**A11Y-3**).
- **NEP-30** An order badge must be a sequence stamp (**MON-9**) placed at the `from` end of the edge, 8 px outside the node.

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

- **MON-1** An amount tag must be a pill 16 px high with `--ls-radius-pill`, a 1 px outline in `--ls-color-ink`, a `--ls-color-card` fill and the amount in the data type role. It must follow the amount rules **TYP-10** to **TYP-13**.
- **MON-2** Tags must travel with their packet, 4 px apart, the amount tag first and then the key tag. On a route through top and bottom ports they form a row to the right of the packet. On a route through side ports they form a stack below it. The arrangement must not change during a journey. A packet whose message has an `amount` must carry the tag; no other packet may.
- **MON-3** An amount tag must never take a state colour. The amount is the same money whether the message succeeds or fails.

### Idempotency key tag

- **MON-4** A key tag must show, left to right: the key mark at 12 px, a pattern swatch of 12 by 12 px, and `k:` plus the last four characters of the key, in the data type role.
- **MON-5** Every appearance of one key in a scene must show the same swatch pattern. Different keys must show different patterns. The patterns are hue-neutral, drawn in `--ls-color-ink`: diagonal lines, dots, horizontal lines and a cross-hatch, assigned in the order the keys first appear. Each pattern in use must also have a twin drawn in `--ls-color-dim`, for dimmed key tags, because the content of an SVG pattern can't take its colour from the element that uses it.
- **MON-6** A scene must show at most four distinct keys. The pattern must never sit behind the hash text.

### T-account

- **MON-7** A T-account must be a store table with the columns account, `Dr` and `Cr`, in that order. A 1 px vertical rule in `--ls-color-ink` separates `Dr` from `Cr`, and a 1 px rule under the header completes the T. When the widest amount of the shown legs needs more than half the table (more than 15 code points at scale 0.72, 22 at scale 1), the two sides cannot both hold it whole, so the table switches to journal form instead: one line per leg, a narrow `Dr` or `Cr` side label, then the account, then one right-aligned amount column across the rest of the table, under the headers ACCOUNT and AMOUNT. The row height stays the same. Journal form holds an amount of up to 28 code points at 0.72 and 42 at 1. Amounts are never written in compact units, and the currency code never wraps to a second line (see R22).
- **MON-8** A debit amount must appear only in the `Dr` column and a credit amount only in the `Cr` column. Both sides use the same colour. In journal form (**MON-7**) there is one amount column, so the leg's `Dr` or `Cr` side label carries its side instead.
- **MON-15** The legs of one journal entry must be drawn one at a time, in `seq` order, `--ls-motion-gap` apart. This stagger is visual only. In the trace the legs stay in one `concurrent` group, the player must not reorder them, and the timeline keeps their bracket (**MOT-5**). A model emits the `Dr` leg first.
- **MON-16** A reversal of a posted entry must be drawn as a new entry with the sides swapped, with the back-arrow glyph in the gutter of each of its rows. The original entry must never be struck through, changed or removed, because a posted entry is immutable. An entry is a reversal when an earlier entry has the same `transfer`, accounts and amounts with the opposite sides. A negative (storno) posting keeps its column and carries a minus sign.

A journal entry is atomic. A model evaluates "debits equal credits" only after the last leg of an entry, so the invariant bar never shows an imbalance between two legs.

### Balance meter, hold marker and stamps

- **MON-9** A sequence stamp must be a number in the data type role inside a pill with a 1 px outline. The pill is 16 px high with fully rounded ends. It is 16 px wide for one character and 8 px wider for each further character: 24 px for two, 32 px for three. Numbers above 99 are written `99+`.
- **MON-10** A balance meter must be an amount with a bar 2 px high under it. The bar's filled length is the balance as a share of the greatest balance that account reaches in the run. A balance meter must never be a dial, gauge or pie.
- **MON-11** A new balance must replace the old one by a crossfade of `--ls-motion-quick`. The digits must never count up or down, and the bar must change in one step at the midpoint of the crossfade.
- **MON-12** A hold marker must be the amount in square brackets, in the data type role: `[120.00 EUR]`. A held amount must never be added into the available balance shown beside it: the available balance is the ledger balance minus the holds. A balance meter's label must say which of the two it shows.
- **MON-13** A version stamp must be `v` and the integer, in the data type role, with no box.
- **MON-14** A seal must be the chain-link mark at 12 px in the row gutter of every row the audit chain covers. A row whose chain check fails must show the cross glyph in `--ls-color-failed` in place of the seal.

## The invariant bar

Figure: [invariant bar](design-language/figures/invariant-bar-sheet.svg). The bar is the signature element. It states, in money, whether the design kept its promise.

- **INV-1** The invariant bar must sit directly above the scene and must be as wide as the scene. It is page content, not part of the scene, so it never scales or crops with the scene.
- **INV-2** The bar must show one cell for each of the lesson's one to four invariants, in the order the lesson declares them. Cells share the width equally at 768 px and wider and stack below 768 px.
- **INV-3** A cell must show a 16 px glyph, the invariant's label in the control type role, and the measured value in the amount type role. A cell is at least 44 px high. For a quantity invariant (trace 1.1) the value is the count with its unit, never a currency: "45 ms". When the invariant has an at-most bound (trace 1.2) the value is read against the bound: "110 of 500 ms".
- **INV-4** A cell must be in exactly one of these states:

| State    | When                                          | Glyph and outline            | Colour                 |
| -------- | --------------------------------------------- | ---------------------------- | ---------------------- |
| Unknown  | Before the first `invariant` event for its id | A dash; 1 px solid outline   | `--ls-color-muted`     |
| Holds    | The latest event has `status` `holds`         | Tick; 1 px solid outline     | `--ls-color-committed` |
| Violated | The latest event has `status` `violated`      | Cross; 1.5 px broken outline | `--ls-color-failed`    |

- **INV-4a** (specified, not drawn yet) A cell may later take a fourth state, Outcome unknown, for an invariant that cannot be judged because the outcome of an action is unknown (**K-25**). It shows the question-mark glyph at 16 px, a 1 px long-dash-short outline (`--ls-dash-unknown`), the words "Outcome unknown" in place of the measured value, and `--ls-color-muted`. It is told apart from the first state, Unknown, whose word is "Not checked yet": that cell was never checked, and this one was checked and cannot be judged. It crossfades like every state (**INV-7**), is announced once through the polite live region, and never raises a flag on the timeline. The trace contract has no status for it today (`status` is `holds` exactly when the discrepancy is zero), so the bar does not draw it until the contract names a source. Recorded for batch 11 with the bar's labels (#164).
- **INV-5** A violated cell must show the discrepancy as money, on a second line, in this form: the label, the word "violated", the measured amount, the expected amount and the signed difference. For example: "Customer charged exactly once: violated. 240.00 EUR, expected 120.00 EUR (+120.00 EUR)." For a quantity the amounts are counts with their unit and never money, and each amount stays whole when the line wraps. With an at-most bound the violated line says the measured amount passed the limit, in place of the expected amount and the signed difference, whatever the amount: "Reply in budget: violated. Past the 500 ms limit (501 ms measured)." It never reads "N of M" or "over by" (those are for a cell that holds: "110 of 500 ms"). This replaces "the violated line gives the overrun" for at-most until contract 1.3 (#229) can tell a late reply from one still awaited (wave 2 ruling 1). Without a bound it keeps the form above: "Answer latency: violated. 45 ms, expected 0 ms (+45 ms)." A count is a decimal string and is never held as a number. The state diff and the transcript use the same text.
- **INV-6** A cell that holds after an earlier violation in the same run must add, in `--ls-color-muted`, the note "Violated earlier, at step n", which links to that step.
- **INV-7** A cell must change state by a crossfade of `--ls-motion-instant`. It must not shake, flash, pulse or grow.
- **INV-8** A change to violated must be announced once through the assertive live region, with the sentence of **INV-5**; for an at-most bound that sentence reads "Past the 500 ms limit (501 ms measured)." and never gives "N of M" or an overrun (until contract 1.3, #229). A repeat of the same status must not be announced.
- **INV-9** Each change to violated must add a flag to the timeline (**TL-6**).
- **INV-10** In compare mode each design must have its own bar above its own scene, with the same invariants in the same order.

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
- **MOT-7a** (pending P1-148; it replaces the first sentence of **MOT-7** and keeps the second word for word) There must be no motion without a cause in the trace, and no motion that outlasts its step. There must be no idle loop, parallax, particle, glow or looping animation. The only accents are the travelling chevrons (**NEP-22a**), one arrival ring (**MOT-16**) and one drop mark (**MOT-17**). A paused or finished scene must be perfectly still, with no timer and no animation frame running: an accent pauses with the clock, and a finished step leaves no ring in the document.
- **MOT-8** **Transform and opacity only.** An animation must change only `transform` and `opacity`. Layout properties, colours, stroke dashes and sizes must never be animated.
- **MOT-9** **No timers for numbers.** A number must change by replacing its text with an opacity crossfade, driven by the Web Animations API. No number may count.
- **MOT-10** Nothing may flash more than three times in any one second.
- **MOT-11** **Speed.** The speeds are 0.5x, 1x and 2x. A speed must scale every duration and the gap by the same factor, through the playback rate. Token values are the 1x values.
- **MOT-12** **Step by step is the default.** A lesson must open paused on its first step. Continuous play must start only on the learner's action, and must be pausable at any moment with one key or one tap.
- **MOT-13** A scene must animate at most 12 elements at once.
- **MOT-14** Every motion must have the reduced-motion equivalent that [Reduced motion](#reduced-motion) gives it.
- **MOT-15** A packet whose `receive` or `drop` belongs to a later step must travel to the midpoint of its route in the step of its `send`, and must rest there until that later step. Each half of the journey takes half of the travel time of **MOT-2**.

#### Motion accents (pending P1-148)

ADR-009 point 3 lets motion accent a cause. An accent adds no information: the chip, the row, the badge and the transcript already say what happened.

- **MOT-16** **Arrival ring.** When a packet is received, one ring must play at the port where the packet is absorbed. It is a circle with a `--ls-stroke-line` outline and no fill, in the state colour the lit edge shows (**NEP-22**). It grows from 16 px to 32 px across while its opacity goes from 1 to 0, over `--ls-motion-quick` with `--ls-ease-arrive`. It plays once, starts with the packet's absorption, and is removed when it ends. A ghost packet and a packet that comes to rest at a midpoint (**MOT-15**) get no ring.
- **MOT-17** **Drop mark.** When a packet is dropped, one ring must play around its failed form at the point where it stopped. It has the geometry and timing of **MOT-16**, in `--ls-color-failed`. It plays once. The dropped packet itself must not move, grow, shake or change opacity with it (**MOT-6**).
- **MOT-18** An accent must start from one trace event (`receive` or `drop`) or travel with one packet, and must end inside the step that started it. It must animate `transform` and `opacity` only (**MOT-8**), and each animated element counts toward the 12 of **MOT-13**. It must not start in the scene's commit frame. It must not move the start or change the length of any other motion: the effect of an arrival still waits for `--ls-motion-gap` after the arrival, not after the ring (**MOT-3**). A ring is not a focal motion (**MOT-4**) and adds no state colour to the count of **PAL-8**, because it takes the colour of the element it marks. A ring is never the only sign of an arrival or a failure (**PAL-1**, **A11Y-5**).

## Timeline track

The timeline is the evidence view: what happened, to which actor, at what simulated time.

- **TL-1** The timeline must sit below the scene. It has one lane per actor, in the order the scene declares the actors, on one shared axis of simulated milliseconds.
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
- **TL-13** Up to four metric counters must sit at the right end of the track: elapsed simulated time, resends, messages and money moved. The resend counter is labelled "Resends N", counts the sends whose attempt is 2 or more, and is shown only when N is 1 or more, so a path with no resend shows three counters. They use the amount type role and must update once per step, by the crossfade of **MOT-9**.
- **TL-14** Below 768 px the timeline must be reduced to a strip that shows the current step's marks only. From 768 to 1199 px it must be collapsible. Its open or closed state is kept in memory for the page visit only.

## Step card typology

- **CARD-1** Each step must have exactly one card, of exactly one type. The type label must be shown at the top of the card in the chip type role.
- **CARD-2** A card must show, top to bottom: the type label with its accent, a title in the card-title type role, and a body in the body type role of 60 words or fewer.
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
- **CARD-5** A card must change by a crossfade of `--ls-motion-quick`. The card's box must not move or resize during the change.
- **CARD-6** Under the card, a **state diff** must list what the step changed: rows added, values changed, messages sent, entries posted. Each line has a 16 px glyph and one sentence in the control type role. At most six lines are shown; the rest are counted in a link to the transcript.
- **CARD-7** A "you will be able to" checklist must tick an item when the step that teaches it completes. A tick is the tick glyph, drawn with `--ls-motion-instant`; a ticked item must also change its accessible state.
- **CARD-8** The card must be reachable and fully readable with the animation paused, in reduced motion, and in the transcript.
- **CARD-9** (pending P1-142) In a lesson that uses stages, a card must show a step label as its first line, above the type label: "STEP 2 / 5", and "STEP 2 / 5 · LEDGER WRITE" when the step has a stage. A lesson with no stage keeps the card of **CARD-2** unchanged. The label uses the chip type role, with the count in `--ls-color-muted` and the stage in `--ls-color-ink`. The stage is one of the closed list of [`design/lesson-companions.md`](design/lesson-companions.md#the-closed-stage-list), and the rules **STG-1** to **STG-13** of that page govern the label. A stage tag must never take a state colour: a stage is a place in the payment's life, not a state.

## Scenarios and fault injection

- **FLT-1** A lesson's scenarios must be offered as a single-choice group of buttons, labelled in plain words such as "Happy path" and "Response lost".
- **FLT-2** The fault deck must be a row of toggle buttons, one for each fault the lesson's `supported_faults` lists and no other. The row wraps; it never scrolls sideways.
- **FLT-3** A fault toggle must be at least 44 px high. Off: a 1 px `--ls-color-ink` outline on `--ls-color-card`. On: a solid `--ls-color-ink` fill, the label in `--ls-color-canvas`, and the tick glyph before the label. It must expose its state as a pressed state.
- **FLT-4** The toggle labels must be: Drop, Delay, Duplicate, Reorder, Crash before commit, Crash after commit, Dependency slow, Dependency down, Partition, Clock skew, Inject message, Replica lag and Policy bypass. Named presets (Concurrent pair, Late return, File replay) must be buttons in a separate group after the toggles.
- **FLT-5** An active fault must mark its target in the scene with a fault tag: the fault's label in the chip type role, in a 16 px box with a 1 px `--ls-dash-broken` outline in `--ls-color-ink`. On an edge the tag sits above the route midpoint; on a node it sits at the top-right corner.
- **FLT-6** A fault tag must use ink, not a state colour. An armed fault is a condition of the experiment, not yet a failure.
- **FLT-7** Changing a fault, a scenario or the seed must replace the whole trace and return the player to the first step, paused. The scene must change by a crossfade of `--ls-motion-quick`, with no intermediate frame.
- **FLT-8** The re-run must be announced once through the polite live region, for example "Scenario re-run with Drop on the reply. 14 events. Customer charged exactly once: violated."
- **FLT-9** The seed control must be a labelled text field that accepts an unsigned integer, with a "New seed" button beside it. It must appear only in lessons that declare a race.
- **FLT-10** Scenario, faults and seed must be kept in the URL fragment, never the query string. A "Copy link" button must copy the address that reproduces the exact run.
- **FLT-11** The fault deck must open with the `F` key and from a visible button. Below 768 px it must open as a bottom sheet.

## Compare mode

Figures: compare layouts at [1200 px](design-language/figures/compare-1200-sheet.svg), [900 px](design-language/figures/compare-900-sheet.svg) and [375 px](design-language/figures/compare-375-sheet.svg).

- **CMP-1** Compare mode must show exactly two designs. A lesson with more than two designs must put a selector above each side; the two selectors must never hold the same design.
- **CMP-2** The layout must follow this table.

| Width             | Layout                                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 1200 px and wider | Two columns. Each has its design's name, invariant bar and scene. The compare strip runs at full width directly under the two scenes |
| 768 to 1199 px    | Stacked: design A above design B, each at full width. The compare strip runs between them                                            |
| Below 768 px      | Tabs: one design at a time, under a summary that is always visible and holds the compare strip and both invariant bars               |

- **CMP-3** Both designs must run on the same inputs, faults and seed, from one clock and one transport bar. There must be one play control, one scrubber and one speed control.
- **CMP-4** An actor that appears in both designs must sit at the same scene position in both.
- **CMP-5** Both scenes must show the same scene scale and the same crop at all times. When the scenes are cropped, the crop is the smallest region that holds both focal regions.
- **CMP-6** The compare strip must show four deltas: latency, messages, storage writes and invariant status. Each row has the label, design A's value, design B's value and the difference, in the amount type role.
- **CMP-7** A delta must state its direction in words or with a sign, such as "+2 messages". It must never rely on colour, and "better" must never be shown by green or "worse" by red.
- **CMP-8** Entering and leaving compare mode must use `--ls-motion-scene`. Each side must have its own focal motion; the two motions run in step with the shared clock.
- **CMP-9** Each side must be a labelled region named after its design. An announcement that concerns one side must begin with that design's name.
- **CMP-10** The limits of **PAL-8**, **NEP-31**, **NEP-32** and **PERF-1** apply to each scene separately. The limit of **MOT-13** applies to the page.
- **CMP-11** The order of the compare regions in the document must match their visual order in each layout. The strip must not be moved by styling alone.

## Reduced motion, keyboard and screen readers

Target conformance is WCAG 2.2 level AA. It is a release gate.

### Reduced motion

- **A11Y-1** When `prefers-reduced-motion: reduce` is set, or the learner turns on the player's "Reduce motion" setting, every motion must use its equivalent from this table.

| Motion                            | Equivalent in reduced motion                                                                              |
| --------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Packet travel                     | No travel. The route is lit, an order badge appears, and the packet is shown at rest at its end (A11Y-33) |
| Dropped packet                    | The packet is shown at rest at the route midpoint, in its failed form                                     |
| Chip, tick, invariant cell        | Unchanged: a crossfade of 120 ms                                                                          |
| Row insert, value change, card    | A crossfade of 120 ms                                                                                     |
| Layout change between steps       | A cut, with a crossfade of 120 ms                                                                         |
| Pan of a cropped scene            | A cut to the new crop                                                                                     |
| Entering compare mode, sub-scene  | A cut, with a crossfade of 120 ms                                                                         |
| Regulated scope change            | Unchanged: it is already two states                                                                       |
| Concurrent packets                | Each route is lit with the same order number on both badges                                               |
| Travelling chevrons (NEP-22a)     | No travel. The three chevrons are static and centred on the lit route (A11Y-4)                            |
| Arrival ring (MOT-16)             | No ring. The packet at rest at the route's end, the chip and the row show the arrival                     |
| Drop mark (MOT-17)                | No ring. The packet in its failed form at the midpoint and the cross badge show the drop                  |
| Camera move to a new step target  | Narrower than 864 px: a cut. At 864 px and wider: no move, with Follow on or off (**CAM-10**)             |
| Camera zoom or pan by the learner | A cut                                                                                                     |

- **A11Y-2** In reduced motion nothing may change position on screen. The only animated property is opacity, and no animation may last longer than 120 ms.
- **A11Y-3** In reduced motion, each message of the current step must show an order badge at the `from` end of its route. Badges are numbered from 1 in each step, in trace order; concurrent messages share a number. The badge sits within about 20 px of its own line at the `from` end, or on its own packet's tag row; its one exception is named in **A11Y-33**.
- **A11Y-4** A lit route must show the In-flight row of the state cue table for the edge, with its static chevrons. The route must stay lit until the next step.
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

- **A11Y-15** There must be exactly one polite and one assertive live region for each player.
- **A11Y-16** When a step begins, the polite region must announce the step number, the step count, the card type and the card title, for example "Step 4 of 12. Failure. The reply is lost." Nothing else about the step is announced. A step with a stage (**CARD-9**, pending P1-142) adds the stage's label in sentence case after the count: "Step 4 of 12. Reply. Failure. The reply is lost."
- **A11Y-17** A single trace event must never be announced on its own. Packets, chips and rows are silent.
- **A11Y-18** The assertive region must be used only for a change to violated (**INV-8**). Each such change is announced once.
- **A11Y-19** While the scrubber is being moved, announcements must wait until it rests.

### Key map

| Key                | Action                                                           | Scope                       |
| ------------------ | ---------------------------------------------------------------- | --------------------------- |
| Right arrow        | Next step                                                        | Player focused              |
| Left arrow         | Previous step                                                    | Player focused              |
| Space              | Play or pause                                                    | Player focused              |
| Home               | Restart: first step, paused                                      | Player focused              |
| End                | Last step, paused                                                | Player focused              |
| 1 to 9             | Jump to that step                                                | Player focused              |
| F                  | Open or close the fault deck                                     | Player focused              |
| C                  | Turn compare mode on or off                                      | Player focused              |
| T                  | Open or close the transcript                                     | Player focused              |
| /                  | Open search                                                      | Player focused              |
| ?                  | List the keys                                                    | Player focused              |
| Escape             | Close the open panel, sheet, dialog or tooltip; leave fullscreen | Anywhere in the player      |
| Tab, Shift+Tab     | Next or previous control or node                                 | Anywhere                    |
| Enter              | Activate the focused control                                     | A control                   |
| Left, Right arrow  | Move the playhead by one event                                   | Scrubber focused            |
| Page Up, Page Down | Move the playhead by one step                                    | Scrubber focused            |
| Up, Down arrow     | Move between options                                             | A selector, tabs or a group |

Keys specified and not built yet. Each row moves into the key map above, and into the player's key list, in the pull request of its task.

| Pending key        | Action                                            | Scope          | Visible control           | Task   |
| ------------------ | ------------------------------------------------- | -------------- | ------------------------- | ------ |
| R                  | Replay the current step from its start            | Player focused | "Replay step" button      | P1-142 |
| P                  | Play or pause, as Space does                      | Player focused | The play and pause button | P1-142 |
| 0                  | Fit view: camera zoom 1 (**CAM-3**)               | Player focused | "Fit view" button         | P1-147 |
| + or =             | Zoom in one level                                 | Player focused | "Zoom in" button          | P1-147 |
| -                  | Zoom out one level                                | Player focused | "Zoom out" button         | P1-147 |
| Shift + arrow keys | Pan the camera by a quarter of the scene viewport | Player focused | Four pan buttons          | P1-147 |

- **A11Y-20** The player must implement exactly this key map, and each pending key from the merge of its task on. Every action in it must also be reachable from a visible control.
- **A11Y-21** A single-key shortcut must act only while focus is inside the player, and never while focus is in a text field. A setting must turn all single-key shortcuts off. A shortcut must never act while Control, Alt or the Command key is held: Control or Command with `R`, `P`, `0`, `+` or `-` reloads, prints or zooms the page, and those must keep working (WCAG 1.4.4). From P1-142 on, `R` and `P` must not repeat while the key is held down.
- **A11Y-22** An embedded player must never bind a key on the host page or take focus on load.
- **A11Y-23** When a control has its own use for a key, as the scrubber has for the arrows, the control's use must win while it has focus. This covers the pending keys too. A letter, a digit, `+` or `-` typed in a text field, or in a select or list that finds an option by its first letter, must go to that control. Shift with an arrow key must go to the scrubber, a selector, tabs or a group while one of them has focus, and must pan the camera only otherwise. `R` and `P` belong to the player alone: the predict card and the customer-app pane are outside it, so they never receive these keys and must never bind them.
- **A11Y-24** There must be no keyboard trap, in fullscreen or anywhere else. Closing a panel must return focus to the control that opened it.

### Focus and targets

- **A11Y-25** Keyboard focus must always be visible as a ring of `--ls-stroke-ring` (2 px) in `--ls-color-focus-ring`, offset 2 px from the element, following its shape.
- **A11Y-26** The focused element must never be hidden by the bottom sheet, a sticky bar or the crop of a scene. A cropped scene must move its crop to show a node that receives focus.
- **A11Y-27** Every pointer target must be at least 44 by 44 px, counting padding. Timeline marks are the one exception (**TL-11**).
- **A11Y-28** Every action that can be done by dragging must also be possible with a single click or tap and with the keyboard.
- **A11Y-29** The key list (the `?` key) and the help link must be in the same place on every page that has a player.

### Content rules

- **A11Y-30** A page must reflow to a width of 320 px with no sideways scrolling, except inside the scene and data tables. It must work in both orientations.
- **A11Y-31** Meaning must never depend on colour, position or motion alone. Each state has a word, a glyph or a line style that carries it.
- **A11Y-32** Text and its background must reach 4.5:1. Outlines, glyphs and controls that carry meaning must reach 3:1 against what they touch. `tokens.md` lists every measured pair.

- **A11Y-33** Where a packet rests in reduced motion (A11Y-1, A11Y-5). A resting packet keeps to its own route and rests short of the receiving node, not on it: its leading edge, the far end of its shape and its tags along the route, lies 4 px (**TAG_GAP**) clear of the 8 px arrowhead, so it never covers the name or a chip of the node at the `to` end (#212, #216). No two packets at rest share a spot (#214): a packet takes the nearest place to that one that keeps 4 px from every packet already shown (a dropped packet at the midpoint, then the packets before it), first toward the node (down to its side), then back along the route. Where a short route cannot hold the packets that way, a packet may rest over the node's side, as far as centred on the route's end, but never on another packet: a packet under another one is lost (A11Y-5), a name only partly covered is not. If the packets still do not fit together, all of them rest centred on the route's end. The packet dropped at the route midpoint (**MOT-15**) keeps the midpoint, and an edge badge that a packet would cover (the cross or the hourglass) takes the nearest free slot beside it, in full motion as in reduced motion (#215). An order badge keeps A11Y-3 here too, with one exception: on the 56 px pair with a dropped reply on the route midpoint, where the badge cannot reach its line, it sits in the `from` half, on its own side of the pair, clear of every packet and never on another packet's tag row; `reduced-stills.spec.ts` pins the (scenario, step, message) cases that use it, so the set cannot grow silently (moving the dropped reply, MOT-15, is #230). The rule is geometry only: no event, no animation and no frame changes with it.

## Responsive behaviour

| Width             | Layout                                                                                 |
| ----------------- | -------------------------------------------------------------------------------------- |
| 1200 px and wider | Scene left, step card right, timeline full width below                                 |
| 768 to 1199 px    | Scene full width, step card below, timeline collapsible                                |
| Below 768 px      | Cropped scene, step card as a bottom sheet, timeline reduced to the current-step strip |

- **RSP-1** The page must use the layout this table gives for its width.
- **RSP-2** At 1200 px and wider, the page margins must be 16 px and the gutter 16 px. The card column must be 288 px wide at 1200 px and must grow by half of the page's extra width to at most 400 px: card = clamp(288, 288 + (w − 1200) / 2, 400). The scene takes the rest, to at most 1200 px.
- **RSP-3** A scene must keep the ratio 16:9 of its 1200 by 675 grid, whole or cropped.
- **RSP-4** A scene must be authored once. No lesson may carry a second layout for a narrow screen.
- **RSP-5** When a scene is cropped (**ID-7**), the visible window is the container's width divided by 0.72, in scene px, at 16:9. The window must show the focal region: the source and target nodes of the focal motion, with 16 scene px around them.
- **RSP-6** When the focal region is larger than the window, the window must start on the source node and pan to the target node with the packet, over the packet's travel time. In reduced motion it must show the target node, and a label in the control type role at the window's edge must name the source, as "from Mobile app".
- **RSP-7** Between steps, a cropped window must move to the next focal region over `--ls-motion-settle`. With no focal motion, the window shows the nodes the step changed, or the scene's top-left region when the step changed nothing.
- **RSP-8** A cropped scene must offer a "Whole scene" button that shows the full scene as a still overview with node names only, for orientation. The overview is exempt from **ID-5**; it must show no text below 12 px, so it shows only names that fit.
- **RSP-9** The bottom sheet must show the card's type label and title when collapsed and must expand to the full card. Collapsed, it must cover no more than 96 px of the scene.
- **RSP-10** No label may be clipped, overlapped or cut at 1200, 900 and 375 px, in both themes. These three widths are the reference widths for visual regression.

### Scene camera

Pending P1-147, under ADR-009 point 2. The camera is how a learner looks at a scene. It is not part of the lesson: the same step gives the same automatic view on every machine.

- **CAM-1** The scene must sit in a viewport that clips it. The viewport keeps the 16:9 ratio (**RSP-3**) and is as wide as the scene's container. The camera is one transform on the scene inside that viewport. Nothing else may pan or zoom a scene.
- **CAM-2** Camera zoom 1 is the scene at its scene scale (**ID-5**). At 864 px and wider that shows the whole scene. Narrower than 864 px it is the crop of **ID-7** and **RSP-5**: scale 0.72, with the window on the focal region. The zoom levels are 1, 1.25 and 1.5. A pinch or Control with the wheel may stop between levels. The camera must never zoom below 1 at any width, so it never shows a text below its token size (**TYP-4**).
- **CAM-3** "Fit view" must return the camera to zoom 1. At 864 px and wider that is the whole scene. Narrower than 864 px it is the window of **RSP-5** on the focal region of the current step, because the whole scene cannot be shown there without text below 12 px. The whole scene at those widths stays the "Whole scene" overview of **RSP-8**: a still with node names only. The overview is not a camera state. The camera keys do nothing while it is open, and Escape closes it.
- **CAM-4** The camera's window must never leave the scene: no pan or zoom may show space outside the 1200 by 675 grid.
- **CAM-5** The automatic target must be a pure function of the step and of the viewport's size. It is the focal region of **RSP-5**, centred, at the highest zoom level at which the region and its 16 scene px of margin fit the viewport. Where the region does not fit at zoom 1, **RSP-6** applies narrower than 864 px, and the target is the whole scene at 864 px and wider. Camera state must never be written to the trace, the URL fragment or the progress store. The Follow setting is the one thing kept, in the player's settings.
- **CAM-6** Narrower than 864 px the camera must follow: at each step it moves to that step's automatic target (**RSP-6**, **RSP-7**). At 864 px and wider it follows only while the learner's "Follow" control is on; the control is off by default, and it is a toggle button with a pressed state. A view the learner set by hand must hold until the next step begins where the camera follows, and until the learner changes it where it does not.
- **CAM-7** A camera move must use `--ls-motion-settle` and `--ls-ease-travel`, must animate `transform` only, and counts as one element toward **MOT-13**. It must start in the card's frame and never in the scene's commit frame. With the camera at rest, no timer and no animation frame may run (**MOT-7**), and the scene must be drawn sharp at the resting zoom.
- **CAM-8** Every camera action must work without a pointer and without a drag: the pending keys of the [key map](#key-map), and a visible button for each (**A11Y-20**, **A11Y-28**). A drag pans. A pinch zooms, and so does the wheel with Control or Command held. A plain wheel must scroll the page and must never zoom or pan the scene. A double click fits the view. A camera button is at least 44 by 44 px (**A11Y-27**) and sits outside the scene viewport, so it covers no node.
- **CAM-9** A node that receives focus must be brought inside the window (**A11Y-26**), by the smallest pan that shows the whole node. This holds at every zoom and with Follow off.
- **CAM-10** In reduced motion every camera change is a cut (**A11Y-1**). At 864 px and wider the camera must not change by itself, with Follow on or off (ADR-009: "no automatic camera move above 864 px"). The Follow setting is kept and has no effect while reduced motion is on; its button stays in place with `aria-disabled="true"` and reads "Follow, off in reduced motion". A change the learner makes still acts, as a cut: a zoom, a pan, "Fit view", and the pan that brings a focused node into the window (**CAM-9**).
- **CAM-11** Camera changes must be silent: no live region announces a pan or a zoom. The zoom buttons expose the level in their names, as "Zoom in, now 1.25 times". At zoom 1.5 "Zoom in" is disabled with `aria-disabled`, and at zoom 1 "Zoom out" is; neither is removed.
- **CAM-12** In compare mode the two scenes share one camera: the same zoom and the same window at all times (**CMP-5**). The automatic target is the smallest region that holds both focal regions.
- **CAM-13** HTML chrome must never be placed over the scene viewport, apart from the bottom sheet of **RSP-9**. The predict card and the customer-app pane sit outside the viewport at every width and are not moved or scaled by the camera ([`design/lesson-companions.md`](design/lesson-companions.md), **LAY-1** to **LAY-10**).

## Performance budget

The budgets are the plan's. This section adds how the design keeps inside them.

| Budget                     | Limit                                                      |
| -------------------------- | ---------------------------------------------------------- |
| Main-thread work per frame | 8 ms or less unthrottled; 16 ms or less at 4x CPU throttle |
| Frame rate                 | 60 fps on a 2019 mid-range laptop (manual release check)   |
| CPU when paused            | No timer and no animation frame running                    |
| Lesson page transfer       | 300 KB gzipped or less, excluding fonts                    |
| Player JavaScript          | 60 KB gzipped or less                                      |
| Simulation WASM            | 150 KB gzipped or less for the WASM one lesson loads       |
| Lesson data                | 20 KB gzipped or less per lesson                           |
| JS heap on a lesson page   | 50 MB or less after ten replays                            |
| Scene complexity           | 400 SVG elements or fewer; 12 or fewer animating at once   |
| Simulation run             | 50 ms or less per scenario in the browser                  |
| Fonts                      | 70 KB or less for Latin, three files                       |
| First render               | Static first frame visible before the WASM loads           |

- **PERF-1** A scene must hold 400 SVG elements or fewer, counting every element inside the scene's root, including symbols in use and pattern definitions.
- **PERF-2** A component must stay inside its element allowance: node 9; store node 12 plus 6 for each row; edge 4; packet with its tags 10; zone 2; regulated-scope region 4; order badge 3; pattern definitions 28 in all (the hatch and up to eight key patterns).
- **PERF-3** A sprite's device-size scaling must be computed when the scene's size changes, never per frame.
- **PERF-4** The hatch and the key swatches must be SVG patterns defined once per scene: one hatch, and for each key pattern in use an ink pattern and its `dim` twin, eight key patterns at most. The icons and glyphs must be `<use>` references to the one sprite.
- **PERF-5** No element may carry a `style` attribute, and no style may be set through script. State is expressed by classes and data attributes that the token stylesheet styles.
- **PERF-6** The first frame of every lesson must be meaningful as a still: all nodes, edges and zones, with no state. It is rendered at build time by the same renderer.
- **PERF-7** No filter, mask, blur, blend mode or `foreignObject` may be used in a scene.

## Examples

A worked reading of two steps, from the [`idempotent-retry`](contracts/examples/idempotent-retry.json) example trace, shows how the rules combine. The amount is 120.00 EUR.

Step "first-attempt" (a MECHANISM card):

1. A request packet, a pill labelled `PAY`, leaves the Mobile app for the Payments API. It carries the amount tag `120.00 EUR` and the key tag `k:7f3a`. The two nodes and the edge are lit; the key store and the ledger are dimmed.
2. The packet travels for 380 ms: 320 ms plus twice the 30 ms of simulated latency. It eases out on arrival and is absorbed over 120 ms.
3. After the 80 ms gap, a row fades into the key store over 240 ms, with a tick in its gutter. Then the ledger posts `120.00` in the `Dr` column, and 80 ms later in the `Cr` column. The two legs share a `concurrent` group in the trace; the stagger is visual only, and the timeline joins them with a bracket. Both amounts are ink. Neither is red or green.
4. The invariant bar's first cell changes from a dash to a tick: "Debits equal credits: 120.00 EUR".
5. A response packet, a notched pill labelled `PAID`, leaves the Payments API. Its `drop` belongs to the next step, so it rests at the midpoint of its route, still in flight.

Step "reply-lost" (a FAILURE card, "The reply is lost", with a broken vermilion rule and a cross):

1. The resting packet loses its fill and takes a broken outline and a cross, over 120 ms. Nothing moves.
2. After the 80 ms gap, the edge shows a cross badge at the break.
3. The invariant bar still shows a tick. The money is safe and only the reply is lost. The client doesn't know that, which is what the next step is about.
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

No plan value is contradicted except in the three deviations below. D3 goes further in journal form (R22). A refinement adds a value the plan left open.

### Deviations

| #   | Plan value                                                               | Measured                                                                                                     | This specification                                                                                                                                                                                                            |
| --- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Ghost is "Muted at 60%" with an outline of 3:1 or better, in both themes | In Sheet, Muted at 60% over the canvas is `#98A1AB`: 2.41:1 on the canvas and 2.61:1 on a card. It fails 3:1 | Ghost in Sheet is Muted at 78% over the canvas, `#7D8793`: 3.36:1 on the canvas, 3.64:1 on a card and 3.12:1 on the band. Vault keeps 60% (`#626C78`)                                                                         |
| D2  | The compare strip sits "between" the two designs                         | At 1200 px, a strip between two columns would leave each scene under 500 px wide                             | At 1200 px and wider the strip runs at full width directly under the two scenes. From 768 to 1199 px it sits between the stacked designs, as the plan says                                                                    |
| D3  | The T-account is a "two-column mini table, Dr left, Cr right"            | One ledger node holds several accounts, and each `post-entry` names its account                              | The T-account has three columns: account, `Dr` and `Cr` (**MON-7**). `Dr` is still left of `Cr`, and the rule between them still forms the T. When an amount needs more than half the table, the T becomes journal form (R22) |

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
| R22 | T-account journal form                 | MON-7's T switches to journal form when an amount needs more than half the table; compact units and a wrapped currency code are rejected                                                                                      | An amount is never cut (TYP-10). A balanced entry puts the same amount on both sides, so the classic T cuts from 1 000 000.00 EUR at 0.72                                                           |
| R23 | Chevrons under a packet                | A packet resting at the route midpoint may cover the chevrons. They keep their place                                                                                                                                          | The resting packet shows the same state by its own shape and tags (**PAL-15**), and the arrowhead still shows direction. Chevrons that jump aside when a packet stops would read as a second motion |
| R24 | Scrubber step                          | Until event positions exist (the timeline, P0-27, selects by mark), the scrubber's Left and Right arrows, and Page Up and Page Down, move the playhead by one step; Page keys are handled by the player, not the native range | The key map says one event for the arrows; the player has frames only at step boundaries, and a native range moves Page keys by a tenth of its range, which skips steps in long lessons             |
| R25 | Node name without a repeated icon word | The accessible name of a node leaves the icon word out when it is the node's own name ("Ledger, Services zone", not "Ledger, ledger, Services zone")                                                                          | A screen reader would say the same word twice. The icon word stays wherever it adds the kind of thing ("Payments API, payments service, ...")                                                       |

### Amendments of 2026-12-12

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
| Key map, **A11Y-20**     | 17 rows                                               | Six pending keys: `R`, `P`, `0`, `+`, `-` and Shift with the arrows                                               | P1-142, P1-147    |
| **A11Y-21**, **A11Y-23** | Single keys act in the player, outside text fields    | Also never with Control, Alt or Command held; a control's own use of a pending key wins                           | Now               |
| **A11Y-1**               | Nine motions with a reduced-motion form               | Five more rows: the chevrons, the two rings and the two kinds of camera change                                    | With each task    |

Sizes that these rules state (the ring's 16 and 32 px, the zoom levels, the pan of a quarter viewport) become named constants in [`tokens.md`](design-language/tokens.md#player-constants) in the pull request that builds them (**ID-3**). The conformance checklist gains its rows the same way.

### Requests to other owners

These are not design questions. They are schema additions that would let the renderer read a fact instead of deriving it. Until they land, the derivations above are normative, so no task is blocked.

| Request                                                                                                                 | Owner                       |
| ----------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| An optional regulated-scope list in `[scene]` of `lesson.toml`, as rectangles on the grid with a label                  | Solution Architect (P0-18)  |
| An optional `reply_to` on `send` in a trace minor version, to replace the open-request derivation                       | Solution Architect (P0-10)  |
| A lint in `sdc check` for **ID-10**, **NEP-4**, **NEP-19**, **NEP-25** and **PAL-9**                                    | Product Engineer (P0-19)    |
| A lint in `sdc check` for amounts longer than the T-account's journal-form capacity (28 code points at 0.72, **MON-7**) | Product Engineer (P0-19)    |
| The state vocabulary of R9 adopted by `sim-models` authors                                                              | Principal Software Engineer |
