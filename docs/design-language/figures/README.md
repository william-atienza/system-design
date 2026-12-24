# Live Rails reference figures

Owner: P0-05 (Motion and Visual Designer). Part of the [Ledger Sheet design language](../../design-language.md).

Each figure exists twice: `-sheet` for the light theme and `-vault` for the dark theme. They show the rail bed, the plate, the slip and the zone band. They are drawn at scene scale 1 with the token values of [`tokens.md`](../tokens.md). Where a figure and the specification disagree, the specification wins and the figure is a defect.

| Figure                | Shows                                                                                                                            | Rules                                   |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `node-*.svg`          | The node in each state, at rest, dimmed, focused and without a chip. The store node as a table and as a T-account                | NEP-1 to NEP-15a, ID-24, PAL-12, PAL-15 |
| `chip-*.svg`          | The state chip for each role, lit and dimmed, and its position on a node                                                         | NEP-7 to NEP-9                          |
| `edge-*.svg`          | The rail: the three line styles, the lit rail with its badges, the routing rule and a parallel pair                              | NEP-16 to NEP-22, NEP-34, PAL-16        |
| `packet-*.svg`        | The slip: the three shapes, the three widths, the six states, the direction and the two tag arrangements                         | NEP-23 to NEP-28, MON-2                 |
| `money-glyphs-*.svg`  | The eight money glyphs and the amount formats                                                                                    | MON-1 to MON-16, TYP-10 to TYP-14       |
| `invariant-bar-*.svg` | The invariant strip: the three states of a row, each with its value line and its gauge                                           | INV-2 to INV-5, INV-11, INV-12          |
| `scene-*.svg`         | A whole scene: zone bands, a lit rail with a slip at rest, lit and dimmed elements, a regulated-scope region                     | ID-9 to ID-16, ID-24, PAL-11, PAL-12    |
| `compare-1200-*.svg`  | Compare mode in two columns, with the strip above the deck: the order before P1-257. The deck now comes before the strip (CMP-2) | CMP-2, LSN-2, LSN-3                     |
| `compare-900-*.svg`   | Compare mode stacked: the layout before P1-257. From 768 px the two designs are side by side (CMP-2)                             | CMP-2, LSN-2, LSN-3                     |
| `compare-375-*.svg`   | Compare mode as tabs under a summary: the order before P1-257. The deck and then the summary now come after the scene (CMP-2)    | CMP-2, RSP-9                            |

Notes:

- The actor icons and the state glyphs are the paths of `packages/tokens/icons/src/`.
- The figures name the fonts of the specification and fall back to system fonts. Text widths can be different on a computer that does not have the fonts.
- The latency badge and the "lost" badge of the rail figure show **NEP-34**. They have the sizes that the player draws.
- The figures are still frames, so a lit rail has its static chevrons. In full motion a lit rail has no chevrons (**NEP-22a**).
- The note of **INV-6** ("Violated earlier, at step n") is not drawn, because it is not built.
- The compare figures are layout diagrams. They show the order of the parts, not their contents.
- No figure has a `style` attribute, a script, an external reference or raster data.
