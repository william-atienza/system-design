// The E2 Rate limiting page in real Chromium (P1-18.E2). support/lesson-page.ts says what it checks.
import { lessonPageTests } from '../support/lesson-page.ts';

const GOOD = 'shared-limit-quiet';
const BREAK = 'shared-limit-burst';
const FIX = 'token-bucket-burst';
const APP = 'token-bucket-app-burst';

lessonPageTests({
  page: '/en/lessons/e2-rate-limiting-open-banking/',
  title: 'Rate limiting for open banking APIs',
  steps: [
    ['stakes', GOOD, 'Request'],
    ['good-day', GOOD, 'Request'],
    ['burst', BREAK, 'Request'],
    ['app-rejected', BREAK, 'Reply'],
    ['payments-stopped', BREAK, 'Reply'],
    ['own-bucket', FIX, 'Request'],
    ['four-values', FIX, null],
    ['app-allowed', FIX, 'Request'],
    ['refill', FIX, 'Reply'],
    ['alt-sliding-window', FIX, null],
    ['alt-fixed-quota', FIX, null],
    ['costs', FIX, null],
    ['when-not', FIX, null],
    ['same-rule', APP, 'Request'],
    ['audit', APP, 'Request'],
    ['decide-third-party-limit', FIX, null],
    ['decide-daily-limit', FIX, null],
    ['decide-reply-values', FIX, null],
    ['decide-strict-cap', FIX, null],
  ],
  runs: [
    ['burst', 'the naive design'],
    ['own-bucket', 'the fixed design'],
    ['same-rule', 'the fixed design'],
    ['decide-third-party-limit', 'the fixed design'],
  ],
  violated: { burst: 'vh', 'app-rejected': 'vv', 'payments-stopped': 'vv' },
  discrepancy: ['burst', 0, 'Violated · 2 requests, expected 0 requests (+2 requests)'],
  compare: {
    naive: [
      ['stakes', 'vh'],
      ['good-day', 'vv'],
    ],
    alternatives: {
      'alt-sliding-window': ['Sliding window design', 'hh'],
      'alt-fixed-quota': ['Fixed quota design', 'hh'],
    },
    missing: [],
  },
  scene: [
    // A limiter keeps a limit and what remains, and no status. A shared limit is one row.
    {
      step: 'good-day',
      node: 'limits',
      shows: ['KEYLIMITREMAINING', 'all-clients40'],
      not: ['STATUS', 'allowed'],
    },
    { step: 'app-rejected', node: 'bank-app', shows: ['REJECTED'] },
    { step: 'app-rejected', node: 'limits', shows: ['all-clients40'], not: ['rejected'] },
    { step: 'own-bucket', node: 'limits', shows: ['third-party20', 'bank-app22'] },
    { step: 'app-allowed', node: 'limits', shows: ['third-party20', 'bank-app20'] },
    { step: 'app-allowed', node: 'bank-app', shows: ['DONE'] },
    // The chip of a client is its last reply.
    { step: 'payments-stopped', node: 'third-party', shows: ['DONE'], not: ['REJECTED'] },
    { step: 'refill', node: 'third-party', shows: ['DONE'], not: ['REJECTED'] },
    { step: 'same-rule', node: 'bank-app', shows: ['REJECTED'] },
  ],
  hops: [
    {
      step: 'good-day',
      count: 8,
      newest: 'Open banking API → Mobile app OK 20 ms',
      meters: ['1 240 ms', '0'],
    },
    {
      step: 'refill',
      count: 16,
      newest: 'Open banking API → Third-party provider OK 20 ms',
      meters: ['1 940 ms', '0'],
    },
  ],
  axe: ['app-rejected', 'app-allowed', 'decide-strict-cap'],
  // The app of the bank sends nothing at the start, and the audit runs show another client.
  screens: [
    'idle',
    'done',
    'idle',
    'failed',
    'failed',
    'idle',
    'idle',
    ...Array<'done'>(6).fill('done'),
    'none',
    'none',
    ...Array<'done'>(4).fill('done'),
  ],
  questions: [
    {
      step: 2,
      reveal: 3,
      question: "The bank's app now sends its 2 requests. What does the API do?",
      answer: 'It rejects both: the shared limit is full.',
      other: 'It allows both: the app sent no burst.',
      reason: 'All clients share one limit, and the third party filled it.',
    },
    {
      step: 6,
      reveal: 7,
      question: "The bank's app now sends its 2 requests. What does the API do?",
      answer: 'It allows both: the app has its own bucket.',
      other: 'It holds both for 500 ms.',
      reason: 'Each client has its own bucket.',
    },
  ],
});
