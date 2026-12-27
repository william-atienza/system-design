// Word lists that select a palette role, and the packet label rule. Source:
// docs/design-language/kind-to-visual.md ("State vocabulary", K-10 to K-13) and NEP-24.

/**
 * The state roles: the five state colours, and Unknown, which takes `--ls-color-muted` and so
 * is not a sixth state colour (K-13, PAL-8).
 */
export type Role = 'in-flight' | 'committed' | 'failed' | 'compensating' | 'waiting' | 'unknown';

/** The words of each role, with a space between: no word holds one. */
const ROLE_WORDS: Readonly<Record<Role, string>> = {
  'in-flight':
    'sending sent processing in-progress working authorising authorizing submitting half-open debiting crediting',
  committed: 'committed done completed settled posted captured acked delivered applied succeeded',
  failed: 'failed crashed rejected declined down aborted lost violated break wrong',
  compensating:
    'compensating compensated reversing reversed refunding refunded rolling-back rolled-back released cancelling',
  waiting:
    'waiting queued retrying backing-off timed-out held pending blocked lagging authorised authorized open slow requested stuck needs-repair',
  unknown: 'unknown',
};

const WORD_ROLE: ReadonlyMap<string, Role> = new Map(
  (Object.keys(ROLE_WORDS) as Role[]).flatMap((role) =>
    ROLE_WORDS[role].split(' ').map((word) => [word, role] as const),
  ),
);

/** K-10: the role of a state word by exact match, or null (ink chip, muted spine, no glyph). */
export function roleOfWord(word: string): Role | null {
  return WORD_ROLE.get(word) ?? null;
}

const COMPENSATING_OPS: ReadonlySet<string> = new Set(
  'reverse refund rollback compensate void release cancel chargeback return'.split(' '),
);

/** K-11: a message is compensating when the first hyphen-separated part of its op is listed. */
export function isCompensatingOp(op: string): boolean {
  return COMPENSATING_OPS.has(op.split('-')[0] ?? '');
}

/** K-31: a value that says that a row is a failure, by exact match. */
export const isFailedValue = (value: unknown): boolean => value === 'failed' || value === 'wrong';

/** K-8: a row-update to one of these words strikes the store row through. */
const VOID_WORDS: ReadonlySet<string> = new Set(['voided', 'deleted', 'expired', 'cancelled']);

export function isVoidWord(word: string): boolean {
  return VOID_WORDS.has(word);
}

/** K-23: a slug is shown with its hyphens as spaces. */
export const words = (slug: string): string => slug.replaceAll('-', ' ');

/**
 * NEP-24: the full word of each `op` that is itself a short form. crates/sdc has the same list, and
 * crates/sdc/tests/packet-words.json holds the two together.
 */
export const OP_WORDS: Readonly<Record<string, string>> = {
  ack: 'confirm',
  acked: 'confirm',
  bal: 'balance',
  def: 'schema',
  del: 'delete',
  evt: 'event',
  msg: 'message',
  pend: 'pending',
  reg: 'register',
};

/** NEP-24: what a message is called in a sentence: its op in full, with hyphens as spaces. */
export const opWord = (op: string): string => words(OP_WORDS[op] ?? op);

/** NEP-24: the packet label is the full word of the message's op in upper case. */
export const packetLabel = (op: string): string => opWord(op).toUpperCase();

/** NEP-8: a chip word is the slug in upper case with hyphens shown as spaces. */
export function chipWord(slug: string): string {
  return words(slug).toUpperCase();
}
