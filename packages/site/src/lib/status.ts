// Content-status badges (plan, "Content status"). Review state is separate from task status.
import type { StringKey } from '../i18n/index.ts';
import type { ReviewState } from './lessons.ts';

/** The string-table key of each review state's badge text. */
export const STATUS_KEYS: Readonly<Record<ReviewState, StringKey>> = {
  draft: 'status.draft',
  unreviewed: 'status.unreviewed',
  'sme-reviewed': 'status.sme-reviewed',
  verified: 'status.verified',
};
