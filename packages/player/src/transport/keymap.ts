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
  | { readonly type: 'full' }
  /**
   * Handled by the page, not the player: the fault deck (`onFaults`, P1-23), compare mode
   * (`onCompare`, P1-24), the payload inspector (`onInspect`, P1-280) and the scene camera
   * (`onCamera`, P1-147); search belongs to the shell and has no handler.
   */
  | {
      readonly type: 'reserved';
      readonly name: 'faults' | 'compare' | 'inspect' | 'search' | CameraKey;
    };

/** Shift and an arrow key pan the camera: the key itself is the name (CAM-15). */
export type PanKey = 'ArrowLeft' | 'ArrowUp' | 'ArrowRight' | 'ArrowDown';

/** What a camera key asks for (CAM-8). */
export type CameraKey = 'fit' | 'in' | 'out' | PanKey;

export interface KeyRow {
  readonly key: string;
  readonly action: string;
  readonly scope: string;
}

/** The key list, row for row as in docs/design-language.md and docs/player-architecture.md. */
export const KEY_LIST: readonly KeyRow[] = (
  [
    ['Right arrow', 'Next step'],
    ['Left arrow', 'Previous step'],
    ['Space', 'Play or pause'],
    ['Home', 'Go to the first step and pause'],
    ['End', 'Go to the last step and pause'],
    ['1 to 9', 'Go to that step'],
    ['R', 'Replay the current step'],
    ['P', 'Play or pause'],
    ['F', 'Open or close the fault deck'],
    ['C', 'Turn compare mode on or off'],
    ['T', 'Open or close the transcript'],
    ['I', 'Open or close the message inspector'],
    ['W', 'Open or leave full screen'],
    ['0', 'Fit view'],
    ['+ or =', 'Zoom in one level'],
    ['-', 'Zoom out one level'],
    ['Shift + arrow keys', 'Move the view'],
    ['/', 'Open search'],
    ['?', 'Show the keyboard shortcuts'],
    ['Escape', 'Close the open panel or dialog, or leave full screen', 'Anywhere in the player'],
    ['Tab, Shift+Tab', 'Next or previous control or node', 'Anywhere'],
    ['Enter', 'Use the focused control', 'A control'],
    ['Left, Right arrow', 'Move by one step', 'Position slider focused'],
    ['Page Up, Page Down', 'Move by one step', 'Position slider focused'],
    ['Up, Down arrow', 'Move between options', 'A selector, tabs or a group'],
  ] as const satisfies readonly (readonly [key: string, action: string, scope?: string])[]
).map(([key, action, scope = 'Player focused']) => ({ key, action, scope }));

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
  if (shift && /^Arrow/.test(event.key)) return { type: 'reserved', name: event.key as PanKey };
  switch (event.key) {
    case 'ArrowRight':
      return { type: 'next' };
    case 'ArrowLeft':
      return { type: 'previous' };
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
    case 'w':
    case 'W':
      return { type: 'full' };
    case 'f':
    case 'F':
      return { type: 'reserved', name: 'faults' };
    case 'c':
    case 'C':
      return { type: 'reserved', name: 'compare' };
    case 'i':
    case 'I':
      return { type: 'reserved', name: 'inspect' };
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
