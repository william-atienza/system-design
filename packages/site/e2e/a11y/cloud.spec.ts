// The cloud views in a real browser (ADR-017, P1-308; CLD-1 to CLD-24): the control on the home page
// and on a lesson page, the stored selection, the step that a link keeps, the service names in the
// boxes and in the table, the same page with no script, and the page on paper. The expected names and
// sentences are written by hand from the provider sources, so a change of lessons/clouds.toml fails here.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';

const A1 = '/en/lessons/a1-anatomy-of-a-payment-request/';
const A2 = '/en/lessons/a2-timeouts-retries-unknown-outcome/';
const B3 = '/en/lessons/b3-isolation-levels-and-balances/';
const B5 = '/en/lessons/b5-holds-and-available-balance/';
const C4 = '/en/lessons/c4-caching-what-must-never-be-cached/';
const E1 = '/en/lessons/e1-circuit-breaker-bulkhead/';
const E2 = '/en/lessons/e2-rate-limiting-open-banking/';
const E5 = '/en/lessons/e5-stand-in-processing/';
const CLOUDS = ['aws', 'azure', 'gcp'] as const;
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const GATEWAY = { aws: 'API Gateway', azure: 'API Management', gcp: 'Apigee' };
const LIMITS = { aws: 'Usage plans', azure: 'rate-limit-by-key', gcp: 'SpikeArrest, Quota' };
const DATABASE = { aws: 'Aurora PostgreSQL', azure: 'Azure SQL Database', gcp: 'Cloud SQL' };
const REPLICA = { ...DATABASE, aws: 'Aurora Replica' };
const QUEUE = { aws: 'Amazon SQS', azure: 'Service Bus', gcp: 'Pub/Sub' };
const LOG = { aws: 'Kinesis Data Streams', azure: 'Event Hubs', gcp: 'Pub/Sub' };
const REGISTRY = {
  aws: 'Glue Schema Registry',
  azure: 'Schema Registry',
  gcp: 'Pub/Sub schema',
};
const WORKFLOW = { aws: 'Step Functions', azure: 'Durable Functions', gcp: 'Workflows' };
const SCHEDULER = { aws: 'EventBridge', azure: 'Azure Functions', gcp: 'Cloud Scheduler' };
const CACHE = { aws: 'ElastiCache', azure: 'Azure Managed Redis', gcp: 'Memorystore' };
const LEASE = { aws: 'DynamoDB', azure: 'Blob Storage', gcp: 'Cloud Storage' };
const COPY = { ...DATABASE, aws: 'Aurora Global DB' };
const PARTITIONED = { aws: 'DynamoDB', azure: 'Azure Cosmos DB', gcp: 'Spanner' };
const WRITE = { aws: 'Aurora DSQL', azure: 'Azure Cosmos DB', gcp: 'Spanner' };
/** The provider icon of each service (ADR-018), written by hand. Google Cloud has none for now. */
const ICONS: Readonly<Record<string, string>> = {
  'API Gateway': 'aws-api-gateway',
  'Aurora PostgreSQL': 'aws-aurora',
  'Aurora Replica': 'aws-aurora',
  'Aurora Global DB': 'aws-aurora',
  'Aurora DSQL': 'aws-aurora',
  'Amazon SQS': 'aws-simple-queue-service',
  'Kinesis Data Streams': 'aws-kinesis-data-streams',
  'Glue Schema Registry': 'aws-glue',
  'Step Functions': 'aws-step-functions',
  EventBridge: 'aws-eventbridge',
  DynamoDB: 'aws-dynamodb',
  ElastiCache: 'aws-elasticache',
  'Usage plans': 'aws-api-gateway',
  'API Management': 'azure-api-management',
  'rate-limit-by-key': 'azure-api-management',
  'Azure SQL Database': 'azure-sql-database',
  'Service Bus': 'azure-service-bus',
  'Event Hubs': 'azure-event-hubs',
  'Schema Registry': 'azure-event-hubs',
  'Azure Functions': 'azure-functions',
  'Durable Functions': 'azure-functions',
  'Blob Storage': 'azure-blob-storage',
  'Azure Cosmos DB': 'azure-cosmos-db',
  'Azure Managed Redis': 'azure-managed-redis',
};
/** The groups of options of six lessons, by hand: the General names and the services, the one on the box first. */
const OPTIONS: readonly (readonly [string, Readonly<Record<string, readonly string[]>>])[] = [
  [
    `${E2}aws/`,
    {
      'Open banking API': ['Amazon API Gateway, REST API', 'Amazon API Gateway, HTTP API'],
      'Client limits': ['Amazon API Gateway, usage plans', 'Amazon ElastiCache'],
    },
  ],
  [
    `${E2}azure/`,
    {
      'Open banking API': [
        'Azure API Management, managed gateway',
        'Azure API Management, self-hosted gateway',
      ],
      'Client limits': ['Azure API Management, rate-limit-by-key', 'Azure Managed Redis'],
    },
  ],
  [
    '/en/lessons/d1-dual-writes-outbox-cdc/gcp/',
    {
      'Wallet ledger, Outbox': ['Cloud SQL for PostgreSQL', 'Spanner'],
      'Message broker': ['Pub/Sub', 'Cloud Tasks'],
    },
  ],
  [
    `${B5}azure/`,
    {
      'Account ledger, Holds and balances': ['Azure SQL Database', 'Azure Database for PostgreSQL'],
      'Hold sweeper': ['Azure Functions, timer trigger', 'Azure SQL Database, elastic jobs'],
    },
  ],
  [
    `${C4}gcp/`,
    {
      'Balance cache, Key cache': ['Memorystore for Valkey', 'Memorystore for Redis Cluster'],
      'Wallet ledger': ['Cloud SQL for PostgreSQL', 'Spanner'],
      'Standing orders': ['Cloud Scheduler', 'Cloud SQL for PostgreSQL, pg_cron extension'],
    },
  ],
  [`${E5}gcp/`, { 'Stand-in limits, Stand-in log': ['Cloud SQL for PostgreSQL', 'Firestore'] }],
];
/** No service does the full job: the box keeps its General name, and line 2 says so. */
const OWN = undefined;
/** The nearest service on line 2 of such a box, by its General name (CLD-29). */
const NEAREST: Readonly<Record<string, Partial<Record<string, readonly [string, string?]>>>> = {
  Forwarder: {
    aws: ['Route 53', 'aws-route-53'],
    azure: ['Traffic Manager', 'azure-traffic-manager'],
    gcp: ['Load Balancing'],
  },
  'API gateway': {
    aws: ['API Gateway', 'aws-api-gateway'],
    azure: ['API Management', 'azure-api-management'],
    gcp: ['Apigee'],
  },
  'Failover controller': { aws: ['ARC', 'aws-application-recovery-controller'] },
};

