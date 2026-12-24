import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Live 2026-11-28 15:46 IST: a stuck `assignments` sweep made `boundedShared` swap the SHARED pool. The live relay
 * (and other long-lived parts built once with `db` at start-up) kept the old, ended pool and logged
 * `live_relay_failed: CONNECTION_ENDED` every second (1,189 times in 20 min) until the worker was restarted.
 * Rule: the shared pool is never replaced; only the bounded sweeps' own pool is recycled.
 */
const worker = readFileSync(new URL('../src/worker.ts', import.meta.url), 'utf8');

describe('worker pool wiring', () => {
  it('never reassigns the shared pool that long-lived parts hold', () => {
    // Plain pool again since 2026-12-14 (the self-healing wrapper caused hangs): never reassigned.
    expect(worker).toMatch(/const \{ db, sql \} = createDb\(/);
    expect(worker).not.toMatch(/createSelfHealingDb/);
    expect(worker).not.toMatch(/\(\{ db, sql \} =/);
  });

  it('bounded sweeps run on their own recyclable pool and receive it as an argument', () => {
    expect(worker).toMatch(/const sweepPool = recyclingPool\(/);
    const calls = worker.match(/boundedShared\('[a-z_]+', \(([a-z]+)\) =>/g) ?? [];
    expect(calls.length).toBeGreaterThanOrEqual(9);
    expect(worker).not.toMatch(/boundedShared\('[a-z_]+', \(\) =>/);
  });
});

/**
 * Live 2026-12-07 (after the WhatsApp AI deploy): about 2 min after every start the worker's ops pool and shared pool
 * stopped answering (PhaseTimeoutError, nothing reaching Postgres) and inbound WhatsApp messages sat unhandled. A
 * query that fails while another is pipelined on the same postgres.js connection can leave that connection waiting
 * forever; the WhatsApp bridge and reply loops had no deadline, so their "running" flags never reset.
 */
describe('no pipelined hangs (2026-12-07)', () => {
  const client = readFileSync(new URL('../../../packages/db/src/client.ts', import.meta.url), 'utf8');
  it('pooled connections send one query at a time', () => {
    // 0, not 1: postgres.js pipelines a second query at max_pipeline 1 and the pooler can leave it unanswered (2026-12-14).
    expect(client).toMatch(/export const POOLER_MAX_PIPELINE = 0;/);
    expect(client).toMatch(/max_pipeline: transactionPooler \? POOLER_MAX_PIPELINE : /);
    expect(client).toMatch(/\.\.\.pipelineOption\(opts\.transactionPooler === true\)/);
  });
  it('the WhatsApp bridge and reply loops run under a deadline', () => {
    expect(worker).toMatch(/runBounded\(\s*WA_LOOP_DEADLINE_MS,\s*'whatsapp_bridge'/);
    expect(worker).toMatch(/runBounded\(\s*WA_LOOP_DEADLINE_MS,\s*'whatsapp_ai_replies'/);
  });
  it('the WhatsApp loops use their own pool, recycled when a run hits the deadline (never the shared db)', () => {
    expect(worker).toMatch(/const waPool = recyclingPool\(/);
    expect(worker).toMatch(/bridgeInboundWhatsApp\(waPool\.db,/);
    expect(worker).toMatch(/\(\) => recycleWaPool\('whatsapp_bridge'\)/);
    expect(worker).toMatch(/\(\) => recycleWaPool\('whatsapp_ai_replies'\)/);
    // The reply runtime (spend cap, question log) lives on the WhatsApp pool and moves with it.
    expect(worker).toMatch(/runtime: createAssistantRuntime\(waPool\.db,/);
    expect(worker).toMatch(/waAutoReply\.runtime = createAssistantRuntime\(waPool\.db,/);
  });
  it('a message routed to the assistant is answered at once (founder 2026-12-07: faster replies)', () => {
    expect(worker).toMatch(/if \(r\.ai > 0\) kickWhatsAppReplies\(\);/);
    expect(worker).toMatch(/kickWhatsAppReplies = \(\) => \{\s*runWhatsAppRepliesOnce\(waAutoReply\);/);
  });
});

describe('instant WhatsApp wake-up (founder 2026-12-07)', () => {
  const webhook = readFileSync(new URL('../src/routes/whatsapp-webhook.ts', import.meta.url), 'utf8');
  it('the webhook wakes the bridge after storing messages, without ever failing the webhook', () => {
    expect(webhook).toMatch(/if \(woken\) await wakeWhatsAppBridge\(deps\.db\)\.catch\(\(\) => undefined\);/);
  });
  it('the worker listens for it on the existing live connection and keeps the 2 s tick', () => {
    expect(worker).toMatch(/wa_inbound: \(\) => \{\s*runWhatsAppBridgeOnce\(\);/);
    expect(worker).toMatch(/runWhatsAppBridgeOnce\(\);\s*\}, 2000\)/);
  });
});

describe('Mechanic Network hourly jobs behind admin settings (founder 2026-12-24)', () => {
  it('the media space warning, the quiet questions and the weekly summary are scheduled, bounded and stopped on shutdown', () => {
    expect(worker).toMatch(
      /boundedShared\('ustaad_media_budget', \(pool\) => warnUstaadMediaBudget\(pool\)\)/,
    );
    expect(worker).toMatch(
      /boundedShared\('ustaad_quiet_questions', \(pool\) =>\s*closeQuietUstaadQuestions\(pool,/,
    );
    expect(worker).toMatch(
      /boundedShared\('ustaad_weekly_digest', \(pool\) =>\s*sendUstaadWeeklyDigests\(pool,/,
    );
    expect(worker).toMatch(/clearInterval\(ustaadSettingsTimer\);/);
  });
});

describe('ops heartbeat on its own connection (2026-12-07)', () => {
  it('beats on heartbeatPool and swaps only that pool when a beat fails', () => {
    expect(worker).toMatch(/const heartbeatPool = recyclingPool\(/);
    expect(worker).toMatch(/heartbeatDb: \(\) => heartbeatPool\.db/);
    expect(worker).toMatch(/onHeartbeatFailed: \(\) => heartbeatPool\.recycle\(\)/);
  });
});

/**
 * Incident 2026-12-13/14 (docs/runbooks/incidents/2026-12-14-db-hang-root-cause.md): a query on a pooled connection that
 * went silent waited for ever. Every pool behind the transaction pooler now has a client-side reply deadline, both
 * processes log its hits, and the ops connection is kept warm so it is never idle long enough to be dropped (Q-AUDIT-2).
 */
describe('reply deadline and warm ops connection (2026-12-14)', () => {
  const client = readFileSync(new URL('../../../packages/db/src/client.ts', import.meta.url), 'utf8');
  const server = readFileSync(new URL('../src/server.ts', import.meta.url), 'utf8');
  it('createDb guards transaction-pooler connections by default, above the 120 s statement_timeout', () => {
    expect(client).toMatch(/export const DEFAULT_REPLY_DEADLINE_MS = 130_000;/);
    expect(client).toMatch(
      /opts\.queryDeadlineMs \?\? \(opts\.transactionPooler \? DEFAULT_REPLY_DEADLINE_MS : 0\)/,
    );
    expect(client).toMatch(/socket: guardedSocketFactory\(/);
  });
  it('the API passes its own deadline from config and both processes log hits', () => {
    expect(server).toMatch(/queryDeadlineMs: config\.databaseReplyDeadlineMs/);
    expect(server).toMatch(/log\('warn', 'db_reply_timeout'/);
    expect(worker).toMatch(/log\('warn', 'db_reply_timeout'/);
  });
  it('the ops connection is kept warm, follows a recycle, and stops on shutdown', () => {
    expect(worker).toMatch(/opsSql = c\.sql;/);
    expect(worker).toMatch(
      /const stopOpsWarm = keepPoolWarm\(\(\) => \(opsSql \? opsSql`select 1` : Promise\.resolve\(\)\), \{ connections: 1 \}\);/,
    );
    expect(worker).toMatch(/stopOpsWarm\(\);/);
  });
});

/** The privacy text promises 30 days (founder 2026-12-24); the rows themselves: `packages/db/test/code-attempts.test.ts`. */
it('numbers of unfinished sign-ups are deleted once at start and then every hour, and the timer ends with the worker', () => {
  expect(worker).toMatch(/boundedShared\('code_attempt_purge', \(pool\) => purgeCodeAttempts\(pool\)\)/);
  expect(worker).toMatch(/\npurgeCodes\(\);\nconst codePurgeTimer = setInterval\(purgeCodes, 3_600_000\);/);
  expect(worker).toContain('  clearInterval(codePurgeTimer);\n');
});
