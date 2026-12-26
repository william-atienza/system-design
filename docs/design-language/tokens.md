# Ledger Sheet tokens

Owner: P0-05 (Motion and Visual Designer). Status: normative. Part of the [Ledger Sheet design language](../design-language.md). The values of the Live Rails redesign (P1-150) are in [Live Rails values](#live-rails-values); they take effect task by task.

This page is the source of every token value. P0-06 copies each name verbatim into `packages/tokens/src/tokens.css` and must not invent or rename one. A value that a component needs and that is not on this page is a gap in this page: raise it, and don't add a local value.

- A token is a CSS custom property on the root element. Names start with `--ls-`.
- "Sheet" is the light theme and the default. "Vault" is the dark theme. A token with one value is the same in both.
- Hex values are written in upper case. A colour token is always opaque, except `--ls-color-scrim`.

## Colour

| Token                     | Sheet                  | Vault              | Use                                                                                                                  |
| ------------------------- | ---------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `--ls-color-paper`        | `#EEF1EC`              | `#091412`          | The page background and the surface behind long prose                                                                |
| `--ls-color-canvas`       | `#F8FAF6`              | `#0D1C19`          | The stage: the background of a scene and of the deck. The name is kept, so the specification's `stage` is this token |
| `--ls-color-card`         | `#FFFFFF`              | `#122420`          | Node boxes, cards, panels                                                                                            |
| `--ls-color-band`         | `#E3E8E1`              | `#172C27`          | Even zone bands, the current-step band. No `dim` text sits on it                                                     |
| `--ls-color-ink`          | `#0B1F1B`              | `#E8F1EC`          | Text, outlines, lit node plates, icon tiles                                                                          |
| `--ls-color-muted`        | `#4E5F59`              | `#9FB3AB`          | Secondary text, idle rail lines                                                                                      |
| `--ls-color-in-flight`    | `#1B56D0`              | `#7DB2FF`          | A request or message travelling                                                                                      |
| `--ls-color-committed`    | `#086F60`              | `#3FD2B8`          | Success, durable write                                                                                               |
| `--ls-color-failed`       | `#B9300C`              | `#FF906A`          | Error, invariant broken                                                                                              |
| `--ls-color-compensating` | `#7437B3`              | `#CDA6FF`          | Reversal, refund, rollback step                                                                                      |
| `--ls-color-waiting`      | `#7D5100`              | `#F4BC4E`          | Timeout, retry, backoff, queued                                                                                      |
| `--ls-color-ghost`        | `#75837D`              | `#6A8279`          | Outline of a duplicate or discarded message. Never text                                                              |
| `--ls-color-dim`          | `#5F6E68`              | `#7F938B`          | Text and lines of a dimmed element. Text only on paper, stage and card                                               |
| `--ls-color-on-state`     | `#FFFFFF`              | `#091412`          | Text and glyphs on a solid state fill                                                                                |
| `--ls-color-zone-rule`    | `#75837D`              | `#6A8279`          | Zone rules, edges of the current-step band                                                                           |
| `--ls-color-focus-ring`   | `#0B1F1B`              | `#E8F1EC`          | Keyboard focus ring                                                                                                  |
| `--ls-color-rule`         | `#CFD7D0`              | `#27403A`          | Hairlines, rail beds, card plates, the plate of a node at rest                                                       |
| `--ls-color-hatch`        | `#C3CCC5`              | `#2E4942`          | Regulated-scope hatch lines                                                                                          |
| `--ls-color-accent`       | `#D4F23E`              | `#D4F23E`          | The marker: primary button, play button, current route stop, the hero phrase. Never in a scene                       |
| `--ls-color-accent-ink`   | `#0B1F1B`              | `#0B1F1B`          | Text, glyphs and the outline on an accent fill                                                                       |
| `--ls-color-mark`         | `#D4F23E`              | `#2F3D0E`          | Fill of a touched row and of a marked fact in prose                                                                  |
| `--ls-color-plate`        | `#0B1F1B`              | `#000000`          | The plate of a primary button and of the play button                                                                 |
| `--ls-color-vault-band`   | `#0A1A17`              | `#050D0B`          | Background of the home hero band                                                                                     |
| `--ls-color-logo-tile`    | `#FFFFFF`              | `#FFFFFF`          | The tile behind the icon of a provider in a cloud view (**CLD-26**). Never behind text                               |
| `--ls-color-scrim`        | `rgb(11 31 27 / 0.48)` | `rgb(0 0 0 / 0.6)` | The veil behind a modal dialog                                                                                       |

The eight palette roles of the plan are `ink`, `muted`, `in-flight`, `committed`, `failed`, `compensating`, `waiting` and `ghost`. The other tokens are defined by this specification.

How the values were chosen:

- The values come from rule LR-1 of the redesign specification (P1-150). LR-1 gives no value for `ghost`, `focus-ring`, `hatch` and `scrim`. `ghost` has the value of `zone-rule`. `focus-ring` has the value of `ink`. `hatch` is one step from `rule` towards Muted. `scrim` is the Sheet ink at 48%; in Vault it is black at 60%.
- `--ls-color-canvas` is the stage that a scene is drawn on. The page uses `--ls-color-paper`.
- `ghost` and `zone-rule` are separate tokens because their meanings are different: a discarded message, and a solid structural line.
- `on-state` is the card colour in Sheet and the paper colour in Vault.
- `accent` and `accent-ink` are the same in both themes. `mark` is the accent in Sheet and a dark olive in Vault, where a chartreuse row would glare.
- `logo-tile` is white in both themes (P1-330, ADR-018). The Azure and Google icons have no background of their own, and the site must not change an icon.
- `plate` is the Sheet ink in Sheet and black in Vault. A node's plate does not use it: it is `ink` when the node is lit and `rule` at rest (**ID-24**).
- Inside the home hero band every token takes its Vault value in both themes (**ID-26**). The background of the band is the `vault-band` value of the page theme.
- `band`, `rule` and `hatch` are texture and carry no meaning alone.

## Measured contrast

Ratios are WCAG 2.2 contrast ratios, computed from the sRGB relative luminance of the two hex values and rounded down to two decimals. The contrast test recomputes every row from the CSS source.

Requirement key: **4.5** is text (WCAG 1.4.3). **3** is a meaningful outline, glyph or control (WCAG 1.4.11). **none** is texture that carries no meaning alone; its ratio is listed for the record.

A foreground on `vault-band` has its Vault value in both themes (**ID-26**).

### Sheet: foreground on surface

| Foreground     | Value     | On paper | On canvas | On card | On band | Requirement                                                                             | Result |
| -------------- | --------- | -------- | --------- | ------- | ------- | --------------------------------------------------------------------------------------- | ------ |
| `ink`          | `#0B1F1B` | 15.03    | 16.30     | 17.12   | 13.78   | 4.5 on all four                                                                         | Pass   |
| `muted`        | `#4E5F59` | 5.93     | 6.43      | 6.76    | 5.44    | 4.5 on all four                                                                         | Pass   |
| `in-flight`    | `#1B56D0` | 5.60     | 6.08      | 6.38    | 5.13    | 4.5 on all four                                                                         | Pass   |
| `committed`    | `#086F60` | 5.33     | 5.79      | 6.08    | 4.89    | 4.5 on all four                                                                         | Pass   |
| `failed`       | `#B9300C` | 5.27     | 5.72      | 6.01    | 4.83    | 4.5 on all four                                                                         | Pass   |
| `compensating` | `#7437B3` | 6.26     | 6.80      | 7.14    | 5.74    | 4.5 on all four                                                                         | Pass   |
| `waiting`      | `#7D5100` | 6.04     | 6.55      | 6.88    | 5.54    | 4.5 on all four                                                                         | Pass   |
| `dim`          | `#5F6E68` | 4.70     | 5.10      | 5.36    | 4.31    | 4.5 on paper, canvas and card. Not used as text on band (**PAL-18**); 3 as a line there | Pass   |
| `ghost`        | `#75837D` | 3.47     | 3.77      | 3.96    | 3.18    | 3 on all four                                                                           | Pass   |
| `zone-rule`    | `#75837D` | 3.47     | 3.77      | 3.96    | 3.18    | 3 on all four                                                                           | Pass   |
| `focus-ring`   | `#0B1F1B` | 15.03    | 16.30     | 17.12   | 13.78   | 3 on all four                                                                           | Pass   |
| `rule`         | `#CFD7D0` | 1.29     | 1.39      | 1.47    | 1.18    | none                                                                                    | n/a    |
| `hatch`        | `#C3CCC5` | 1.44     | 1.56      | 1.64    | 1.32    | none                                                                                    | n/a    |

### Sheet: other pairs

| Foreground               | Background               | Ratio | Requirement | Result | Where it occurs                                                                                                   |
| ------------------------ | ------------------------ | ----- | ----------- | ------ | ----------------------------------------------------------------------------------------------------------------- |
| `on-state` `#FFFFFF`     | `in-flight` `#1B56D0`    | 6.38  | 4.5         | Pass   | Text and glyph on a solid chip, packet or disc                                                                    |
| `on-state` `#FFFFFF`     | `committed` `#086F60`    | 6.08  | 4.5         | Pass   | Text and glyph on a solid chip, packet or disc                                                                    |
| `on-state` `#FFFFFF`     | `failed` `#B9300C`       | 6.01  | 4.5         | Pass   | Text and glyph on a solid chip, packet or disc                                                                    |
| `on-state` `#FFFFFF`     | `compensating` `#7437B3` | 7.14  | 4.5         | Pass   | Text and glyph on a solid chip, packet or disc                                                                    |
| `on-state` `#FFFFFF`     | `waiting` `#7D5100`      | 6.88  | 4.5         | Pass   | Text and glyph on a solid chip, packet or disc                                                                    |
| `canvas` `#F8FAF6`       | `ink` `#0B1F1B`          | 16.30 | 4.5         | Pass   | Label of a fault toggle that is on                                                                                |
| `card` `#FFFFFF`         | `ink` `#0B1F1B`          | 17.12 | 3           | Pass   | The icon on a node's icon tile                                                                                    |
| `card` `#FFFFFF`         | `dim` `#5F6E68`          | 5.36  | 3           | Pass   | The icon on a dimmed node's tile                                                                                  |
| `accent-ink` `#0B1F1B`   | `accent` `#D4F23E`       | 13.51 | 4.5         | Pass   | Label and glyph of a primary button, the play button, the hero phrase                                             |
| `ink` `#0B1F1B`          | `mark` `#D4F23E`         | 13.51 | 4.5         | Pass   | Text of a touched row; a marked amount or key in prose                                                            |
| `muted` `#4E5F59`        | `mark` `#D4F23E`         | 5.33  | 4.5         | Pass   | Muted text of a touched row                                                                                       |
| `in-flight` `#1B56D0`    | `mark` `#D4F23E`         | 5.03  | 4.5         | Pass   | A state word or glyph in a touched row                                                                            |
| `committed` `#086F60`    | `mark` `#D4F23E`         | 4.79  | 4.5         | Pass   | A state word or glyph in a touched row                                                                            |
| `failed` `#B9300C`       | `mark` `#D4F23E`         | 4.74  | 4.5         | Pass   | A state word or glyph in a touched row                                                                            |
| `compensating` `#7437B3` | `mark` `#D4F23E`         | 5.63  | 4.5         | Pass   | A state word or glyph in a touched row                                                                            |
| `waiting` `#7D5100`      | `mark` `#D4F23E`         | 5.43  | 4.5         | Pass   | A state word or glyph in a touched row                                                                            |
| `muted` `#4E5F59`        | `rule` `#CFD7D0`         | 4.60  | 3           | Pass   | An idle rail line, or the lit line of a ghost message, on its bed                                                 |
| `dim` `#5F6E68`          | `rule` `#CFD7D0`         | 3.64  | 3           | Pass   | A dimmed rail line on its bed                                                                                     |
| `in-flight` `#1B56D0`    | `rule` `#CFD7D0`         | 4.34  | 3           | Pass   | A lit rail line on its bed                                                                                        |
| `committed` `#086F60`    | `rule` `#CFD7D0`         | 4.13  | 3           | Pass   | A lit rail line on its bed                                                                                        |
| `failed` `#B9300C`       | `rule` `#CFD7D0`         | 4.09  | 3           | Pass   | A lit rail line on its bed                                                                                        |
| `compensating` `#7437B3` | `rule` `#CFD7D0`         | 4.85  | 3           | Pass   | A lit rail line on its bed                                                                                        |
| `waiting` `#7D5100`      | `rule` `#CFD7D0`         | 4.68  | 3           | Pass   | A lit rail line on its bed                                                                                        |
| `zone-rule` `#75837D`    | `rule` `#CFD7D0`         | 2.69  | none        | n/a    | Not used. This pair is why an idle rail line is Muted, not the `zone-rule` value the redesign specification named |
| `ink` `#E8F1EC`          | `vault-band` `#0A1A17`   | 15.53 | 4.5         | Pass   | Hero title and lead (Vault ink in both themes)                                                                    |
| `muted` `#9FB3AB`        | `vault-band` `#0A1A17`   | 8.10  | 4.5         | Pass   | Hero caption (Vault Muted in both themes)                                                                         |
| `accent` `#D4F23E`       | `vault-band` `#0A1A17`   | 14.12 | 3           | Pass   | The hero phrase and the primary button against the band                                                           |
| `zone-rule` `#6A8279`    | `vault-band` `#0A1A17`   | 4.33  | 3           | Pass   | Outline of the secondary button on the band (Vault value)                                                         |
| `accent` `#D4F23E`       | `paper` `#EEF1EC`        | 1.11  | none        | n/a    | The accent fill is told from the page by its `accent-ink` outline (**PAL-17**)                                    |
| `accent` `#D4F23E`       | `card` `#FFFFFF`         | 1.26  | none        | n/a    | As above, on a card                                                                                               |
| `mark` `#D4F23E`         | `card` `#FFFFFF`         | 1.26  | none        | n/a    | A touched row. Its gutter glyph carries it (**NEP-15a**)                                                          |
| `card` `#FFFFFF`         | `paper` `#EEF1EC`        | 1.13  | none        | n/a    | A card on the page. Its outline carries its edge                                                                  |
| `canvas` `#F8FAF6`       | `paper` `#EEF1EC`        | 1.08  | none        | n/a    | The stage on the page. Its outline carries its edge                                                               |
| `band` `#E3E8E1`         | `canvas` `#F8FAF6`       | 1.18  | none        | n/a    | An even zone band. The zone rule carries its edge                                                                 |
| `plate` `#0B1F1B`        | `paper` `#EEF1EC`        | 15.03 | none        | n/a    | A button plate. The button's outline carries its edge                                                             |

### Vault: foreground on surface

| Foreground     | Value     | On paper | On canvas | On card | On band | Requirement                                                                             | Result |
| -------------- | --------- | -------- | --------- | ------- | ------- | --------------------------------------------------------------------------------------- | ------ |
| `ink`          | `#E8F1EC` | 16.26    | 15.22     | 14.03   | 12.78   | 4.5 on all four                                                                         | Pass   |
| `muted`        | `#9FB3AB` | 8.48     | 7.94      | 7.32    | 6.66    | 4.5 on all four                                                                         | Pass   |
| `in-flight`    | `#7DB2FF` | 8.64     | 8.08      | 7.45    | 6.79    | 4.5 on all four                                                                         | Pass   |
| `committed`    | `#3FD2B8` | 9.92     | 9.28      | 8.56    | 7.79    | 4.5 on all four                                                                         | Pass   |
| `failed`       | `#FF906A` | 8.43     | 7.89      | 7.27    | 6.62    | 4.5 on all four                                                                         | Pass   |
| `compensating` | `#CDA6FF` | 9.36     | 8.76      | 8.07    | 7.35    | 4.5 on all four                                                                         | Pass   |
| `waiting`      | `#F4BC4E` | 10.84    | 10.14     | 9.35    | 8.52    | 4.5 on all four                                                                         | Pass   |
| `dim`          | `#7F938B` | 5.75     | 5.38      | 4.96    | 4.52    | 4.5 on paper, canvas and card. Not used as text on band (**PAL-18**); 3 as a line there | Pass   |
| `ghost`        | `#6A8279` | 4.53     | 4.24      | 3.91    | 3.56    | 3 on all four                                                                           | Pass   |
| `zone-rule`    | `#6A8279` | 4.53     | 4.24      | 3.91    | 3.56    | 3 on all four                                                                           | Pass   |
| `focus-ring`   | `#E8F1EC` | 16.26    | 15.22     | 14.03   | 12.78   | 3 on all four                                                                           | Pass   |
| `rule`         | `#27403A` | 1.67     | 1.57      | 1.44    | 1.31    | none                                                                                    | n/a    |
| `hatch`        | `#2E4942` | 1.91     | 1.79      | 1.65    | 1.50    | none                                                                                    | n/a    |

### Vault: other pairs

| Foreground               | Background               | Ratio | Requirement | Result | Where it occurs                                                                                                   |
| ------------------------ | ------------------------ | ----- | ----------- | ------ | ----------------------------------------------------------------------------------------------------------------- |
| `on-state` `#091412`     | `in-flight` `#7DB2FF`    | 8.64  | 4.5         | Pass   | Text and glyph on a solid chip, packet or disc                                                                    |
| `on-state` `#091412`     | `committed` `#3FD2B8`    | 9.92  | 4.5         | Pass   | Text and glyph on a solid chip, packet or disc                                                                    |
| `on-state` `#091412`     | `failed` `#FF906A`       | 8.43  | 4.5         | Pass   | Text and glyph on a solid chip, packet or disc                                                                    |
| `on-state` `#091412`     | `compensating` `#CDA6FF` | 9.36  | 4.5         | Pass   | Text and glyph on a solid chip, packet or disc                                                                    |
| `on-state` `#091412`     | `waiting` `#F4BC4E`      | 10.84 | 4.5         | Pass   | Text and glyph on a solid chip, packet or disc                                                                    |
| `canvas` `#0D1C19`       | `ink` `#E8F1EC`          | 15.22 | 4.5         | Pass   | Label of a fault toggle that is on                                                                                |
| `card` `#122420`         | `ink` `#E8F1EC`          | 14.03 | 3           | Pass   | The icon on a node's icon tile                                                                                    |
| `card` `#122420`         | `dim` `#7F938B`          | 4.96  | 3           | Pass   | The icon on a dimmed node's tile                                                                                  |
| `accent-ink` `#0B1F1B`   | `accent` `#D4F23E`       | 13.51 | 4.5         | Pass   | Label and glyph of a primary button, the play button, the hero phrase                                             |
| `ink` `#E8F1EC`          | `mark` `#2F3D0E`         | 10.15 | 4.5         | Pass   | Text of a touched row; a marked amount or key in prose                                                            |
| `muted` `#9FB3AB`        | `mark` `#2F3D0E`         | 5.29  | 4.5         | Pass   | Muted text of a touched row                                                                                       |
| `in-flight` `#7DB2FF`    | `mark` `#2F3D0E`         | 5.39  | 4.5         | Pass   | A state word or glyph in a touched row                                                                            |
| `committed` `#3FD2B8`    | `mark` `#2F3D0E`         | 6.19  | 4.5         | Pass   | A state word or glyph in a touched row                                                                            |
| `failed` `#FF906A`       | `mark` `#2F3D0E`         | 5.26  | 4.5         | Pass   | A state word or glyph in a touched row                                                                            |
| `compensating` `#CDA6FF` | `mark` `#2F3D0E`         | 5.84  | 4.5         | Pass   | A state word or glyph in a touched row                                                                            |
| `waiting` `#F4BC4E`      | `mark` `#2F3D0E`         | 6.76  | 4.5         | Pass   | A state word or glyph in a touched row                                                                            |
| `muted` `#9FB3AB`        | `rule` `#27403A`         | 5.05  | 3           | Pass   | An idle rail line, or the lit line of a ghost message, on its bed                                                 |
| `dim` `#7F938B`          | `rule` `#27403A`         | 3.42  | 3           | Pass   | A dimmed rail line on its bed                                                                                     |
| `in-flight` `#7DB2FF`    | `rule` `#27403A`         | 5.14  | 3           | Pass   | A lit rail line on its bed                                                                                        |
| `committed` `#3FD2B8`    | `rule` `#27403A`         | 5.91  | 3           | Pass   | A lit rail line on its bed                                                                                        |
| `failed` `#FF906A`       | `rule` `#27403A`         | 5.02  | 3           | Pass   | A lit rail line on its bed                                                                                        |
| `compensating` `#CDA6FF` | `rule` `#27403A`         | 5.57  | 3           | Pass   | A lit rail line on its bed                                                                                        |
| `waiting` `#F4BC4E`      | `rule` `#27403A`         | 6.46  | 3           | Pass   | A lit rail line on its bed                                                                                        |
| `zone-rule` `#6A8279`    | `rule` `#27403A`         | 2.70  | none        | n/a    | Not used. This pair is why an idle rail line is Muted, not the `zone-rule` value the redesign specification named |
| `ink` `#E8F1EC`          | `vault-band` `#050D0B`   | 17.05 | 4.5         | Pass   | Hero title and lead (Vault ink in both themes)                                                                    |
| `muted` `#9FB3AB`        | `vault-band` `#050D0B`   | 8.89  | 4.5         | Pass   | Hero caption (Vault Muted in both themes)                                                                         |
| `accent` `#D4F23E`       | `vault-band` `#050D0B`   | 15.50 | 3           | Pass   | The hero phrase and the primary button against the band                                                           |
| `zone-rule` `#6A8279`    | `vault-band` `#050D0B`   | 4.75  | 3           | Pass   | Outline of the secondary button on the band (Vault value)                                                         |
| `accent` `#D4F23E`       | `paper` `#091412`        | 14.78 | none        | n/a    | The accent fill is told from the page by its `accent-ink` outline (**PAL-17**)                                    |
| `accent` `#D4F23E`       | `card` `#122420`         | 12.75 | none        | n/a    | As above, on a card                                                                                               |
| `mark` `#2F3D0E`         | `card` `#122420`         | 1.38  | none        | n/a    | A touched row. Its gutter glyph carries it (**NEP-15a**)                                                          |
| `card` `#122420`         | `paper` `#091412`        | 1.15  | none        | n/a    | A card on the page. Its outline carries its edge                                                                  |
| `canvas` `#0D1C19`       | `paper` `#091412`        | 1.06  | none        | n/a    | The stage on the page. Its outline carries its edge                                                               |
| `band` `#172C27`         | `canvas` `#0D1C19`       | 1.19  | none        | n/a    | An even zone band. The zone rule carries its edge                                                                 |
| `plate` `#000000`        | `paper` `#091412`        | 1.12  | none        | n/a    | A button plate. The button's outline carries its edge                                                             |

Findings:

- Every text role is 4.5:1 or better on paper, stage and card in both themes, and every text role but `dim` is 4.5:1 or better on the band too. The lowest text pair is `dim` on paper in Sheet, 4.70:1. `dim` on the band is 4.31:1 in Sheet, so `dim` text never sits on a band (**PAL-18**); a dimmed node keeps its card fill. `dim` on the mark is 4.23:1 in Sheet and 3.59:1 in Vault. That pair is not in the tables because it is not used: the mark is never drawn on a dimmed node (**PAL-18**).
- Every meaningful line is 3:1 or better against what it touches. The lowest is `ghost` and `zone-rule` on the band in Sheet, 3.18:1.
- LR-54 drew the idle rail line in the `zone-rule` value. On its bed that is 2.69:1 in Sheet and 2.70:1 in Vault, which fails 3:1, so the idle line stays Muted as **NEP-16** already had it: 4.60:1 and 5.05:1.
- The accent is 1.11:1 on paper in Sheet, so an accent fill is never the only sign of anything: it carries an `accent-ink` outline (**PAL-17**).
- `mark` on a card is 1.26:1 in Sheet and 1.38:1 in Vault. It is a highlight, not a signal: the gutter glyph carries a touched row, and the words carry a marked fact (**PAL-19**).

## Type

| Token                   | Value                                                                                                                | Use                                                               |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `--ls-font-sans`        | `"SDA Sans", "SDA Sans Fallback", system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif` | Interface and prose                                               |
| `--ls-font-mono`        | `"SDA Mono", "SDA Mono Fallback", ui-monospace, "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace`     | Amounts, keys, identifiers, chips, code                           |
| `--ls-text-12`          | `12px`                                                                                                               | Chips, data, zone labels                                          |
| `--ls-text-14`          | `14px`                                                                                                               | Controls, node names, amounts                                     |
| `--ls-text-16`          | `16px`                                                                                                               | Body                                                              |
| `--ls-text-20`          | `20px`                                                                                                               | Card titles                                                       |
| `--ls-text-24`          | `24px`                                                                                                               | Section titles                                                    |
| `--ls-text-32`          | `32px`                                                                                                               | Page titles                                                       |
| `--ls-text-36`          | `36px`                                                                                                               | Lesson title, home section titles; hero title below 640 px        |
| `--ls-text-44`          | `44px`                                                                                                               | Hero title from 640 to 999 px                                     |
| `--ls-text-60`          | `60px`                                                                                                               | Hero title at 1000 px and wider                                   |
| `--ls-leading-12`       | `16px`                                                                                                               | Line height for 12 px text                                        |
| `--ls-leading-14`       | `20px`                                                                                                               | Line height for 14 px text                                        |
| `--ls-leading-16`       | `24px`                                                                                                               | Line height for 16 px text                                        |
| `--ls-leading-20`       | `28px`                                                                                                               | Line height for 20 px text                                        |
| `--ls-leading-24`       | `32px`                                                                                                               | Line height for 24 px text                                        |
| `--ls-leading-32`       | `40px`                                                                                                               | Line height for 32 px text                                        |
| `--ls-leading-36`       | `40px`                                                                                                               | Line height for 36 px text                                        |
| `--ls-leading-44`       | `46px`                                                                                                               | Line height for 44 px text                                        |
| `--ls-leading-60`       | `62px`                                                                                                               | Line height for 60 px text                                        |
| `--ls-weight-regular`   | `400`                                                                                                                | Body, controls, all mono text                                     |
| `--ls-weight-strong`    | `600`                                                                                                                | Titles, node names, zone labels. Sans only                        |
| `--ls-tracking-caps`    | `0.04em`                                                                                                             | Letter spacing of uppercase text                                  |
| `--ls-tracking-wide`    | `0.08em`                                                                                                             | Letter spacing of the zone-label role (zone labels, column heads) |
| `--ls-tracking-display` | `-0.025em`                                                                                                           | Letter spacing of the three display sizes                         |
| `--ls-measure-prose`    | `70ch`                                                                                                               | Greatest line length of prose                                     |

The type roles that combine these tokens are in the specification's [Type roles](../design-language.md#type-roles) table. No font file is added (**TYP-3**): the three files measure 53.2 KB of the 70 KB budget. The specification's 30, 28 and 22 px titles and its 15.5 px body are not in the scale; **TYP-15** and the type roles give the sizes used instead.

## Space and size

| Token                  | Value  | Use                                                         |
| ---------------------- | ------ | ----------------------------------------------------------- |
| `--ls-grid`            | `8px`  | The scene grid step                                         |
| `--ls-space-4`         | `4px`  | Half-step, inside components only                           |
| `--ls-space-8`         | `8px`  | Padding inside nodes and chips                              |
| `--ls-space-12`        | `12px` | Half-step, inside components only                           |
| `--ls-space-16`        | `16px` | Page margin, gutter, card padding                           |
| `--ls-space-24`        | `24px` | Between blocks                                              |
| `--ls-space-32`        | `32px` | Between sections                                            |
| `--ls-space-48`        | `48px` | Between page regions                                        |
| `--ls-space-64`        | `64px` | Page top and bottom                                         |
| `--ls-size-target`     | `44px` | Smallest pointer target                                     |
| `--ls-size-icon`       | `18px` | Actor icon inside its tile                                  |
| `--ls-size-tile`       | `30px` | The icon tile of a node. 24 px in a store node's header row |
| `--ls-size-icon-small` | `16px` | Icons and glyphs outside nodes                              |
| `--ls-size-glyph`      | `12px` | Glyph inside a chip or a row gutter                         |
| `--ls-size-packet`     | `22px` | Height of a packet                                          |
| `--ls-size-stamp`      | `16px` | Height of a stamp and of a fault tag (they keep 16 px)      |
| `--ls-size-chip`       | `20px` | Height of a state chip and of a tag                         |
| `--ls-focus-offset`    | `2px`  | Gap between an element and its focus ring                   |

## Radius, stroke and dash

| Token                 | Value     | Use                                                                |
| --------------------- | --------- | ------------------------------------------------------------------ |
| `--ls-radius-node`    | `10px`    | Node and store-node corners                                        |
| `--ls-radius-card`    | `18px`    | Cards, panels, dialogs, the stage card and the hero stage          |
| `--ls-radius-control` | `12px`    | Buttons and inputs                                                 |
| `--ls-radius-edge`    | `8px`     | Corners of an edge route                                           |
| `--ls-radius-pill`    | `11px`    | Packets: fully rounded ends at 22 px                               |
| `--ls-radius-chip`    | `5px`     | State chips, tags, fault tags, toggles, a marked fact              |
| `--ls-radius-tile`    | `7px`     | The icon tile of a node                                            |
| `--ls-radius-bar`     | `2px`     | Timeline bars                                                      |
| `--ls-stroke-hair`    | `1px`     | Zone rules, table rules, chip outlines, each line of a double      |
| `--ls-stroke-line`    | `1.5px`   | Node outlines, edges, icons, violated outlines                     |
| `--ls-stroke-ring`    | `2px`     | Focus ring, playhead, card accent rules                            |
| `--ls-stroke-lit`     | `3px`     | The lit line of a rail                                             |
| `--ls-stroke-spine`   | `4px`     | Node spine                                                         |
| `--ls-stroke-bed`     | `7px`     | The bed of a rail                                                  |
| `--ls-dash-async`     | `6 4`     | Asynchronous edge                                                  |
| `--ls-dash-broken`    | `12 4`    | Failed outline, fault tag                                          |
| `--ls-dash-ghost`     | `4 4`     | Ghost outline, former scope outline                                |
| `--ls-dash-dotted`    | `0 4`     | Waiting outline. Drawn with round line caps, so each dash is a dot |
| `--ls-dash-unknown`   | `8 3 2 3` | Unknown outline: a long dash, then a short dash                    |
| `--ls-dash-zone`      | `2 4`     | Zone rules                                                         |
| `--ls-gap-double`     | `3px`     | Distance between the two lines of a replication edge               |
| `--ls-hatch-pitch`    | `8px`     | Distance between hatch lines, measured across them                 |
| `--ls-plate-card`     | `5px`     | Offset of a card's plate                                           |
| `--ls-plate-control`  | `3px`     | Offset of a button's plate                                         |
| `--ls-plate-node`     | `4px`     | Offset of a node's plate                                           |

Dash tokens are `stroke-dasharray` values in px. They don't scale with the scene. `--ls-stroke-spine` leaves with the node spine: P1-151 removes its row when no stylesheet uses it.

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
| `--ls-motion-loop`       | `6000ms`                       | `0ms`          | One turn of a lesson preview (**HOME-9**)                |
| `--ls-ease-travel`       | `cubic-bezier(0.4, 0, 0.2, 1)` | n/a            | Packet travel, pans, layout changes                      |
| `--ls-ease-arrive`       | `cubic-bezier(0, 0, 0.2, 1)`   | `linear`       | Elements that enter                                      |
| `--ls-ease-stop`         | `cubic-bezier(0.4, 0, 1, 1)`   | n/a            | A dropped packet                                         |
| `--ls-ease-fade`         | `linear`                       | `linear`       | Opacity crossfades                                       |

- Reduced-motion values apply under `prefers-reduced-motion: reduce` and under the player's "Reduce motion" setting, which sets `data-motion="reduce"` on the player.
- In reduced motion a `settle` or `scene` change is a cut with a 120 ms opacity crossfade. Nothing changes position (**A11Y-2**).
- Travel time at normal motion is `min(900, 320 + 2 × latency)` in ms (**MOT-2**).
- The redesign specification's other numbers are mapped onto these tokens, so no further duration enters the code (**MOT-1**): the arrival ring and one period of the flow dashes take `--ls-motion-settle` (the specification said 420 and 520 ms), the slip's fade takes `--ls-motion-instant` (160 ms), the pause between hero chunks takes `--ls-motion-scene` (700 ms), and the hold at the end of the hero loop is four times `--ls-motion-scene` (2,800 ms). The brand mark crosses once in `--ls-motion-scene` and does not loop.

## Player constants

These are not CSS custom properties. The player and the content compiler use them as named constants. The names are for P0-23 and P0-24. Every size that a rule of the specification states in px is in this table (**ID-3**).

| Constant                                                       | Value                       | Rule                   |
| -------------------------------------------------------------- | --------------------------- | ---------------------- |
| `SCENE_WIDTH`, `SCENE_HEIGHT`                                  | 1200, 675 scene px          | **ID-2**               |
| `SCENE_SCALE_MIN`, `SCENE_SCALE_MAX`                           | 0.72, 1                     | **ID-5**               |
| `NODE_WIDTH`, `NODE_HEIGHT`                                    | 272, 64 scene px            | **NEP-1**              |
| `STORE_WIDTH`                                                  | 352 scene px                | **NEP-10**             |
| `STORE_ROW_HEIGHT`, `STORE_ROWS_MAX`                           | 24 scene px, 4              | **NEP-10**             |
| `ZONE_GAP_MIN`, `ZONE_RULE_OFFSET`                             | 48, 32 scene px             | **ID-10**, **ID-11**   |
| `EDGE_PORT_SHIFT`                                              | 8 scene px                  | **NEP-18**             |
| `NODES_MAX`, `EDGES_MAX`                                       | 9, 12                       | **NEP-31**             |
| `PACKETS_VISIBLE_MAX`, `PACKETS_TRAVELLING_MAX`                | 4, 2                        | **NEP-32**             |
| `STATE_COLOURS_MAX`                                            | 3                           | **PAL-8**              |
| `KEY_PATTERNS_MAX`                                             | 4                           | **MON-6**              |
| `SVG_ELEMENTS_MAX`, `ANIMATING_MAX`                            | 400, 12                     | **PERF-1**, **MOT-13** |
| `CARD_WORDS_MAX`                                               | 60                          | **TYP-6**              |
| `LABEL_PX_MIN`                                                 | 12 px                       | **TYP-4**              |
| `SPEEDS`                                                       | 0.5, 1, 2                   | **MOT-11**             |
| `BREAKPOINT_MEDIUM`, `BREAKPOINT_WIDE`                         | 640, 1000 px                | **RSP-1**              |
| `NODE_X_MIN`, `NODE_X_MAX`, `NODE_Y_MIN`, `NODE_Y_MAX`         | 136, 1064, 32, 640 scene px | **NEP-33**             |
| `STORE_X_MIN`, `STORE_X_MAX`                                   | 176, 1024 scene px          | **NEP-33**             |
| `FIRST_ZONE_TOP_MIN`                                           | 24 scene px                 | **ID-10**              |
| `ZONE_BAND_OPACITY`                                            | 0.55                        | **ID-11**              |
| `ZONE_LABEL_INSET`, `ZONE_LABEL_DROP`                          | 12, 18 px                   | **ID-12**              |
| `NODE_PLATE_OFFSET`                                            | 4 px                        | **ID-24**              |
| `ICON_TILE_SIZE`, `ICON_TILE_SIZE_STORE`                       | 30, 24 px                   | **NEP-2**, **NEP-10**  |
| `TILE_ICON_SIZE`                                               | 18 px                       | **ICO-2**              |
| `TILE_X`, `NAME_GAP`                                           | 8, 10 px                    | **NEP-2**              |
| `CHIP_HANG_INSET`                                              | 10 px                       | **NEP-7a**             |
| `REF_BASELINE`                                                 | 0.91 of the name row        | **NEP-7a**             |
| `RAIL_BED_WIDTH`, `RAIL_LIT_WIDTH`                             | 7, 3 px                     | **NEP-16**, **NEP-22** |
| `EDGE_BEND_OFFSET`                                             | 16 scene px                 | **NEP-18**             |
| `EDGE_BEND_ROOM`                                               | 96 scene px                 | **NEP-18**             |
| `EDGE_ENTRY`                                                   | 24 scene px                 | **NEP-18**             |
| `CHIP_PADDING_X`, `CHIP_GLYPH_GAP`, `CHIP_WORD_MAX`            | 6 px, 4 px, 14 characters   | **NEP-7**, **NEP-8**   |
| `DOUBLE_OUTLINE_GAP`                                           | 2 px                        | **PAL-15**             |
| `ARROWHEAD_LENGTH`, `ARROWHEAD_WIDTH`                          | 8, 9 px                     | **NEP-20**             |
| `CHEVRON_SIZE`, `CHEVRON_PITCH`, `CHEVRON_COUNT`               | 6 px, 16 px, 3              | **NEP-22**             |
| `EDGE_BADGE_SIZE`                                              | 16 px                       | **PAL-16**             |
| `ROW_ENTER_RISE`                                               | 6 px                        | **NEP-14**             |
| `FLOW_DASH_GAP`, `FLOW_DASH_PERIOD`, `FLOW_SEGMENT_MIN`        | 5, 16, 24 px                | **NEP-22a**            |
| `RING_SIZE_FROM`, `RING_SIZE_TO`                               | 16, 42 px                   | **MOT-16**             |
| `LATENCY_BADGE_RAIL_MIN`, `LATENCY_BADGE_OFFSET`               | 96, 14 px                   | **NEP-34**             |
| `PACKET_HEIGHT`                                                | 22 px                       | **NEP-23**             |
| `PACKET_WIDTH_BASE`, `PACKET_WIDTH_PER_CHAR`                   | 28, 8 px                    | **NEP-23**             |
| `PACKET_WIDTH_PER_CHAR_LONG`, `LONG_LABEL_CHAR_WIDTH`          | 7, 6.72 px                  | **NEP-23**             |
| `PACKET_LABEL_WIDE`, `PACKET_LABEL_CHEVRON`                    | 4, 5 characters             | **NEP-23**             |
| `TAG_HEIGHT`                                                   | 20 px                       | **MON-1**              |
| `REST_PAST`                                                    | 4 px                        | **A11Y-33**            |
| `PACKET_NOTCH`, `PACKET_POINT`                                 | 4, 4 px                     | **NEP-26**             |
| `TAG_GAP`                                                      | 4 px                        | **MON-2**              |
| `KEY_SWATCH_SIZE`, `KEY_HASH_LENGTH`                           | 12 px, 4 characters         | **MON-4**              |
| `ORDER_BADGE_OFFSET`                                           | 8 px                        | **NEP-30**             |
| `STORE_GUTTER_WIDTH`, `STORE_COLUMNS_MAX`                      | 16 px, 3                    | **NEP-13**, **NEP-15** |
| `BALANCE_BAR_HEIGHT`                                           | 2 px                        | **MON-10**             |
| `FAULT_TAG_HEIGHT`                                             | 16 px                       | **FLT-5**              |
| `INVARIANT_CELL_HEIGHT_MIN`, `INVARIANTS_MAX`                  | 44 px, 4                    | **INV-2**, **INV-3**   |
| `LANE_HEIGHT`, `BAR_HEIGHT`, `BAR_WIDTH_MIN`                   | 24, 12, 8 px                | **TL-2**, **TL-3**     |
| `BAR_GLYPH_INSIDE_MIN`, `BAR_GLYPH_GAP`                        | 16, 4 px                    | **TL-4**               |
| `DIAMOND_SIZE`, `PENNANT_SIZE`, `STATE_TICK_HEIGHT`            | 12, 12, 8 px                | **TL-5**, **TL-6**     |
| `TIMELINE_TARGET_MIN`                                          | 24 px                       | **TL-11**              |
| `CARD_ACCENT_WIDTH`, `STATE_DIFF_LINES_MAX`                    | 2 px, 6                     | **CARD-3**, **CARD-6** |
| `SHELL_PADDING`                                                | 24 px                       | **LSN-2**              |
| `SCENE_WIDTH_WHOLE`, `SCENE_WIDTH_MAX`                         | 864, 1920 px                | **RSP-2**              |
| `BENCH_CHROME`, `BENCH_CHROME_LOW`, `BENCH_CHROME_FULL`        | 340, 284, 256 px            | **RSP-2**              |
| `HOME_SHELL_MIN`, `HOME_SHELL_MAX`, `HOME_CHROME`              | 1232, 1920, 440 px          | **RSP-2**              |
| `STEP_COLUMNS_MIN`                                             | 1428 px                     | **RSP-11**             |
| `RAIL_COLUMN`, `RAIL_COLUMN_MAX`, `BENCH_GAP`                  | 320, 480, 24 px             | **LSN-2**              |
| `GAUGE_WIDTH`                                                  | 240 px                      | **INV-12**             |
| `ROUTE_STOP_WIDTH`, `ROUTE_STOP_HEIGHT`, `ROUTE_CURRENT_SCALE` | 28, 24 px, 1.5              | **LSN-5**              |
| `ROUTE_STOP_WIDTH_WIDE` (from 640 px)                          | 24 px                       | **LSN-5**              |
| `PLAY_BUTTON_WIDTH`                                            | 112 px                      | **LSN-6**              |
| `PHONE_WIDTH`, `PHONE_HEIGHT_MIN`, `PHONE_AMOUNT_CHARS`        | 112, 172 px, 13 characters  | **PANE-1**, **PANE-6** |
| `CONTENT_RISE`                                                 | 8 px                        | **CARD-5**             |
| `CROP_PADDING`                                                 | 16 scene px                 | **RSP-5**              |
| `CHIP_SPACE`                                                   | 24 scene px                 | **CAM-12**             |
| `COMPARE_WAIT`                                                 | 51 ms                       | **CAM-12**             |
| `CAMERA_AUTO_LEVELS`                                           | 1.3, 1.15, 1                | **CAM-2**              |
| `CAMERA_MANUAL_LEVELS`                                         | 1, 1.25, 1.5                | **CAM-2**              |
| `CAMERA_LIT_PADDING`                                           | 56 px                       | **CAM-5**              |
| `DRAG_SLOP`                                                    | 5 px                        | **CAM-15**             |
| `HERO_SPACE`, `HERO_MARKER`, `HERO_BADGE`                      | 240, 21, 66 scene px        | **HOME-3**             |
| `REDUCED_STEP_HOLD_MIN`                                        | 2000 ms                     | **A11Y-6**             |
| `HERO_SCENE_WIDTH`, `HERO_SCENE_HEIGHT`                        | 1248, 504 scene px          | **HOME-3**             |
| `HERO_RATE`                                                    | 2 / 3                       | **HOME-4**             |
| `HERO_END_HOLD`                                                | 4 times `--ls-motion-scene` | **HOME-4**             |
| `PREVIEW_MOVES_MIN`, `PREVIEW_MOVES_MAX`                       | 1, 5                        | **HOME-9**             |
| `NARROW_STOPS_MAX`                                             | 3                           | **HOME-9**             |
| `PREVIEW_IN_VIEW`                                              | 0.2                         | **HOME-9**             |
| `REVEAL_RISE`                                                  | 16 px                       | **HOME-12**            |

## Live Rails values

Added by P1-150 on 2026-12-21. Source: the redesign specification of batch 14, rules LR-1, LR-2, LR-11, LR-20 and LR-21, as settled in the [design language](../design-language.md#amendments-of-2026-12-21-live-rails).

Every table above this heading is in force: the token tests compare those tables with the CSS (`packages/tokens/test/`, `packages/player/test/`), and they keep doing so. The table below has the values each build task must reach. A task moves its rows into the tables above in the same pull request that changes the code, so the documented value and the CSS never disagree on `main`. The first cell of each row below is a plain name on purpose: a row that began with a token in backticks would be read by those tests as a value in force.

### Live Rails constants

Named constants, as in [Player constants](#player-constants). A row with "was" changes a constant of that table; the others are new. `NODE_BUMP_SCALE` is not built and stays reserved (**MOT-19**).

| Name            | Value | Rule       | Moved up by |
| --------------- | ----- | ---------- | ----------- |
| NODE_BUMP_SCALE | 1.035 | **MOT-19** | P1-148      |
| HOPS_MAX        | 5     | **LSN-8**  | P1-153      |

The node and store sizes, the grid, the routing constants and every limit (`NODES_MAX`, `SVG_ELEMENTS_MAX`, `ANIMATING_MAX` and the rest) do not change, so no lesson's `[scene]` block changes.
