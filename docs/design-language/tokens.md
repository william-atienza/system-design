# Ledger Sheet tokens

Owner: P0-05 (Motion and Visual Designer). Status: normative. Part of the [Ledger Sheet design language](../design-language.md).

This page is the source of every token value. P0-06 copies each name verbatim into `packages/tokens/src/tokens.css` and must not invent or rename one. A value that a component needs and that is not on this page is a gap in this page: raise it, and don't add a local value.

- A token is a CSS custom property on the root element. Names start with `--ls-`.
- "Sheet" is the light theme and the default. "Vault" is the dark theme. A token with one value is the same in both.
- Hex values are written in upper case. A colour token is always opaque, except `--ls-color-scrim`.

## Colour

| Token                     | Sheet                  | Vault              | Use                                                     |
| ------------------------- | ---------------------- | ------------------ | ------------------------------------------------------- |
| `--ls-color-canvas`       | `#F4F6F8`              | `#0D131C`          | The sheet: scene and page background                    |
| `--ls-color-card`         | `#FFFFFF`              | `#151D29`          | Node boxes, step cards, panels                          |
| `--ls-color-band`         | `#EAEEF2`              | `#172030`          | Current-step band on the timeline                       |
| `--ls-color-ink`          | `#14202E`              | `#E6ECF2`          | Text, node outlines                                     |
| `--ls-color-muted`        | `#5B6877`              | `#9AA7B5`          | Secondary text, idle edges                              |
| `--ls-color-in-flight`    | `#1F5FD1`              | `#6EA8FF`          | A request or message travelling                         |
| `--ls-color-committed`    | `#0B7A6B`              | `#3CCBB4`          | Success, durable write                                  |
| `--ls-color-failed`       | `#C2360F`              | `#FF8A5C`          | Error, invariant broken                                 |
| `--ls-color-compensating` | `#7B3FB8`              | `#C79BFF`          | Reversal, refund, rollback step                         |
| `--ls-color-waiting`      | `#8A5A00`              | `#F2B544`          | Timeout, retry, backoff, queued                         |
| `--ls-color-ghost`        | `#7D8793`              | `#626C78`          | Outline of a duplicate or discarded message. Never text |
| `--ls-color-dim`          | `#64717F`              | `#7B8693`          | Text and lines of a dimmed element                      |
| `--ls-color-on-state`     | `#FFFFFF`              | `#0D131C`          | Text and glyphs on a solid state fill                   |
| `--ls-color-zone-rule`    | `#7D8793`              | `#626C78`          | Zone rules, edges of the current-step band              |
| `--ls-color-focus-ring`   | `#14202E`              | `#E6ECF2`          | Keyboard focus ring                                     |
| `--ls-color-rule`         | `#D3D9E0`              | `#2A3545`          | Decorative hairlines                                    |
| `--ls-color-hatch`        | `#C9D1DA`              | `#313D4F`          | Regulated-scope hatch lines                             |
| `--ls-color-scrim`        | `rgb(20 32 46 / 0.48)` | `rgb(0 0 0 / 0.6)` | The veil behind a modal dialog                          |

The eight palette roles of the plan are `ink`, `muted`, `in-flight`, `committed`, `failed`, `compensating`, `waiting` and `ghost`. The other tokens are defined by this specification.

How the derived values were chosen:

- `ghost` is Muted mixed over the canvas, then fixed as an opaque colour: at 78% in Sheet and at 60% in Vault. The plan's 60% fails 3:1 in Sheet (2.41:1), so Sheet uses 78%. This is deviation D1 of the specification.
- `zone-rule` has the same value as `ghost` in each theme. It is a separate token because its meaning is different: a solid structural line, not a discarded message.
- `dim` is Muted mixed over the canvas at 94% in Sheet and at 78% in Vault. It is a colour that keeps text at 4.5:1 on both surfaces of its theme and is clearly weaker than Muted.
- `on-state` is the card colour in Sheet and the canvas colour in Vault.
- `focus-ring` has the value of `ink`. It is a separate token so that it can change without touching text.
- `band`, `rule` and `hatch` are steps from the canvas towards Muted. They are texture and carry no meaning alone.

