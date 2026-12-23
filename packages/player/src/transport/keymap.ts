// The key map (design language, "Key map", A11Y-20 to A11Y-23). Pure functions: no DOM calls
// beyond reading the event target, so the whole map is unit-testable.

export type KeyAction =
  | { readonly type: 'next' }
  | { readonly type: 'previous' }
  | { readonly type: 'toggle' }
  | { readonly type: 'restart' }
  | { readonly type: 'replay' }
  | { readonly type: 'last' }
  | { readonly type: 'jump'; readonly step: number }
  | { readonly type: 'transcript' }
  | { readonly type: 'keys' }
  /**
   * Handled by the page, not the player: the fault deck (`onFaults`, P1-23), compare mode
   * (`onCompare`, P1-24) and the scene camera (`onCamera`, P1-147); search belongs to the shell and
   * has no handler.
   */
  | { readonly type: 'reserved'; readonly name: 'faults' | 'compare' | 'search' | CameraKey };

/** What a camera key asks for (CAM-8). */
export type CameraKey = 'fit' | 'in' | 'out';

export interface KeyRow {
  readonly key: string;
  readonly action: string;
  readonly scope: string;
}

/** The key list, row for row as in docs/design-language.md and docs/player-architecture.md. */
export const KEY_LIST: readonly KeyRow[] = [
  { key: 'Right arrow', action: 'Next step', scope: 'Player focused' },
  { key: 'Left arrow', action: 'Previous step', scope: 'Player focused' },
  { key: 'Space', action: 'Play or pause', scope: 'Player focused' },
  { key: 'Home', action: 'Restart: first step, paused', scope: 'Player focused' },
  { key: 'End', action: 'Last step, paused', scope: 'Player focused' },
  { key: '1 to 9', action: 'Jump to that step', scope: 'Player focused' },
  { key: 'R', action: 'Replay the current step from its start', scope: 'Player focused' },
  { key: 'P', action: 'Play or pause, as Space does', scope: 'Player focused' },
  { key: 'F', action: 'Open or close the fault deck', scope: 'Player focused' },
  { key: 'C', action: 'Turn compare mode on or off', scope: 'Player focused' },
  { key: 'T', action: 'Open or close the transcript', scope: 'Player focused' },
  { key: '0', action: 'Fit view', scope: 'Player focused' },
  { key: '+ or =', action: 'Zoom in one level', scope: 'Player focused' },
  { key: '-', action: 'Zoom out one level', scope: 'Player focused' },
  { key: '/', action: 'Open search', scope: 'Player focused' },
  { key: '?', action: 'List the keys', scope: 'Player focused' },
  {
    key: 'Escape',
    action: 'Close the open panel, sheet, dialog or tooltip; leave fullscreen',
    scope: 'Anywhere in the player',
  },
  { key: 'Tab, Shift+Tab', action: 'Next or previous control or node', scope: 'Anywhere' },
  { key: 'Enter', action: 'Activate the focused control', scope: 'A control' },
  { key: 'Left, Right arrow', action: 'Move the playhead by one step', scope: 'Scrubber focused' },
  { key: 'Page Up, Page Down', action: 'Move the playhead by one step', scope: 'Scrubber focused' },
  {
    key: 'Up, Down arrow',
    action: 'Move between options',
    scope: 'A selector, tabs or a group',
  },
];

export interface KeyLike {
  readonly key: string;
  readonly ctrlKey?: boolean;
  readonly altKey?: boolean;
  readonly metaKey?: boolean;
  readonly shiftKey?: boolean;
}

/** The action a key stands for, or null. A browser or screen-reader chord is never ours. */
export function actionForKey(event: KeyLike): KeyAction | null {
  if (event.ctrlKey === true || event.altKey === true || event.metaKey === true) return null;
  const shift = event.shiftKey === true;
  switch (event.key) {
    case 'ArrowRight':
      return shift ? null : { type: 'next' };
    case 'ArrowLeft':
      return shift ? null : { type: 'previous' };
    case 'p':
    case 'P':
      return { type: 'toggle' };
    case 'r':
    case 'R':
      return { type: 'replay' };
    case ' ':
      return shift ? null : { type: 'toggle' };
    case 'Home':
      return shift ? null : { type: 'restart' };
    case 'End':
      return shift ? null : { type: 'last' };
    case 't':
    case 'T':
      return { type: 'transcript' };
    case '?':
      return { type: 'keys' };
    case 'f':
    case 'F':
      return { type: 'reserved', name: 'faults' };
    case 'c':
    case 'C':
      return { type: 'reserved', name: 'compare' };
    case '/':
      return { type: 'reserved', name: 'search' };
    case '0':
      return { type: 'reserved', name: 'fit' };
    case '+':
    case '=':
      return { type: 'reserved', name: 'in' };
    case '-':
      return { type: 'reserved', name: 'out' };
    default:
      if (!shift && /^[1-9]$/.test(event.key)) return { type: 'jump', step: Number(event.key) };
      return null;
  }
}

/** The elements of an event target that matter to the map. */
export interface TargetLike {
  readonly tagName?: string;
  getAttribute?(name: string): string | null;
  readonly isContentEditable?: boolean;
}

const TEXT_INPUT_TYPES = new Set([
  '',
  'text',
  'search',
  'url',
  'tel',
  'email',
  'password',
  'number',
  'date',
  'datetime-local',
  'month',
  'time',
  'week',
]);

/** A field that takes typed text: single-key shortcuts never act there (A11Y-21). */
export function isTextTarget(target: TargetLike | null): boolean {
  if (target === null) return false;
  const tag = (target.tagName ?? '').toLowerCase();
  if (tag === 'textarea' || tag === 'select') return true;
  if (target.isContentEditable === true) return true;
  const editable = target.getAttribute?.('contenteditable') ?? null;
  if (editable !== null && editable !== 'false') return true;
  if (tag === 'input') {
    const type = (target.getAttribute?.('type') ?? '').toLowerCase();
    return TEXT_INPUT_TYPES.has(type);
  }
  return false;
}

/**
 * A11Y-23: a control with its own use for a key wins while it has focus. A button keeps Space
 * and Enter (the click does the work); the scrubber keeps the arrows, Home and End.
 */
export function controlOwnsKey(target: TargetLike | null, key: string): boolean {
  if (target === null) return false;
  const tag = (target.tagName ?? '').toLowerCase();
  if (tag === 'button' || tag === 'a' || tag === 'summary') return key === ' ' || key === 'Enter';
  if (tag === 'input') {
    const type = (target.getAttribute?.('type') ?? '').toLowerCase();
    if (type === 'range') {
      return [
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        'ArrowDown',
        'Home',
        'End',
        'PageUp',
        'PageDown',
      ].includes(key);
    }
    if (type === 'checkbox' || type === 'radio') return key === ' ';
  }
  const role = target.getAttribute?.('role') ?? null;
  return role === 'button' ? key === ' ' || key === 'Enter' : false;
}
