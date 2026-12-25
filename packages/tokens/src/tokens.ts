/**
 * Typed names of the Ledger Sheet tokens (P0-06). Types only: this module has no runtime value,
 * so importing it costs no JavaScript. The values live in `tokens.css` and `motion.css`.
 * `test/tokens.test.ts` checks that every name here is defined in the CSS and listed in
 * `docs/design-language/tokens.md`, and the other way round.
 */

/** Colour tokens. Each has a Sheet and a Vault value. */
export type ColorToken =
  | '--ls-color-paper'
  | '--ls-color-canvas'
  | '--ls-color-card'
  | '--ls-color-band'
  | '--ls-color-ink'
  | '--ls-color-muted'
  | '--ls-color-in-flight'
  | '--ls-color-committed'
  | '--ls-color-failed'
  | '--ls-color-compensating'
  | '--ls-color-waiting'
  | '--ls-color-ghost'
  | '--ls-color-dim'
  | '--ls-color-on-state'
  | '--ls-color-logo-tile'
  | '--ls-color-zone-rule'
  | '--ls-color-focus-ring'
  | '--ls-color-rule'
  | '--ls-color-hatch'
  | '--ls-color-accent'
  | '--ls-color-accent-ink'
  | '--ls-color-mark'
  | '--ls-color-plate'
  | '--ls-color-vault-band'
  | '--ls-color-scrim';

/** Type tokens: families, the nine sizes, line heights, weights, tracking and measure. */
export type TypeToken =
  | '--ls-font-sans'
  | '--ls-font-mono'
  | '--ls-text-12'
  | '--ls-text-14'
  | '--ls-text-16'
  | '--ls-text-20'
  | '--ls-text-24'
  | '--ls-text-32'
  | '--ls-text-36'
  | '--ls-text-44'
  | '--ls-text-60'
  | '--ls-leading-12'
  | '--ls-leading-14'
  | '--ls-leading-16'
  | '--ls-leading-20'
  | '--ls-leading-24'
  | '--ls-leading-32'
  | '--ls-leading-36'
  | '--ls-leading-44'
  | '--ls-leading-60'
  | '--ls-weight-regular'
  | '--ls-weight-strong'
  | '--ls-tracking-caps'
  | '--ls-tracking-wide'
  | '--ls-tracking-display'
  | '--ls-measure-prose';

/** Space and size tokens. */
export type SpaceToken =
  | '--ls-grid'
  | '--ls-space-4'
  | '--ls-space-8'
  | '--ls-space-12'
  | '--ls-space-16'
  | '--ls-space-24'
  | '--ls-space-32'
  | '--ls-space-48'
  | '--ls-space-64'
  | '--ls-size-target'
  | '--ls-size-icon'
  | '--ls-size-tile'
  | '--ls-size-icon-small'
  | '--ls-size-glyph'
  | '--ls-size-packet'
  | '--ls-size-stamp'
  | '--ls-size-chip'
  | '--ls-focus-offset';

/** Radius, stroke, dash and plate tokens. Dash values are `stroke-dasharray` lengths in px. */
export type ShapeToken =
  | '--ls-radius-node'
  | '--ls-radius-card'
  | '--ls-radius-control'
  | '--ls-radius-edge'
  | '--ls-radius-pill'
  | '--ls-radius-chip'
  | '--ls-radius-tile'
  | '--ls-radius-bar'
  | '--ls-stroke-hair'
  | '--ls-stroke-line'
  | '--ls-stroke-ring'
  | '--ls-stroke-lit'
  | '--ls-stroke-spine'
  | '--ls-stroke-bed'
  | '--ls-dash-async'
  | '--ls-dash-broken'
  | '--ls-dash-ghost'
  | '--ls-dash-dotted'
  | '--ls-dash-unknown'
  | '--ls-dash-zone'
  | '--ls-gap-double'
  | '--ls-hatch-pitch'
  | '--ls-plate-card'
  | '--ls-plate-control'
  | '--ls-plate-node';

/** Motion tokens: durations and easings. Reduced-motion values are in `motion.css`. */
export type MotionToken =
  | '--ls-motion-instant'
  | '--ls-motion-quick'
  | '--ls-motion-travel-min'
  | '--ls-motion-travel-max'
  | '--ls-motion-settle'
  | '--ls-motion-scene'
  | '--ls-motion-gap'
  | '--ls-motion-loop'
  | '--ls-ease-travel'
  | '--ls-ease-arrive'
  | '--ls-ease-stop'
  | '--ls-ease-fade';

/** Every Ledger Sheet token name. */
export type TokenName = ColorToken | TypeToken | SpaceToken | ShapeToken | MotionToken;

/** A `var()` reference to a token, for typed class and attribute builders. */
export type TokenVar = `var(${TokenName})`;

/** The values of the root `data-theme` override (ID-19). Absent means "follow the system". */
export type ThemeName = 'sheet' | 'vault';

/** The value of the `data-motion` attribute that selects the reduced-motion tokens. */
export type MotionSetting = 'reduce';