/** Each lesson with cloud rows: its boxes with a service, by the General name, and a step with a sentence. */
const LESSONS = [
  {
    url: A1,
    boxes: { 'API gateway': GATEWAY, 'Payment records': DATABASE },
    sentence: undefined,
  },
  {
    url: B3,
    boxes: { 'Wallet database': DATABASE, 'Wallet ledger': DATABASE },
    sentence: {
      step: 'alt-serializable',
      azure:
        'Azure SQL Database: SERIALIZABLE uses key-range locks, so one transaction gets a deadlock error, not a serialization failure.',
    },
  },
  {
    url: E2,
    boxes: { 'Open banking API': GATEWAY, 'Client limits': LIMITS },
    sentence: {
      step: 'alt-fixed-quota',
      aws: 'API Gateway: a quota counts for a day, a week or a month, and is not a hard limit.',
      azure:
        'API Management: a quota counts for 300 seconds or longer, and a rejection has status 403.',
      gcp: 'Apigee: a quota counts for 1 minute or longer, and an asynchronous count can allow too many requests.',
    },
  },
  {
    url: '/en/lessons/a2-timeouts-retries-unknown-outcome/',
    boxes: { 'API gateway': GATEWAY, 'Payment records': DATABASE },
    sentence: undefined,
  },
  {
    url: '/en/lessons/b1-idempotency-keys/',
    boxes: { 'API gateway': GATEWAY, 'Payment records': DATABASE, 'Idempotency keys': DATABASE },
    sentence: undefined,
  },
  {
    url: '/en/lessons/b2-money-types-double-entry-ledger/',
    boxes: { 'Wallet accounts': DATABASE },
    sentence: undefined,
  },
  {
    // The sweeper is not in the scene before the fix.
    url: B5,
    open: 'hold',
    boxes: {
      Authorisation: OWN,
      'Hold sweeper': SCHEDULER,
      'Account ledger': DATABASE,
      'Holds and balances': DATABASE,
    },
    sentence: undefined,
  },
  {
    url: '/en/lessons/b7-decimals-and-rounding-in-ledgers/',
    boxes: { 'Fee ledger': DATABASE },
    sentence: undefined,
  },
  {
    url: '/en/lessons/c1-replication-and-rpo/',
    boxes: { 'Primary, zone A': DATABASE, 'Replica, zone B': REPLICA },
    sentence: {
      step: 'alt-one-of-two',
      aws: 'Aurora PostgreSQL: a write does not wait for an Aurora Replica, so a replica that is down stops no write.',
      azure:
        'Azure SQL Database: a commit waits for a quorum of the replicas, not for each replica.',
      gcp: 'Cloud SQL: an HA instance cannot fail over while its standby does not respond.',
    },
  },
  {
    url: '/en/lessons/c2-consistency-for-balances/',
    boxes: { 'Primary, zone A': DATABASE, 'Replica, zone B': REPLICA },
    sentence: {
      step: 'own-write',
      aws: 'Aurora Replica: with local write forwarding, a session on the replica waits for its own writes and sends no LATE.',
      azure:
        'Azure SQL Database: no setting makes a replica reply LATE, so the service must compare the version of the row.',
      gcp: 'Cloud SQL: no setting makes a replica reply LATE, so the service must compare the version of the row.',
    },
  },
  {
    url: '/en/lessons/c3-partitioning-accounts-and-hot-keys/',
    boxes: { 'Partition 1': PARTITIONED, 'Partition 2': PARTITIONED, 'Partition 3': PARTITIONED },
    // The run with 6 partitions has other boxes.
    later: {
      open: 'six-partitions',
      boxes: { 'Partitions 1 to 3': PARTITIONED, 'Partitions 4 to 6': PARTITIONED },
    },
    sentence: {
      step: 'one-row',
      aws: 'DynamoDB: transactions that write one row at one time are in conflict. DynamoDB cancels one, and your code retries it.',
      azure:
        'Azure Cosmos DB: the hot partition replies with status 429, also when the rate of the container is low.',
      gcp: 'Spanner: 2 writes of one row are in conflict. One waits, or Spanner aborts one and the client retries it.',
    },
  },
  {
    url: C4,
    boxes: { 'Balance cache': CACHE, 'Wallet ledger': DATABASE, 'Standing orders': SCHEDULER },
    // The run of the gateway has other boxes.
    later: {
      open: 'first-key',
      boxes: { 'API gateway': OWN, 'Key cache': CACHE, 'Wallet ledger': DATABASE },
    },
    sentence: undefined,
  },
  {
    url: '/en/lessons/d1-dual-writes-outbox-cdc/',
    boxes: { 'Wallet ledger': DATABASE, Outbox: DATABASE, Relay: OWN, 'Message broker': QUEUE },
    sentence: {
      step: 'one-transaction',
      azure:
        'Azure SQL Database: change data capture writes changes to tables each 20 seconds, and your relay reads those tables.',
    },
  },
  {
    url: '/en/lessons/d2-queues-and-logs/',
    // The dead-letter store comes into the scene with its run.
    open: 'dead-letter',
    boxes: { 'Message broker': QUEUE, 'Wallet ledger': DATABASE, 'Dead letters': QUEUE },
    sentence: {
      step: 'account-key',
      aws: 'Amazon SQS: a FIFO queue keeps this order for each message group. A message that fails stops only its group.',
      azure:
        'Service Bus: a session keeps this order for one session ID. After the delivery limit, the session continues.',
      gcp: 'Pub/Sub: an ordering key keeps this order for each key. A move to a dead-letter topic can break the order.',
    },
  },
  {
    url: '/en/lessons/d3-saga-for-transfers/',
    boxes: { 'Saga log': WORKFLOW, 'Wallet ledger': DATABASE },
    sentence: {
      step: 'saga-log',
      aws: 'Step Functions: a Standard workflow is the coordinator and the log. Each step runs one time unless you set Retry.',
      azure:
        'Durable Functions: the orchestration continues from its history. An activity can run again, so each step must be idempotent.',
      gcp: 'Workflows: an HTTP call runs at most one time by default. Add a retry policy, and make each step idempotent.',
    },
  },
  {
    url: '/en/lessons/d4-inbox-idempotent-consumer/',
    boxes: {
      'Message broker': QUEUE,
      'Wallet service': OWN,
      'Wallet ledger': DATABASE,
      Inbox: DATABASE,
    },
    sentence: {
      step: 'options',
      aws: 'Amazon SQS: a FIFO queue removes a repeated send in a 5-minute interval. After that, the inbox must reject it.',
      azure:
        'Service Bus: duplicate detection compares the message ID in a window of 7 days at most. Keep the inbox.',
      gcp: 'Pub/Sub: exactly-once delivery is for a pull subscription in one region. A second publish has a new message ID.',
    },
  },
  {
    url: '/en/lessons/d7-data-formats/',
    boxes: { 'Schema registry': REGISTRY, 'Message broker': LOG, 'Fee records': DATABASE },
    sentence: {
      step: 'check',
      aws: 'Glue Schema Registry: the check is the same, but the serializer adds the schema version ID in its own form.',
      azure:
        'Schema Registry: a schema group has one compatibility mode for its Avro schemas: backward, forward or none.',
      gcp: 'Pub/Sub schema: the topic also refuses each message that matches no permitted revision, and an attribute names the revision.',
    },
  },
  {
    url: E5,
    boxes: { 'Stand-in service': OWN, 'Stand-in limits': DATABASE, 'Stand-in log': DATABASE },
    sentence: undefined,
  },
  {
    url: '/en/lessons/g1-reconciliation/',
    boxes: { Ledger: DATABASE, Breaks: DATABASE },
    sentence: undefined,
  },
  {
    url: '/en/lessons/g3-active-passive-disaster-recovery/',
    boxes: {
      Forwarder: OWN,
      'Failover controller': OWN,
      'Lease store': LEASE,
      'Region A': COPY,
      'Region B': COPY,
    },
    sentence: {
      step: 'fence',
      aws: 'Aurora Global DB: a failover tries to stop writes in the old primary, but this fence is best effort.',
      azure:
        'Azure SQL Database: the documentation of a forced failover states no fence. Keep the epoch check in your code.',
      gcp: 'Cloud SQL: the documentation of a promotion states no fence. First, make the old primary inaccessible to clients.',
    },
  },
  {
    url: '/en/lessons/g4-active-active-regions/',
    boxes: { Forwarder: OWN, 'Region A': WRITE, 'Region B': WRITE },
    sentence: {
      step: 'first-debit',
      aws: 'Aurora DSQL: a commit is in the 2 regions at the same time, so region B refuses the second debit.',
      azure:
        'Azure Cosmos DB: 2 regions can also write one item. Then the last write wins, and one write is lost.',
      gcp: 'Spanner: a write needs a majority of the replicas, so region B sees the first debit and refuses the second.',
    },
  },
] as const;

