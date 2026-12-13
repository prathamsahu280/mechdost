/**
 * Log audit 2026-12-14: three worker sweeps failed with postgres.js `UNDEFINED_VALUE` (`data_exports_failed`,
 * `quote_expiring_email_row_failed`, `rsa_unpaid_close_failed`). In each, the sweep's own list query returned a row
 * without the key the next query needs (the data-export table was empty, so the "row" belonged to another statement's
 * reply). A row without its key is reported and skipped; it never reaches the next query and never stops the sweep.
 */
import { describe, expect, it, vi } from 'vitest';
import { buildDueDataExports } from '../src/repo/privacy';
import { queueQuoteExpiringEmails } from '../src/repo/quotes';
import { expireUnpaidRsa } from '../src/repo/roadside';
import type { Tx } from '../src/repo/orders';

/** A database that answers every list query with the given rows and fails the test on any other statement. */
function fakeDb(rows: unknown[]): { db: Tx; transaction: ReturnType<typeof vi.fn> } {
  const transaction = vi.fn(() =>
    Promise.reject(new Error('the sweep must not open a transaction for a hole')),
  );
  const db = { execute: () => Promise.resolve(rows), transaction } as unknown as Tx;
  return { db, transaction };
}

describe('sweeps skip a list row without its key', () => {
  it('roadside unpaid close: reports the column names, opens no transaction', async () => {
    const { db, transaction } = fakeDb([{ unexpected: 1 }]);
    const out = await expireUnpaidRsa(db, { olderThanMinutes: 30 });
    expect(out.closed).toBe(0);
    expect(out.failed).toHaveLength(1);
    expect(out.failed[0]).toMatchObject({ requestId: null, rowKeys: ['unexpected'] });
    expect(transaction).not.toHaveBeenCalled();
  });

  it('expiring-offer reminders: reports through onRowError, queues nothing', async () => {
    const { db, transaction } = fakeDb([{ code: 'QT-1' }]);
    const onRowError = vi.fn();
    const n = await queueQuoteExpiringEmails(db, { onRowError });
    expect(n).toBe(0);
    expect(onRowError).toHaveBeenCalledOnce();
    expect(onRowError.mock.calls[0]?.[0]).toBeNull();
    expect(transaction).not.toHaveBeenCalled();
  });

  it('data exports: counts the hole as failed, opens no transaction', async () => {
    const { db, transaction } = fakeDb([{}]);
    const out = await buildDueDataExports(db, {});
    expect(out).toEqual({ ready: 0, failed: 1 });
    expect(transaction).not.toHaveBeenCalled();
  });
});