## Measured contrast

Ratios are WCAG 2.2 contrast ratios, computed from the sRGB relative luminance of the two hex values and rounded down to two decimals. P0-06's contrast test recomputes every row from the CSS source.

Requirement key: **4.5** is text (WCAG 1.4.3). **3** is a meaningful outline, glyph or control (WCAG 1.4.11). **none** is texture that carries no meaning alone; its ratio is listed for the record.

### Sheet: foreground on surface

| Foreground     | Value     | On canvas | On card | On band | Requirement                       | Result |
| -------------- | --------- | --------- | ------- | ------- | --------------------------------- | ------ |
| `ink`          | `#14202E` | 15.19     | 16.46   | 14.11   | 4.5 on canvas and card; 3 on band | Pass   |
| `muted`        | `#5B6877` | 5.25      | 5.68    | 4.87    | 4.5 on canvas and card; 3 on band | Pass   |
| `in-flight`    | `#1F5FD1` | 5.36      | 5.80    | 4.98    | 4.5 on canvas and card; 3 on band | Pass   |
| `committed`    | `#0B7A6B` | 4.83      | 5.23    | 4.49    | 4.5 on canvas and card; 3 on band | Pass   |
| `failed`       | `#C2360F` | 5.06      | 5.48    | 4.70    | 4.5 on canvas and card; 3 on band | Pass   |
| `compensating` | `#7B3FB8` | 5.97      | 6.47    | 5.54    | 4.5 on canvas and card; 3 on band | Pass   |
| `waiting`      | `#8A5A00` | 5.47      | 5.92    | 5.08    | 4.5 on canvas and card; 3 on band | Pass   |
| `dim`          | `#64717F` | 4.60      | 4.98    | 4.27    | 4.5 on canvas and card; 3 on band | Pass   |
| `ghost`        | `#7D8793` | 3.36      | 3.64    | 3.12    | 3 on all three                    | Pass   |
| `zone-rule`    | `#7D8793` | 3.36      | 3.64    | 3.12    | 3 on all three                    | Pass   |
| `focus-ring`   | `#14202E` | 15.19     | 16.46   | 14.11   | 3 on all three                    | Pass   |
| `rule`         | `#D3D9E0` | 1.31      | 1.42    | 1.21    | none                              | n/a    |
| `hatch`        | `#C9D1DA` | 1.42      | 1.54    | 1.32    | none                              | n/a    |

### Sheet: other pairs

| Foreground           | Background               | Ratio | Requirement | Result | Where it occurs                                                  |
| -------------------- | ------------------------ | ----- | ----------- | ------ | ---------------------------------------------------------------- |
| `on-state` `#FFFFFF` | `in-flight` `#1F5FD1`    | 5.80  | 4.5         | Pass   | Text and glyph on a solid chip, packet or bar                    |
| `on-state` `#FFFFFF` | `committed` `#0B7A6B`    | 5.23  | 4.5         | Pass   | Text and glyph on a solid chip, packet or bar                    |
| `on-state` `#FFFFFF` | `failed` `#C2360F`       | 5.48  | 4.5         | Pass   | Text and glyph on a solid chip, packet or bar                    |
| `on-state` `#FFFFFF` | `compensating` `#7B3FB8` | 6.47  | 4.5         | Pass   | Text and glyph on a solid chip, packet or bar                    |
| `on-state` `#FFFFFF` | `waiting` `#8A5A00`      | 5.92  | 4.5         | Pass   | Text and glyph on a solid chip, packet or bar                    |
| `canvas` `#F4F6F8`   | `ink` `#14202E`          | 15.19 | 4.5         | Pass   | Label of a fault toggle that is on                               |
| `card` `#FFFFFF`     | `canvas` `#F4F6F8`       | 1.08  | none        | n/a    | A card on the sheet. The card's outline or rule carries its edge |
| `band` `#EAEEF2`     | `canvas` `#F4F6F8`       | 1.07  | none        | n/a    | The band's two `zone-rule` edges carry its extent                |

### Vault: foreground on surface