const control = (page: Page) => page.getByRole('navigation', { name: 'Cloud', exact: true });
const ready = (page: Page) =>
  expect(page.locator('main [data-player-mount]').first()).toHaveAttribute('data-state', 'ready');
const position = (page: Page) =>
  page
    .locator('sd-player')
    .evaluate((el) => (el as unknown as { player: { position: number } }).player.position);

/** The page count of a PDF: its page objects, which Chromium does not compress. */
const sheets = (pdf: Buffer): number =>
  pdf.toString('latin1').match(/\/Type\s*\/Page(?![A-Za-z])/g)?.length ?? 0;

for (const url of ['/en/', A1])
  for (const width of [375, 768, 1280])
    test(`${url} at ${String(width)} px: four links, and the view of the page is current`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(url);
      await ready(page);
      const links = control(page).getByRole('link');
      await expect(links).toHaveText(['General', 'AWS', 'Azure', 'Google Cloud']);
      await expect(control(page).locator('[aria-current="page"]')).toHaveText('General');
      const places: number[] = [];
      for (const link of await links.all()) {
        const box = await link.boundingBox();
        if (!box) throw new Error('a link has no box');
        // A 44 px target (A11Y-27).
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
        places.push(box.x);
      }
      await links.nth(1).click();
      await expect(page).toHaveURL(/\/aws\/(#lessons)?$/);
      await expect(control(page).locator('[aria-current="page"]')).toHaveText('AWS');
      // CLD-2: each link has the same place in each view.
      for (const [i, link] of (await links.all()).entries())
        expect((await link.boundingBox())?.x).toBeCloseTo(places[i] ?? -1, 0);
      const past = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(past).toBe(0);
    });

test('the home page opens the selected cloud, and General opens General again', async ({
  page,
}) => {
  await page.goto('/en/#lessons');
  await control(page).getByRole('link', { name: 'Google Cloud' }).click();
  await expect(page).toHaveURL(/\/en\/cloud\/gcp\/#lessons$/);
  const card = page.locator('.lesson-card[data-lesson="a1"]');
  await expect(card.locator('.lesson-cloud-name')).toHaveText(['Apigee', 'Cloud SQL']);
  // A lesson with one design for all clouds says so (CLD-22).
  await expect(page.locator('.lesson-card[data-lesson="e1"] .lesson-cloud')).toHaveText(
    'This design is the same on each cloud.',
  );

  // The lesson, its way back and its neighbour stay on the cloud.
  await card.getByRole('link').click();
  await expect(page).toHaveURL(new RegExp(`${A1}gcp/$`));
  await expect(page).toHaveTitle(/^Anatomy of a payment request, Google Cloud · /);
  const next = page.locator('.route-card[data-side="next"]');
  await expect(next).toHaveAttribute('href', `${A2}gcp/`);
  await expect(page.locator('.back-link')).toHaveAttribute('href', '/en/cloud/gcp/#lessons');

  await page.goto('/en/');
  await expect(page).toHaveURL(/\/en\/cloud\/gcp\/$/);
  // A lesson address always names its view.
  await page.goto(A1);
  await ready(page);
  await expect(page).toHaveURL(new RegExp(`${A1}$`));

  await page.goto('/en/cloud/gcp/');
  await control(page).getByRole('link', { name: 'General' }).click();
  await expect(page).toHaveURL(/\/en\/#lessons$/);
  await page.goto('/en/');
  await ready(page);
  await expect(page).toHaveURL(/\/en\/$/);
});

test('a link of the control keeps the step, and the page stays at its top', async ({ page }) => {
  await page.goto(A1);
  await ready(page);
  const azure = control(page).getByRole('link', { name: 'Azure' });
  // Before the first step a link has no step.
  await expect(azure).toHaveAttribute('href', `${A1}azure/`);
  const id = await page.locator('sd-player').evaluate((el) => {
    const { player } = el as unknown as { player: { seek: (n: number) => void } };
    player.seek(5);
    return document.querySelector('[data-step-item="4"]')?.id ?? '';
  });
  await expect(azure).toHaveAttribute('href', new RegExp(`#at-${id}$`));
  await azure.click();
  await ready(page);
  await expect.poll(() => position(page)).toBe(5);
  await expect(page.locator(`#${id}`)).toHaveAttribute('aria-current', 'step');
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('a step that the lesson does not have does nothing', async ({ page }) => {
  for (const hash of ['#at-step-nowhere', '#at-', '#step-', '#at-%3Cb%3E']) {
    await page.goto(`${A1}aws/${hash}`);
    await page.reload();
    await ready(page);
    expect(await position(page), hash).toBe(0);
    await expect(page.locator('[data-player-notice]')).toHaveText('');
  }
});

for (const lesson of LESSONS)
  for (const cloud of CLOUDS) {
    const url = `${lesson.url}${cloud}/`;
    test(`${url}: the boxes, the card and the table`, async ({ page }) => {
      // Some boxes are not in the scene before the fix, so the page opens at the step `open`, or at
      // the step of the sentence.
      const step = 'open' in lesson ? lesson.open : lesson.sentence?.step;
      const later = 'later' in lesson ? [lesson.later] : [];
      const views = [{ open: step, boxes: lesson.boxes }, ...later];
      const scene = page.locator('.ls-scene');
      const boxes = views.flatMap((view) =>
        Object.entries(view.boxes).map(([job, service], n) => ({ view, job, service, n })),
      );
      for (const { view, job, service, n } of boxes) {
        if (n === 0) {
          await page.goto(view.open === undefined ? url : `${url}#at-step-${view.open}`);
          if (view !== views[0]) await page.reload();
          await ready(page);
          // The other boxes keep the General name and have one line.
          const jobs = scene.locator('.ls-node__name + .ls-node__name');
          await expect(jobs).toHaveCount(Object.keys(view.boxes).length);
        }
        const own = service === OWN;
        const top = own ? job : service[cloud];
        const near = own ? NEAREST[job]?.[cloud] : undefined;
        const under = !own ? job : near ? `Your code + ${near[0]}` : 'Your code';
        // A job that repeats the name of the service is said one time (CLD-11).
        const repeats = top.toLowerCase() === under.toLowerCase();
        const name = repeats ? `${top}, Services zone` : `${top}, ${under}, `;
        const box = scene.getByRole('group', { name });
        await expect(box).toHaveCount(1);
        await expect(box.locator('.ls-node__name')).toHaveText([top, under]);
        // CLD-25: a service has its provider icon. Own code and Google Cloud keep the neutral icon.
        const icon = own || cloud === 'gcp' ? /^#ls-actor-/ : `#ls-logo-${ICONS[top] ?? 'missing'}`;
        const icons = box.locator('.ls-node__tile + use');
        await expect(icons).toHaveCount(near?.[1] ? 2 : 1);
        await expect(icons.first()).toHaveAttribute('href', icon);
        if (near?.[1]) await expect(icons.last()).toHaveAttribute('href', `#ls-logo-${near[1]}`);
      }
      // Each icon of the page is a file that the site serves and the browser can draw.
      const widths = await page.evaluate(() =>
        Promise.all(
          [...document.querySelectorAll('#ls-sprite image')].map(async (el) => {
            const image = new Image();
            image.src = el.getAttribute('href') ?? '';
            await image.decode();
            return image.naturalWidth;
          }),
        ),
      );
      expect(widths.length > 0).toBe(cloud !== 'gcp');
      expect(Math.min(80, ...widths)).toBe(80);

      // The words "Your code" have an explanation before the scene, only on a page that needs it.
      const owns = boxes.some(({ service }) => service === OWN);
      await expect(page.locator('.lesson-meta').getByText('Your team builds it.')).toHaveCount(
        owns ? 1 : 0,
      );

      const said = lesson.sentence as Partial<Record<string, string>> | undefined;
      const sentence = said?.[cloud];
      if (said && sentence !== undefined) {
        const last = page.locator(`#step-${said['step'] ?? ''} .prose p`).last();
        await expect(last).toHaveText(sentence);
        await page.goto(`${url}#at-step-${said['step'] ?? ''}`);
        await page.reload();
        await ready(page);
        await expect(page.locator('.ls-card-panel')).toContainText(sentence);
      }

      const table = page.getByRole('table', { name: /^The service for each job/ });
      await expect(table.getByRole('columnheader')).toHaveCount(4);
      const here = table.locator('thead [data-here]');
      await expect(here).toHaveCount(1);
      await expect(here).toContainText('This page');
      for (const link of await page.locator('.clouds .cloud-src a').all()) {
        await expect(link).toHaveAttribute('href', /^https:\/\//);
        await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
        await expect(link).toHaveAccessibleName(/^Source: ./);
      }
      await expect(page.locator('.cloud-foot').first()).toBeVisible();
      // ADR-018 rule 13: the owners of the icons, and a link to the terms of each one. A page with no icons has no credit.
      const credit = page.locator('.cloud-credit');
      await expect(credit).toHaveCount(cloud === 'gcp' ? 0 : 1);
      if (cloud !== 'gcp') {
        await expect(credit).toContainText('belong to Amazon Web Services and Microsoft.');
        await expect(credit.getByRole('link')).toHaveText(['AWS', 'Azure']);
      }
    });

    test(`${url}: no second line meets a chip, a count or the side of its box`, async ({
      page,
    }) => {
      // The scale is 0.72 at 375 px: there the two lines have the least room, so the text spacing of
      // WCAG 1.4.12 is tested at that width.
      for (const [width, wide] of [
        [375, false],
        [375, true],
        [1280, false],
      ] as const) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(url);
        await ready(page);
        if (wide)
          await page.evaluate(() => {
            const sheet = new CSSStyleSheet();
            sheet.replaceSync(
              '* { letter-spacing: 0.12em !important; word-spacing: 0.16em !important; line-height: 1.5 !important }',
            );
            document.adoptedStyleSheets = [sheet];
          });
        const bad = await page.locator('sd-player').evaluate((el) => {
          const { player } = el as unknown as {
            player: { seek: (n: number) => void; stepCount: number };
          };
          const out: string[] = [];
          for (let i = 0; i <= player.stepCount; i++) {
            player.seek(i);
            for (const node of el.querySelectorAll('.ls-node')) {
              const lines = [...node.querySelectorAll('.ls-node__name')];
              if (lines.length < 2) continue;
              const icon = node.querySelectorAll('.ls-node__tile')[1]?.getBoundingClientRect();
              const under = lines[1]?.getBoundingClientRect();
              if (icon && under && under.right > icon.left - 3)
                out.push(`${String(i)}: line 2 meets the icon of the nearest service`);
              const box = node.querySelector('.ls-node__box')?.getBoundingClientRect();
              const others = node.querySelectorAll('.ls-chip *, .ls-node__hidden');
              for (const line of lines) {
                const a = line.getBoundingClientRect();
                if (box && a.right > box.right)
                  out.push(`${String(i)}: ${line.textContent} is cut`);
                for (const other of others) {
                  const b = other.getBoundingClientRect();
                  // The line box of a text is higher than its letters: 3 px at each edge.
                  if (
                    a.right > b.left &&
                    b.right > a.left &&
                    a.bottom - 3 > b.top &&
                    b.bottom > a.top + 3
                  )
                    out.push(`${String(i)}: ${line.textContent} meets ${other.textContent}`);
                }
              }
              const [one, two] = lines.map((l) => l.getBoundingClientRect());
              if (one && two && two.top + 3 < one.bottom - 3) out.push(`${String(i)}: lines meet`);
            }
          }
          return out;
        });
        expect(bad, `${String(width)} px${wide ? ', wide text spacing' : ''}`).toEqual([]);
      }
    });

    test(`${url}: two printed pages at most, with the table`, async ({ page }) => {
      await page.goto(url);
      await ready(page);
      for (const format of ['A4', 'Letter'])
        expect(sheets(await page.pdf({ format })), format).toBeLessThanOrEqual(2);
      await page.setViewportSize({ width: 725, height: 1054 });
      await page.emulateMedia({ media: 'print' });
      await expect(control(page).getByText('General')).toBeHidden();
      await expect(control(page).locator('[aria-current]')).toBeVisible();
      await expect(page.locator('.clouds .cloud-table')).toBeVisible();
      await expect(page.locator('.cloud-options')).toBeHidden();
      await expect(page.locator('.cloud-near:visible')).toHaveCount(0);
      const small = await page
        .locator('.clouds *')
        .evaluateAll(
          (all) =>
            all.filter((e) => e.checkVisibility() && parseFloat(getComputedStyle(e).fontSize) < 12)
              .length,
        );
      expect(small).toBe(0);
    });
  }

for (const [url, groups] of OPTIONS)
  for (const width of [375, 1280])
    test(`${url} at ${String(width)} px: the options of this cloud, with a pro and a con`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(url);
      await ready(page);
      const part = page.locator('.cloud-options');
      await expect(part.locator('h4')).toHaveText(Object.keys(groups));
      for (const [name, services] of Object.entries(groups)) {
        const table = part.getByRole('table', { name: new RegExp(`^Options for ${name} on `) });
        await expect(table.getByRole('rowheader')).toHaveCount(services.length);
        for (const [i, service] of services.entries())
          await expect(table.getByRole('rowheader').nth(i)).toContainText(service);
        // Only the service on the box has the tag, and it is the first row.
        await expect(table.getByText('In this lesson')).toHaveCount(1);
        await expect(table.getByRole('rowheader').first()).toContainText('In this lesson');
        await expect(table.getByRole('cell')).toHaveCount(services.length * 3);
      }
      // The group for the code of the team is closed, and it opens with no script of the page.
      const own = part.locator('details');
      await expect(own.locator('table')).toBeHidden();
      await own.locator('summary').click();
      await expect(own.locator('table')).toBeVisible();
      await expect(own.getByText('In this lesson')).toHaveCount(0);
      for (const link of await part.locator('.cloud-src a').all()) {
        await expect(link).toHaveAttribute('href', /^https:\/\//);
        await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
        await expect(link).toHaveAccessibleName(/^Source: ./);
        const box = await link.boundingBox();
        expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44);
      }
      const past = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(past).toBe(0);
      const { violations } = await new AxeBuilder({ page })
        .include('.cloud-options')
        .withTags(TAGS)
        .analyze();
      expect(violations).toEqual([]);
    });

test('a General page has no options', async ({ page }) => {
  await page.goto(E2);
  await expect(page.locator('.cloud-options')).toHaveCount(0);
});

test('a lesson with one design for all clouds says so, and shows the General scene', async ({
  page,
}) => {
  await page.goto(`${E1}azure/`);
  await ready(page);
  await expect(page.locator('.lesson-meta')).toContainText(
    'This design is the same on each cloud.',
  );
  await expect(page.locator('.clouds')).toContainText('This design is the same on each cloud.');
  await expect(page.locator('.clouds .cloud-table')).toHaveCount(0);
  // The code of the team runs on a service, so the page has that one group.
  await expect(page.locator('.cloud-options h4')).toHaveCount(0);
  await expect(page.locator('.cloud-options summary')).toHaveText('Where your code runs');
  await expect(page.locator('.ls-node__name + .ls-node__name')).toHaveCount(0);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', E1);
});

test('the sample lesson and a printed General page have no control', async ({ page }) => {
  await page.goto('/en/lessons/toy-request-response/');
  await expect(control(page)).toHaveCount(0);
  await page.goto(A1);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.cloud-nav')).toBeHidden();
});

test('with no script the control, the names and the table work', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL: baseURL ?? '' });
  const page = await context.newPage();
  await page.goto('/en/');
  await control(page).getByRole('link', { name: 'AWS' }).click();
  await expect(page).toHaveURL(/\/en\/cloud\/aws\/#lessons$/);
  await page.locator('.lesson-card[data-lesson="e2"]').getByRole('link').click();
  await expect(page.getByRole('table', { name: /^The service/ })).toContainText(
    'Amazon API Gateway',
  );
  await context.close();
});

test('an unknown stored value and a hostile fragment change nothing', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('sda-cloud', '//evil.example/"><img src=x>');
  });
  await page.goto('/en/');
  await ready(page);
  await expect(page).toHaveURL(/\/en\/$/);
  await expect(control(page).locator('[aria-current="page"]')).toHaveText('General');
  await page.goto(`${A1}aws/#at-step-"><img src=x>`);
  await ready(page);
  expect(await position(page)).toBe(0);
  await expect(page.locator('img[src="x"]')).toHaveCount(0);
});

