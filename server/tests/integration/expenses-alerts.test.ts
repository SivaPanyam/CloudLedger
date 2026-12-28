import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { ExpenseModel } from '../../src/models/expense.model.js';
import { registerAndLoginTestUser } from '../helpers.js';
import { clearTestDb, setupTestDb, teardownTestDb } from '../setup.js';

const app = createApp();

describe('Integration: Expenses, IST Midnight Boundaries, Alerts & CSV Export', () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('assigns billingMonth using Asia/Kolkata midnight boundary', async () => {
    const { agent, csrfToken } = await registerAndLoginTestUser(app);

    const projRes = await agent
      .post('/api/v1/projects')
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'IST Boundary Project' });
    const projectId = projRes.body.data._id;

    // 2026-03-31T18:29:59.999Z === 2026-03-31 23:59:59.999 IST -> 2026-03
    const marchEnd = await agent
      .post('/api/v1/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId,
        provider: 'aws',
        category: 'compute',
        description: 'Last ms of March IST',
        amountMinor: 10_000,
        incurredAt: '2026-03-31T18:29:59.999Z',
      });
    expect(marchEnd.status).toBe(201);
    expect(marchEnd.body.data.billingMonth).toBe('2026-03');

    // 2026-03-31T18:30:00.000Z === 2026-04-01 00:00:00.000 IST -> 2026-04
    const aprilStart = await agent
      .post('/api/v1/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId,
        provider: 'aws',
        category: 'compute',
        description: 'First ms of April IST',
        amountMinor: 20_000,
        incurredAt: '2026-03-31T18:30:00.000Z',
      });
    expect(aprilStart.status).toBe(201);
    expect(aprilStart.body.data.billingMonth).toBe('2026-04');
  });

  it('triggers 80/90/100 alerts without duplicates, handles spend drop/reopen, preserves acknowledged, resolves on archive, and neutralizes CSV formulas', async () => {
    const { agent, csrfToken } = await registerAndLoginTestUser(app);

    const projRes = await agent
      .post('/api/v1/projects')
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'Alert Lifecycle Project' });
    const projectId = projRes.body.data._id;

    // Budget limit = 100,000 paise (₹1,000.00)
    const budgetRes = await agent
      .post('/api/v1/budgets')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId,
        provider: 'aws',
        month: '2026-04',
        name: 'April AWS Guardrail',
        monthlyLimitMinor: 100_000,
        thresholdPercentages: [80, 90, 100],
      });
    expect(budgetRes.status).toBe(201);
    const budgetId = budgetRes.body.data.id;

    // Expense 1: 82,000 paise -> crosses 80%
    const exp1 = await agent
      .post('/api/v1/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId,
        provider: 'aws',
        category: 'compute',
        description: '=CMD|calc',
        amountMinor: 82_000,
        incurredAt: '2026-04-03',
      });
    expect(exp1.status).toBe(201);

    // Editing another expense does not duplicate 80% alert
    const exp2 = await agent
      .post('/api/v1/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId,
        provider: 'aws',
        category: 'storage',
        description: '+HYPERLINK("http://evil","click")',
        amountMinor: 2_000,
        incurredAt: '2026-04-04',
      });
    expect(exp2.status).toBe(201);

    const alertsAfter84 = await agent.get('/api/v1/alerts?month=2026-04');
    expect(alertsAfter84.status).toBe(200);
    expect(alertsAfter84.body.data).toHaveLength(1);
    expect(alertsAfter84.body.data[0].threshold).toBe(80);
    const alert80Id = alertsAfter84.body.data[0]._id;

    // Acknowledge 80% alert
    const ackRes = await agent
      .patch(`/api/v1/alerts/${alert80Id}/acknowledge`)
      .set('X-CSRF-Token', csrfToken);
    expect(ackRes.status).toBe(200);
    expect(ackRes.body.data.status).toBe('acknowledged');

    // Add 18,000 paise -> total 102,000 -> crosses 90% and 100%; 80% stays acknowledged
    const exp3 = await agent
      .post('/api/v1/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId,
        provider: 'aws',
        category: 'networking',
        description: '@SUM(1+1)',
        amountMinor: 18_000,
        incurredAt: '2026-04-05',
      });
    expect(exp3.status).toBe(201);
    const exp3Id = exp3.body.data._id;

    const alertsAfter102 = await agent.get('/api/v1/alerts?month=2026-04');
    expect(alertsAfter102.body.data).toHaveLength(3);
    const a80 = alertsAfter102.body.data.find((a: { threshold: number }) => a.threshold === 80);
    const a90 = alertsAfter102.body.data.find((a: { threshold: number }) => a.threshold === 90);
    const a100 = alertsAfter102.body.data.find((a: { threshold: number }) => a.threshold === 100);
    expect(a80.status).toBe('acknowledged');
    expect(a90.status).toBe('open');
    expect(a100.status).toBe('open');
    expect(a100.severity).toBe('critical');

    // Delete exp3 -> spend drops to 84,000 -> 90% & 100% resolve with spend_dropped
    await agent
      .delete(`/api/v1/expenses/${exp3Id}`)
      .set('X-CSRF-Token', csrfToken);

    const alertsDropped = await agent.get('/api/v1/alerts?month=2026-04');
    const a90Dropped = alertsDropped.body.data.find((a: { threshold: number }) => a.threshold === 90);
    const a100Dropped = alertsDropped.body.data.find((a: { threshold: number }) => a.threshold === 100);
    expect(a90Dropped.status).toBe('resolved');
    expect(a90Dropped.resolvedReason).toBe('spend_dropped');
    expect(a100Dropped.status).toBe('resolved');
    expect(a100Dropped.resolvedReason).toBe('spend_dropped');

    // Spend rises again to 95,000 -> 90% reopens with reopenedCount: 1
    await agent
      .post('/api/v1/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId,
        provider: 'aws',
        category: 'networking',
        description: '-EGRESS_SPIKE',
        amountMinor: 11_000,
        incurredAt: '2026-04-06',
      });

    const alertsReopened = await agent.get('/api/v1/alerts?month=2026-04');
    const a90Reopened = alertsReopened.body.data.find((a: { threshold: number }) => a.threshold === 90);
    expect(a90Reopened.status).toBe('open');
    expect(a90Reopened.reopenedCount).toBe(1);

    // Export CSV neutralizes formula injection prefixes (=, +, -, @)
    const exportRes = await agent.get('/api/v1/expenses/export?month=2026-04');
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers['content-type']).toContain('text/csv');
    expect(exportRes.text).toContain("'=CMD|calc");
    expect(exportRes.text).toContain("'+HYPERLINK");
    expect(exportRes.text).toContain("'-EGRESS_SPIKE");

    // Archive budget -> all open/acknowledged alerts resolve with budget_archived
    const archiveRes = await agent
      .post(`/api/v1/budgets/${budgetId}/archive`)
      .set('X-CSRF-Token', csrfToken);
    expect(archiveRes.status).toBe(200);
    expect(archiveRes.body.data.active).toBe(false);

    const alertsArchived = await agent.get('/api/v1/alerts?month=2026-04');
    const a80Archived = alertsArchived.body.data.find((a: { threshold: number }) => a.threshold === 80);
    const a90Archived = alertsArchived.body.data.find((a: { threshold: number }) => a.threshold === 90);
    const a100Archived = alertsArchived.body.data.find((a: { threshold: number }) => a.threshold === 100);
    expect(a80Archived.status).toBe('resolved');
    expect(a80Archived.resolvedReason).toBe('budget_archived');
    expect(a90Archived.status).toBe('resolved');
    expect(a90Archived.resolvedReason).toBe('budget_archived');
    expect(a100Archived.status).toBe('resolved');
    expect(a100Archived.resolvedReason).toBe('spend_dropped');
  });

  it('rejects unsupported currency USD and invalid incurredAt dates with 400, and neutralizes newline formula prefixes in CSV export (M8, M10)', async () => {
    const { agent, csrfToken, user } = await registerAndLoginTestUser(app);

    const projRes = await agent
      .post('/api/v1/projects')
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'Validation & CSV Project' });
    const projectId = projRes.body.data._id;

    // Unsupported currency USD rejected with 400 on expense, resource, and budget
    const usdExpense = await agent
      .post('/api/v1/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId,
        provider: 'aws',
        category: 'compute',
        description: 'USD expense attempt',
        amountMinor: 10_000,
        currency: 'USD',
        incurredAt: '2026-04-03',
      });
    expect(usdExpense.status).toBe(400);
    expect(usdExpense.body.error.code).toBe('VALIDATION_ERROR');

    const usdResource = await agent
      .post('/api/v1/resources')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId,
        name: 'usd-vm',
        resourceType: 'ec2',
        provider: 'aws',
        region: 'ap-south-1',
        estimatedMonthlyCostMinor: 10_000,
        currency: 'USD',
      });
    expect(usdResource.status).toBe(400);

    const usdBudget = await agent
      .post('/api/v1/budgets')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId,
        month: '2026-04',
        name: 'USD Budget',
        monthlyLimitMinor: 100_000,
        currency: 'USD',
      });
    expect(usdBudget.status).toBe(400);

    // Invalid incurredAt (missing timezone offset & rolled-over Feb 31) rejected with 400
    const noOffsetDate = await agent
      .post('/api/v1/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId,
        provider: 'aws',
        category: 'compute',
        description: 'Missing TZ offset',
        amountMinor: 10_000,
        incurredAt: '2026-04-03T12:00:00',
      });
    expect(noOffsetDate.status).toBe(400);

    const rolloverDate = await agent
      .post('/api/v1/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId,
        provider: 'aws',
        category: 'compute',
        description: 'Invalid Feb 31',
        amountMinor: 10_000,
        incurredAt: '2026-02-31T00:00:00Z',
      });
    expect(rolloverDate.status).toBe(400);

    // Newline-prefixed formula injection neutralized in CSV export (inserted raw to bypass Mongoose trim)
    await ExpenseModel.collection.insertOne({
      ownerId: new mongoose.Types.ObjectId(user.id),
      projectId: new mongoose.Types.ObjectId(projectId),
      resourceId: null,
      provider: 'aws',
      category: 'compute',
      description: '\n=CMD()',
      amountMinor: 15_000,
      currency: 'INR',
      incurredAt: new Date('2026-04-03T00:00:00.000Z'),
      billingMonth: '2026-04',
      source: 'manual',
      importBatchId: null,
      dedupHash: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const exportRes = await agent.get('/api/v1/expenses/export?month=2026-04');
    expect(exportRes.status).toBe(200);
    expect(exportRes.text).toContain('"\'\n=CMD()"');
  });
});