| Foreground     | Value     | On canvas | On card | On band | Requirement                       | Result |
| -------------- | --------- | --------- | ------- | ------- | --------------------------------- | ------ |
| `ink`          | `#E6ECF2` | 15.65     | 14.23   | 13.72   | 4.5 on canvas and card; 3 on band | Pass   |
| `muted`        | `#9AA7B5` | 7.60      | 6.91    | 6.66    | 4.5 on canvas and card; 3 on band | Pass   |
| `in-flight`    | `#6EA8FF` | 7.72      | 7.02    | 6.77    | 4.5 on canvas and card; 3 on band | Pass   |
| `committed`    | `#3CCBB4` | 9.22      | 8.38    | 8.08    | 4.5 on canvas and card; 3 on band | Pass   |
| `failed`       | `#FF8A5C` | 8.02      | 7.29    | 7.03    | 4.5 on canvas and card; 3 on band | Pass   |
| `compensating` | `#C79BFF` | 8.48      | 7.71    | 7.43    | 4.5 on canvas and card; 3 on band | Pass   |
| `waiting`      | `#F2B544` | 10.17     | 9.25    | 8.91    | 4.5 on canvas and card; 3 on band | Pass   |
| `dim`          | `#7B8693` | 5.03      | 4.57    | 4.41    | 4.5 on canvas and card; 3 on band | Pass   |
| `ghost`        | `#626C78` | 3.49      | 3.17    | 3.06    | 3 on all three                    | Pass   |
| `zone-rule`    | `#626C78` | 3.49      | 3.17    | 3.06    | 3 on all three                    | Pass   |
| `focus-ring`   | `#E6ECF2` | 15.65     | 14.23   | 13.72   | 3 on all three                    | Pass   |
| `rule`         | `#2A3545` | 1.50      | 1.36    | 1.31    | none                              | n/a    |
| `hatch`        | `#313D4F` | 1.69      | 1.54    | 1.48    | none                              | n/a    |

### Vault: other pairs

| Foreground           | Background               | Ratio | Requirement | Result | Where it occurs                                                  |
| -------------------- | ------------------------ | ----- | ----------- | ------ | ---------------------------------------------------------------- |
| `on-state` `#0D131C` | `in-flight` `#6EA8FF`    | 7.72  | 4.5         | Pass   | Text and glyph on a solid chip, packet or bar                    |
| `on-state` `#0D131C` | `committed` `#3CCBB4`    | 9.22  | 4.5         | Pass   | Text and glyph on a solid chip, packet or bar                    |
| `on-state` `#0D131C` | `failed` `#FF8A5C`       | 8.02  | 4.5         | Pass   | Text and glyph on a solid chip, packet or bar                    |
| `on-state` `#0D131C` | `compensating` `#C79BFF` | 8.48  | 4.5         | Pass   | Text and glyph on a solid chip, packet or bar                    |
| `on-state` `#0D131C` | `waiting` `#F2B544`      | 10.17 | 4.5         | Pass   | Text and glyph on a solid chip, packet or bar                    |
| `canvas` `#0D131C`   | `ink` `#E6ECF2`          | 15.65 | 4.5         | Pass   | Label of a fault toggle that is on                               |
| `card` `#151D29`     | `canvas` `#0D131C`       | 1.09  | none        | n/a    | A card on the sheet. The card's outline or rule carries its edge |
| `band` `#172030`     | `canvas` `#0D131C`       | 1.14  | none        | n/a    | The band's two `zone-rule` edges carry its extent                |

Findings:

- Every text role is 4.5:1 or better on both surfaces in both themes. The lowest is Committed in Sheet on the canvas, at 4.83:1. This confirms the plan's claim of 4.8:1 or better.
- The state colours stay at 3:1 or better on the band, where they are used for marks only. Text must not sit on the band (**TL-8**).
- Ghost is 3:1 or better as an outline on all three surfaces.
- `dim` passes as text, so a dimmed element stays readable.

## Type