test('forced colours: the current view keeps a fill of its own', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  for (const url of ['/en/cloud/azure/', `${B3}azure/`]) {
    await page.goto(url);
    const fill = (el: Element) => getComputedStyle(el).backgroundColor;
    // The same fill as the selected theme, and not the fill of another link.
    const selected = await page.locator('.theme-option input:checked + span').evaluate(fill);
    const link = (name: string) => control(page).getByRole('link', { name, exact: true });
    expect(await link('Azure').evaluate(fill)).toBe(selected);
    expect(await link('AWS').evaluate(fill)).not.toBe(selected);
  }
});

test('wide text spacing at 320 px: the control does not make the page scroll sideways', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  for (const url of ['/en/', `${B3}azure/`]) {
    await page.goto(url);
    await ready(page);
    // The values of WCAG 1.4.12.
    await page.evaluate(() => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(
        '.cloud-nav a { letter-spacing: 0.12em; word-spacing: 0.16em; line-height: 1.5 }',
      );
      document.adoptedStyleSheets = [sheet];
    });
    const past = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(past, url).toBe(0);
    for (const link of await control(page).getByRole('link').all()) {
      const box = await link.boundingBox();
      expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44);
    }
  }
});

test('wide text spacing at 320 px: no page of lesson C1 scrolls sideways', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  for (const cloud of ['', 'aws/', 'azure/', 'gcp/']) {
    const url = `/en/lessons/c1-replication-and-rpo/${cloud}`;
    await page.goto(url);
    await ready(page);
    // The values of WCAG 1.4.12, on each text of the page.
    await page.evaluate(() => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(
        '* { letter-spacing: 0.12em !important; word-spacing: 0.16em !important; line-height: 1.5 !important } p { margin-block-end: 2em !important }',
      );
      document.adoptedStyleSheets = [sheet];
    });
    const past = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(past, url).toBe(0);
  }
});

