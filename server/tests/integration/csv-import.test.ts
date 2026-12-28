import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { ExpenseModel } from '../../src/models/expense.model.js';
import { registerAndLoginTestUser } from '../helpers.js';
import { clearTestDb, setupTestDb, teardownTestDb } from '../setup.js';

const app = createApp();

describe('Integration: CSV Import Template, Preview, Dedup & Commit', () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('downloads CSV template with attachment header and valid sample row', async () => {
    const { agent } = await registerAndLoginTestUser(app);

    const res = await agent.get('/api/v1/expenses/import/template');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="cloudledger-expenses-template.csv"',
    );
    expect(res.text).toContain('date,provider,project,category,description,amount,currency');
    expect(res.text).toContain('INR');
  });

  it('rejects malformed CSV headers and reports row-level validation errors in preview', async () => {
    const { agent, csrfToken } = await registerAndLoginTestUser(app);

    await agent
      .post('/api/v1/projects')
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'Core Platform' });

    // Bad header
    const badHeaderCsv = 'wrong,headers,only\n2026-04-01,aws,Core Platform\n';
    const badHeaderRes = await agent
      .post('/api/v1/expenses/import/preview')
      .set('X-CSRF-Token', csrfToken)
      .attach('file', Buffer.from(badHeaderCsv, 'utf8'), 'bad-header.csv');
    expect(badHeaderRes.status).toBe(400);
    expect(badHeaderRes.body.error.code).toBe('INVALID_CSV_HEADER');

    // Valid header + mix of valid & invalid rows
    const mixedCsv = [
      'date,provider,project,category,description,amount,currency',
      '2026-04-02,aws,core platform,compute,EC2 instance hours,1250.50,INR',
      '2026-02-30,aws,Core Platform,compute,Invalid calendar date,100.00,INR',
      '2026-04-03,aws,Core Platform,compute,Bad amount,-50,INR',
      '2026-04-04,aws,NonExistent Project,compute,Unknown project,200.00,INR',
      '2026-04-05,digitalocean,Core Platform,compute,Unsupported provider,200.00,INR',
      '2026-04-06,gcp,Core Platform,storage,Wrong currency,200.00,USD',
    ].join('\n');

    const previewRes = await agent
      .post('/api/v1/expenses/import/preview')
      .set('X-CSRF-Token', csrfToken)
      .attach('file', Buffer.from(mixedCsv, 'utf8'), 'mixed.csv');

    expect(previewRes.status).toBe(200);
    expect(previewRes.body.data.totalRows).toBe(6);
    expect(previewRes.body.data.validRows).toBe(1);
    expect(previewRes.body.data.duplicateRows).toBe(0);
    expect(previewRes.body.data.errorRows).toBe(5);
    expect(previewRes.body.data.previewRows).toHaveLength(1);
    expect(previewRes.body.data.previewRows[0].amountMinor).toBe(125_050);
    expect(previewRes.body.data.errors.length).toBeGreaterThanOrEqual(5);
  });

  it('detects within-CSV and DB duplicates, commits atomically, blocks re-commit, and triggers alert recomputation', async () => {
    const { agent, csrfToken } = await registerAndLoginTestUser(app);

    const projRes = await agent
      .post('/api/v1/projects')
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'Import Project' });
    const projectId = projRes.body.data._id;

    // Budget = ₹1,000.00 (100,000 paise) for 2026-04
    await agent
      .post('/api/v1/budgets')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId,
        month: '2026-04',
        name: 'April Import Budget',
        monthlyLimitMinor: 100_000,
        thresholdPercentages: [80, 90, 100],
      });

    // CSV 1: 2 unique rows + 1 within-CSV duplicate = ₹950.00 unique spend -> crosses 80% & 90%
    const csv1 = [
      'date,provider,project,category,description,amount,currency',
      '2026-04-05,aws,Import Project,compute,Worker Node A,500.00,INR',
      '2026-04-05,aws,Import Project,compute,Worker Node A,500.00,INR',
      '2026-04-06,gcp,Import Project,storage,Bucket Storage,450.00,INR',
    ].join('\n');

    const preview1 = await agent
      .post('/api/v1/expenses/import/preview')
      .set('X-CSRF-Token', csrfToken)
      .attach('file', Buffer.from(csv1, 'utf8'), 'batch1.csv');

    expect(preview1.status).toBe(200);
    expect(preview1.body.data.totalRows).toBe(3);
    expect(preview1.body.data.validRows).toBe(2);
    expect(preview1.body.data.duplicateRows).toBe(1);
    expect(preview1.body.data.errorRows).toBe(0);

    const batchId1 = preview1.body.data.batchId;

    // Commit batch 1 (skipDuplicates: true default)
    const commit1 = await agent
      .post('/api/v1/expenses/import/commit')
      .set('X-CSRF-Token', csrfToken)
      .send({ batchId: batchId1, skipDuplicates: true });

    expect(commit1.status).toBe(200);
    expect(commit1.body.data.status).toBe('committed');
    expect(commit1.body.data.insertedCount).toBe(2);
    expect(commit1.body.data.skippedDuplicates).toBe(1);
    expect(commit1.body.data.affectedMonths).toEqual(['2026-04']);

    // Idempotent re-commit is blocked with 409
    const recommit = await agent
      .post('/api/v1/expenses/import/commit')
      .set('X-CSRF-Token', csrfToken)
      .send({ batchId: batchId1 });
    expect(recommit.status).toBe(409);
    expect(recommit.body.error.code).toBe('IMPORT_BATCH_ALREADY_COMMITTED');

    // Verify expenses stamped with source: 'csv' & importBatchId
    const storedExpenses = await ExpenseModel.find({ projectId }).lean();
    expect(storedExpenses).toHaveLength(2);
    for (const exp of storedExpenses) {
      expect(exp.source).toBe('csv');
      expect(String(exp.importBatchId)).toBe(batchId1);
    }

    // Verify budget alerts triggered (80% & 90%)
    const alertsRes = await agent.get('/api/v1/alerts?month=2026-04');
    expect(alertsRes.status).toBe(200);
    expect(alertsRes.body.data).toHaveLength(2);

    // Re-uploading the same row detects DB duplicate
    const csv2 = [
      'date,provider,project,category,description,amount,currency',
      '2026-04-05,aws,Import Project,compute,Worker Node A,500.00,INR',
      '2026-04-07,azure,Import Project,compute,New VM,200.00,INR',
    ].join('\n');

    const preview2 = await agent
      .post('/api/v1/expenses/import/preview')
      .set('X-CSRF-Token', csrfToken)
      .attach('file', Buffer.from(csv2, 'utf8'), 'batch2.csv');
    expect(preview2.status).toBe(200);
    expect(preview2.body.data.validRows).toBe(1);
    expect(preview2.body.data.duplicateRows).toBe(1);
    const dbDupRow = preview2.body.data.previewRows.find(
      (r: { isDuplicate: boolean }) => r.isDuplicate,
    );
    expect(dbDupRow.duplicateSource).toBe('db');

    // Commit batch 2 -> crosses 100% alert
    const commit2 = await agent
      .post('/api/v1/expenses/import/commit')
      .set('X-CSRF-Token', csrfToken)
      .send({ batchId: preview2.body.data.batchId });
    expect(commit2.status).toBe(200);
    expect(commit2.body.data.insertedCount).toBe(1);

    const alertsAfter = await agent.get('/api/v1/alerts?month=2026-04');
    expect(alertsAfter.body.data).toHaveLength(3);

    // ActivityLog contains expense.csv_imported
    const activityRes = await agent.get('/api/v1/activity');
    expect(
      activityRes.body.data.some(
        (a: { action: string }) => a.action === 'expense.csv_imported',
      ),
    ).toBe(true);
  });
});