| Token                 | Value                                                                                                                          | Use                                        |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------ |
| `--ls-font-sans`      | `"IBM Plex Sans", "IBM Plex Sans Fallback", system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif` | Interface and prose                        |
| `--ls-font-mono`      | `"IBM Plex Mono", "IBM Plex Mono Fallback", ui-monospace, "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace`     | Amounts, keys, identifiers, chips, code    |
| `--ls-text-12`        | `12px`                                                                                                                         | Chips, data, zone labels                   |
| `--ls-text-14`        | `14px`                                                                                                                         | Controls, node names, amounts              |
| `--ls-text-16`        | `16px`                                                                                                                         | Body                                       |
| `--ls-text-20`        | `20px`                                                                                                                         | Card titles                                |
| `--ls-text-24`        | `24px`                                                                                                                         | Section titles                             |
| `--ls-text-32`        | `32px`                                                                                                                         | Page titles                                |
| `--ls-leading-12`     | `16px`                                                                                                                         | Line height for 12 px text                 |
| `--ls-leading-14`     | `20px`                                                                                                                         | Line height for 14 px text                 |
| `--ls-leading-16`     | `24px`                                                                                                                         | Line height for 16 px text                 |
| `--ls-leading-20`     | `28px`                                                                                                                         | Line height for 20 px text                 |
| `--ls-leading-24`     | `32px`                                                                                                                         | Line height for 24 px text                 |
| `--ls-leading-32`     | `40px`                                                                                                                         | Line height for 32 px text                 |
| `--ls-weight-regular` | `400`                                                                                                                          | Body, controls, all mono text              |
| `--ls-weight-strong`  | `600`                                                                                                                          | Titles, node names, zone labels. Sans only |
| `--ls-tracking-caps`  | `0.04em`                                                                                                                       | Letter spacing of uppercase text           |
| `--ls-measure-prose`  | `70ch`                                                                                                                         | Greatest line length of prose              |

The type roles that combine these tokens are in the specification's [Type roles](../design-language.md#type-roles) table.

## Space and size

| Token                  | Value  | Use                                       |
| ---------------------- | ------ | ----------------------------------------- |
| `--ls-grid`            | `8px`  | The scene grid step                       |
| `--ls-space-4`         | `4px`  | Half-step, inside components only         |
| `--ls-space-8`         | `8px`  | Padding inside nodes and chips            |
| `--ls-space-12`        | `12px` | Half-step, inside components only         |
| `--ls-space-16`        | `16px` | Page margin, gutter, card padding         |
| `--ls-space-24`        | `24px` | Between blocks                            |
| `--ls-space-32`        | `32px` | Between sections                          |
| `--ls-space-48`        | `48px` | Between page regions                      |
| `--ls-space-64`        | `64px` | Page top and bottom                       |
| `--ls-size-target`     | `44px` | Smallest pointer target                   |
| `--ls-size-icon`       | `24px` | Actor icon in a node                      |
| `--ls-size-icon-small` | `16px` | Icons and glyphs outside nodes            |
| `--ls-size-glyph`      | `12px` | Glyph inside a chip or a row gutter       |
| `--ls-size-packet`     | `16px` | Height of a packet, a tag and a stamp     |
| `--ls-size-chip`       | `20px` | Height of a state chip                    |
| `--ls-focus-offset`    | `2px`  | Gap between an element and its focus ring |

## Radius, stroke and dash

| Token               | Value   | Use                                                                |
| ------------------- | ------- | ------------------------------------------------------------------ |
| `--ls-radius-node`  | `8px`   | Node and store-node corners                                        |
| `--ls-radius-card`  | `8px`   | Step cards, panels, dialogs                                        |
| `--ls-radius-edge`  | `8px`   | Corners of an edge route                                           |
| `--ls-radius-pill`  | `8px`   | Packets, amount tags                                               |
| `--ls-radius-chip`  | `4px`   | State chips, fault tags, toggles                                   |
| `--ls-radius-bar`   | `2px`   | Timeline bars                                                      |
| `--ls-stroke-hair`  | `1px`   | Zone rules, table rules, chip outlines, each line of a double      |
| `--ls-stroke-line`  | `1.5px` | Node outlines, edges, icons, violated outlines                     |
| `--ls-stroke-ring`  | `2px`   | Focus ring, playhead, card accent rules                            |
| `--ls-stroke-spine` | `4px`   | Node spine                                                         |
| `--ls-dash-async`   | `6 4`   | Asynchronous edge                                                  |
| `--ls-dash-broken`  | `12 4`  | Failed outline, fault tag                                          |
| `--ls-dash-ghost`   | `4 4`   | Ghost outline, former scope outline                                |
| `--ls-dash-dotted`  | `0 4`   | Waiting outline. Drawn with round line caps, so each dash is a dot |
| `--ls-gap-double`   | `3px`   | Distance between the two lines of a replication edge               |
| `--ls-hatch-pitch`  | `8px`   | Distance between hatch lines, measured across them                 |

