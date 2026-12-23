// Word lists that select a palette role, and the packet label rule. Source:
// docs/design-language/kind-to-visual.md ("State vocabulary", K-10 to K-13) and NEP-24.

/**
 * The state roles: the five state colours, and Unknown, which takes `--ls-color-muted` and so
 * is not a sixth state colour (K-13, PAL-8).
 */
export type Role = 'in-flight' | 'committed' | 'failed' | 'compensating' | 'waiting' | 'unknown';

const ROLE_WORDS: Readonly<Record<Role, readonly string[]>> = {
  'in-flight': [
    'sending',
    'sent',
    'processing',
    'in-progress',
    'working',
    'authorising',
    'authorizing',
    'submitting',
    'half-open',
    'debiting',
    'crediting',
  ],
  committed: [
    'committed',
    'done',
    'completed',
    'settled',
    'posted',
    'captured',
    'acked',
    'delivered',
    'applied',
    'succeeded',
  ],
  failed: ['failed', 'crashed', 'rejected', 'declined', 'down', 'aborted', 'lost', 'violated'],
  compensating: [
    'compensating',
    'compensated',
    'reversing',
    'reversed',
    'refunding',
    'refunded',
    'rolling-back',
    'rolled-back',
    'released',
    'cancelling',
  ],
  waiting: [
    'waiting',
    'queued',
    'retrying',
    'backing-off',
    'timed-out',
    'held',
    'pending',
    'blocked',
    'lagging',
    'authorised',
    'authorized',
    'open',
    'slow',
    'requested',
    'stuck',
    'needs-repair',
  ],
  unknown: ['unknown'],
};

const WORD_ROLE: ReadonlyMap<string, Role> = new Map(
  (Object.keys(ROLE_WORDS) as Role[]).flatMap((role) =>
    ROLE_WORDS[role].map((word) => [word, role] as const),
  ),
);

/** K-10: the role of a state word by exact match, or null (ink chip, muted spine, no glyph). */
export function roleOfWord(word: string): Role | null {
  return WORD_ROLE.get(word) ?? null;
}

const COMPENSATING_OPS: ReadonlySet<string> = new Set([
  'reverse',
  'refund',
  'rollback',
  'compensate',
  'void',
  'release',
  'cancel',
  'chargeback',
  'return',
]);

/** K-11: a message is compensating when the first hyphen-separated part of its op is listed. */
export function isCompensatingOp(op: string): boolean {
  return COMPENSATING_OPS.has(op.split('-')[0] ?? '');
}

/** K-8: a row-update to one of these words strikes the store row through. */
const VOID_WORDS: ReadonlySet<string> = new Set(['voided', 'deleted', 'expired', 'cancelled']);

export function isVoidWord(word: string): boolean {
  return VOID_WORDS.has(word);
}

/**
 * NEP-24: the packet label from the message's op. An op of four characters or fewer without a
 * hyphen is shown in upper case; any other op gives the first letter of each hyphen-separated
 * part, at most four; if that is one letter, the label is the first three letters of the op.
 */
export function packetLabel(op: string): string {
  if (op.length <= 4 && !op.includes('-')) return op.toUpperCase();
  const initials = op
    .split('-')
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0))
    .slice(0, 4)
    .join('');
  if (initials.length > 1) return initials.toUpperCase();
  return op.replace(/-/g, '').slice(0, 3).toUpperCase();
}

/** NEP-8: a chip word is the slug in upper case with hyphens shown as spaces. */
export function chipWord(slug: string): string {
  return slug.replace(/-/g, ' ').toUpperCase();
}
