# Ledger Sheet reference figures

Owner: P0-05 (Motion and Visual Designer). Part of the [Ledger Sheet design language](../../design-language.md).

Each figure exists twice: `-sheet` for the light theme and `-vault` for the dark theme. The figures are drawn at scene scale 1 with the token values of [`tokens.md`](../tokens.md). Where a figure and the specification disagree, the specification wins and the figure is a defect.

| Figure                | Shows                                                                                                  | Rules                             |
| --------------------- | ------------------------------------------------------------------------------------------------------ | --------------------------------- |
| `node-*.svg`          | The node in every state, dimmed, without a chip and focused. The store node as a table and a T-account | NEP-1 to NEP-15, PAL-15           |
| `chip-*.svg`          | The state chip for each role, lit and dimmed                                                           | NEP-7 to NEP-9                    |
| `edge-*.svg`          | The three line styles, the state badges, the routing rule and a parallel pair                          | NEP-16 to NEP-22, PAL-16          |
| `packet-*.svg`        | The three shapes, the three widths, the five states and the two tag arrangements                       | NEP-23 to NEP-28, MON-2           |
| `money-glyphs-*.svg`  | The eight money glyphs and the amount formats                                                          | MON-1 to MON-14, TYP-10 to TYP-14 |
| `invariant-bar-*.svg` | The four states of an invariant cell                                                                   | INV-3 to INV-6                    |
| `scene-*.svg`         | A whole scene: zones, a focal motion, lit and dimmed elements, a regulated-scope region                | ID-9 to ID-16, PAL-11             |
| `compare-1200-*.svg`  | Compare mode in two columns                                                                            | CMP-2                             |
| `compare-900-*.svg`   | Compare mode stacked                                                                                   | CMP-2                             |
| `compare-375-*.svg`   | Compare mode as tabs under a summary                                                                   | CMP-2                             |

Notes:

- The actor icons in the figures are placeholders. P0-07 draws the real set.
- The figures name the fonts of the specification and fall back to system fonts, because the font files arrive with P0-09. Text widths can differ slightly from the final rendering.
- No figure has a `style` attribute, a script, an external reference or raster data.