Dash tokens are `stroke-dasharray` values in px. They don't scale with the scene.

## Motion

| Token                    | Value                          | Reduced motion | Use                                                      |
| ------------------------ | ------------------------------ | -------------- | -------------------------------------------------------- |
| `--ls-motion-instant`    | `120ms`                        | `120ms`        | Chip changes, ticks, focus rings, invariant cells        |
| `--ls-motion-quick`      | `240ms`                        | `120ms`        | Row inserts, value changes, highlights, card changes     |
| `--ls-motion-travel-min` | `320ms`                        | `0ms`          | Shortest packet travel                                   |
| `--ls-motion-travel-max` | `900ms`                        | `0ms`          | Longest packet travel                                    |
| `--ls-motion-settle`     | `480ms`                        | `120ms`        | Layout change between steps, pan of a cropped scene      |
| `--ls-motion-scene`      | `720ms`                        | `120ms`        | Entering or leaving compare mode, zooming to a sub-scene |
| `--ls-motion-gap`        | `80ms`                         | `80ms`         | Pause between a cause and its effect                     |
| `--ls-ease-travel`       | `cubic-bezier(0.4, 0, 0.2, 1)` | n/a            | Packet travel, pans, layout changes                      |
| `--ls-ease-arrive`       | `cubic-bezier(0, 0, 0.2, 1)`   | `linear`       | Elements that enter                                      |
| `--ls-ease-stop`         | `cubic-bezier(0.4, 0, 1, 1)`   | n/a            | A dropped packet                                         |
| `--ls-ease-fade`         | `linear`                       | `linear`       | Opacity crossfades                                       |

- Reduced-motion values apply under `prefers-reduced-motion: reduce` and under the player's "Reduce motion" setting, which sets `data-motion="reduce"` on the player.
- In reduced motion a `settle` or `scene` change is a cut with a 120 ms opacity crossfade. Nothing changes position (**A11Y-2**).
- Travel time at normal motion is `min(900, 320 + 2 × latency)` in ms (**MOT-2**).

## Player constants

These are not CSS custom properties. The player and the content compiler use them as named constants. The names are for P0-23 and P0-24. Every size that a rule of the specification states in px is in this table (**ID-3**).