test('reduced motion: a link of the control opens the step, and nothing moves', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${E2}gcp/#at-step-alt-fixed-quota`);
  await ready(page);
  await expect.poll(() => position(page)).toBeGreaterThan(0);
  const at = await position(page);
  await expect(page.locator('.ls-card').first()).toContainText('Apigee: a quota counts');
  expect(await position(page)).toBe(at);
  // A crossfade of 120 ms at most is permitted (A11Y-2).
  const moving = await page.evaluate(
    () =>
      document
        .getAnimations()
        .filter(
          (a) => a.playState === 'running' && Number(a.effect?.getComputedTiming().endTime) > 120,
        ).length,
  );
  expect(moving).toBe(0);
});

/** Each lesson one time, and the 3 clouds in turn. */
const AXE = LESSONS.map((l, i) => `${l.url}${CLOUDS[i % 3] ?? 'aws'}/`);
for (const url of ['/en/cloud/azure/', ...AXE])
  for (const theme of ['sheet', 'vault'] as const)
    test(`axe at 375 px: ${url} in ${theme}`, async ({ page }) => {
      await page.addInitScript((t) => {
        localStorage.setItem('sda-theme', t);
      }, theme);
      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto(url);
      await ready(page);
      const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html ?? ''}`)).toEqual([]);
    });

// tools/preview/build-site.sh compiles E2 with a day that is after the limit of each check date, so
// no claim is verified (CLD-13a, ADR-017 rule 9). This is the state of each cloud page if no one
// checks the sources again.
for (const cloud of CLOUDS)
  test(`a page with old claims shows the General names: ${cloud}`, async ({ page }) => {
    const general = `/_fixtures/cloud-old${E2}`;
    await page.goto(`${general}${cloud}/`);
    await ready(page);
    await expect(page.locator('.lesson-meta')).toContainText(
      'This lesson does not have verified cloud names yet. It shows the General names.',
    );
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', general);
    const scene = page.locator('.ls-scene');
    await expect(scene.getByRole('group', { name: /^Open banking API, / })).toHaveCount(1);
    await expect(scene.locator('.ls-node__name + .ls-node__name')).toHaveCount(0);
    // The table stays, and it names no service.
    const table = page.getByRole('table', { name: /^The service for each job/ });
    await expect(table.getByText('Not verified').first()).toBeVisible();
    await expect(page.locator('.clouds a, .cloud-claim')).toHaveCount(0);
    const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
  });