| Constant                                               | Value                       | Rule                   |
| ------------------------------------------------------ | --------------------------- | ---------------------- |
| `SCENE_WIDTH`, `SCENE_HEIGHT`                          | 1200, 675 scene px          | **ID-2**               |
| `SCENE_SCALE_MIN`, `SCENE_SCALE_MAX`                   | 0.72, 1                     | **ID-5**               |
| `NODE_WIDTH`, `NODE_HEIGHT`                            | 272, 64 scene px            | **NEP-1**              |
| `STORE_WIDTH`                                          | 352 scene px                | **NEP-10**             |
| `STORE_ROW_HEIGHT`, `STORE_ROWS_MAX`                   | 24 scene px, 4              | **NEP-10**             |
| `ZONE_GAP_MIN`, `ZONE_RULE_OFFSET`                     | 48, 32 scene px             | **ID-10**, **ID-11**   |
| `EDGE_PORT_SHIFT`                                      | 8 scene px                  | **NEP-18**             |
| `NODES_MAX`, `EDGES_MAX`                               | 9, 12                       | **NEP-31**             |
| `PACKETS_VISIBLE_MAX`, `PACKETS_TRAVELLING_MAX`        | 4, 2                        | **NEP-32**             |
| `STATE_COLOURS_MAX`                                    | 3                           | **PAL-8**              |
| `KEY_PATTERNS_MAX`                                     | 4                           | **MON-6**              |
| `SVG_ELEMENTS_MAX`, `ANIMATING_MAX`                    | 400, 12                     | **PERF-1**, **MOT-13** |
| `CARD_WORDS_MAX`                                       | 60                          | **TYP-6**              |
| `LABEL_PX_MIN`                                         | 12 px                       | **TYP-4**              |
| `SPEEDS`                                               | 0.5, 1, 2                   | **MOT-11**             |
| `BREAKPOINT_MEDIUM`, `BREAKPOINT_WIDE`                 | 768, 1200 px                | **RSP-1**              |
| `NODE_X_MIN`, `NODE_X_MAX`, `NODE_Y_MIN`, `NODE_Y_MAX` | 136, 1064, 32, 640 scene px | **NEP-33**             |
| `STORE_X_MIN`, `STORE_X_MAX`                           | 176, 1024 scene px          | **NEP-33**             |
| `ZONE_LABEL_X`, `FIRST_ZONE_TOP_MIN`                   | 8, 24 scene px              | **ID-10**, **ID-12**   |
| `EDGE_BEND_OFFSET`                                     | 16 scene px                 | **NEP-18**             |
| `CHIP_PADDING_X`, `CHIP_GLYPH_GAP`, `CHIP_WORD_MAX`    | 6 px, 4 px, 14 characters   | **NEP-7**, **NEP-8**   |
| `DOUBLE_OUTLINE_GAP`                                   | 2 px                        | **PAL-15**             |
| `ARROWHEAD_LENGTH`, `ARROWHEAD_WIDTH`                  | 8, 6 px                     | **NEP-20**             |
| `CHEVRON_SIZE`, `CHEVRON_PITCH`, `CHEVRON_COUNT`       | 6 px, 16 px, 3              | **NEP-22**             |
| `EDGE_BADGE_SIZE`                                      | 16 px                       | **PAL-16**             |
| `PACKET_WIDTH_BASE`, `PACKET_WIDTH_PER_CHAR`           | 12, 8 px                    | **NEP-23**             |
| `PACKET_NOTCH`, `PACKET_POINT`                         | 4, 4 px                     | **NEP-26**             |
| `TAG_GAP`                                              | 4 px                        | **MON-2**              |
| `KEY_SWATCH_SIZE`, `KEY_HASH_LENGTH`                   | 12 px, 4 characters         | **MON-4**              |
| `ORDER_BADGE_OFFSET`                                   | 8 px                        | **NEP-30**             |
| `STORE_GUTTER_WIDTH`, `STORE_COLUMNS_MAX`              | 16 px, 3                    | **NEP-13**, **NEP-15** |
| `BALANCE_BAR_HEIGHT`                                   | 2 px                        | **MON-10**             |
| `FAULT_TAG_HEIGHT`                                     | 16 px                       | **FLT-5**              |
| `INVARIANT_CELL_HEIGHT_MIN`, `INVARIANTS_MAX`          | 44 px, 4                    | **INV-2**, **INV-3**   |
| `LANE_HEIGHT`, `BAR_HEIGHT`, `BAR_WIDTH_MIN`           | 24, 12, 8 px                | **TL-2**, **TL-3**     |
| `BAR_GLYPH_INSIDE_MIN`, `BAR_GLYPH_GAP`                | 16, 4 px                    | **TL-4**               |
| `DIAMOND_SIZE`, `PENNANT_SIZE`, `STATE_TICK_HEIGHT`    | 12, 12, 8 px                | **TL-5**, **TL-6**     |
| `TIMELINE_TARGET_MIN`                                  | 24 px                       | **TL-11**              |
| `CARD_ACCENT_WIDTH`, `STATE_DIFF_LINES_MAX`            | 2 px, 6                     | **CARD-3**, **CARD-6** |
| `CARD_COLUMN_MIN`, `CARD_COLUMN_MAX`                   | 288, 400 px                 | **RSP-2**              |
| `CROP_PADDING`                                         | 16 scene px                 | **RSP-5**              |
| `SHEET_COLLAPSED_MAX`                                  | 96 px                       | **RSP-9**              |
| `REDUCED_STEP_HOLD_MIN`                                | 2000 ms                     | **A11Y-6**             |
