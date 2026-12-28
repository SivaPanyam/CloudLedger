import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { registerAndLoginTestUser } from '../helpers.js';
import { clearTestDb, setupTestDb, teardownTestDb } from '../setup.js';

const app = createApp();

describe('Integration: Strict Multi-Tenant User Isolation', () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('prevents user B from reading, updating, or deleting any of user A resources', async () => {
    const userA = await registerAndLoginTestUser(app, {
      email: 'usera@cloudledger.in',
    });
    const userB = await registerAndLoginTestUser(app, {
      email: 'userb@cloudledger.in',
    });

    // User A creates project, resource, budget, and expense triggering an alert
    const projRes = await userA.agent
      .post('/api/v1/projects')
      .set('X-CSRF-Token', userA.csrfToken)
      .send({ name: 'Secret Alpha Project' });
    expect(projRes.status).toBe(201);
    const projectId = projRes.body.data._id;

    const resRes = await userA.agent
      .post('/api/v1/resources')
      .set('X-CSRF-Token', userA.csrfToken)
      .send({
        projectId,
        name: 'alpha-db-01',
        resourceType: 'database',
        provider: 'aws',
        region: 'ap-south-1',
        status: 'running',
        estimatedMonthlyCostMinor: 250_000,
      });
    expect(resRes.status).toBe(201);
    const resourceId = resRes.body.data._id;

    const budgetRes = await userA.agent
      .post('/api/v1/budgets')
      .set('X-CSRF-Token', userA.csrfToken)
      .send({
        projectId,
        month: '2026-04',
        name: 'Alpha Budget',
        monthlyLimitMinor: 100_000,
      });
    expect(budgetRes.status).toBe(201);
    const budgetId = budgetRes.body.data.id;

    const expenseRes = await userA.agent
      .post('/api/v1/expenses')
      .set('X-CSRF-Token', userA.csrfToken)
      .send({
        projectId,
        resourceId,
        provider: 'aws',
        category: 'database',
        description: 'RDS usage',
        amountMinor: 90_000,
        incurredAt: '2026-04-05',
      });
    expect(expenseRes.status).toBe(201);
    const expenseId = expenseRes.body.data._id;

    const alertsA = await userA.agent.get('/api/v1/alerts?month=2026-04');
    expect(alertsA.status).toBe(200);
    expect(alertsA.body.data.length).toBeGreaterThan(0);
    const alertId = alertsA.body.data[0]._id;

    // User A stages a CSV import batch
    const csvContent =
      'date,provider,project,category,description,amount,currency\n2026-04-06,aws,Secret Alpha Project,compute,Node,500.00,INR\n';
    const previewA = await userA.agent
      .post('/api/v1/expenses/import/preview')
      .set('X-CSRF-Token', userA.csrfToken)
      .attach('file', Buffer.from(csvContent, 'utf8'), 'alpha.csv');
    expect(previewA.status).toBe(200);
    const batchId = previewA.body.data.batchId;

    // User B tries to access User A's project
    expect((await userB.agent.get(`/api/v1/projects/${projectId}`)).status).toBe(404);
    expect(
      (
        await userB.agent
          .patch(`/api/v1/projects/${projectId}`)
          .set('X-CSRF-Token', userB.csrfToken)
          .send({ name: 'Hijacked' })
      ).status,
    ).toBe(404);
    expect(
      (
        await userB.agent
          .delete(`/api/v1/projects/${projectId}`)
          .set('X-CSRF-Token', userB.csrfToken)
      ).status,
    ).toBe(404);

    // User B tries to access User A's resource
    expect((await userB.agent.get(`/api/v1/resources/${resourceId}`)).status).toBe(404);
    expect(
      (
        await userB.agent
          .patch(`/api/v1/resources/${resourceId}`)
          .set('X-CSRF-Token', userB.csrfToken)
          .send({ name: 'Hijacked' })
      ).status,
    ).toBe(404);
    expect(
      (
        await userB.agent
          .delete(`/api/v1/resources/${resourceId}`)
          .set('X-CSRF-Token', userB.csrfToken)
      ).status,
    ).toBe(404);

    // User B tries to access User A's expense
    expect((await userB.agent.get(`/api/v1/expenses/${expenseId}`)).status).toBe(404);
    expect(
      (
        await userB.agent
          .patch(`/api/v1/expenses/${expenseId}`)
          .set('X-CSRF-Token', userB.csrfToken)
          .send({ description: 'Hijacked' })
      ).status,
    ).toBe(404);
    expect(
      (
        await userB.agent
          .delete(`/api/v1/expenses/${expenseId}`)
          .set('X-CSRF-Token', userB.csrfToken)
      ).status,
    ).toBe(404);

    // User B tries to access User A's budget
    expect((await userB.agent.get(`/api/v1/budgets/${budgetId}`)).status).toBe(404);
    expect(
      (
        await userB.agent
          .patch(`/api/v1/budgets/${budgetId}`)
          .set('X-CSRF-Token', userB.csrfToken)
          .send({ name: 'Hijacked' })
      ).status,
    ).toBe(404);
    expect(
      (
        await userB.agent
          .delete(`/api/v1/budgets/${budgetId}`)
          .set('X-CSRF-Token', userB.csrfToken)
      ).status,
    ).toBe(404);

    // User B tries to read/acknowledge User A's alert
    expect(
      (
        await userB.agent
          .patch(`/api/v1/alerts/${alertId}/read`)
          .set('X-CSRF-Token', userB.csrfToken)
      ).status,
    ).toBe(404);
    expect(
      (
        await userB.agent
          .patch(`/api/v1/alerts/${alertId}/acknowledge`)
          .set('X-CSRF-Token', userB.csrfToken)
      ).status,
    ).toBe(404);

    // User B tries to commit User A's CSV batch
    expect(
      (
        await userB.agent
          .post('/api/v1/expenses/import/commit')
          .set('X-CSRF-Token', userB.csrfToken)
          .send({ batchId })
      ).status,
    ).toBe(404);

    // User B's activity and dashboard do not leak User A's data
    const actB = await userB.agent.get('/api/v1/activity');
    expect(actB.status).toBe(200);
    // Only User B's own registration activity exists
    expect(
      actB.body.data.every(
        (entry: { ownerId: string }) => entry.ownerId === userB.user.id,
      ),
    ).toBe(true);

    const dashB = await userB.agent.get('/api/v1/dashboard/summary?month=2026-04');
    expect(dashB.status).toBe(200);
    expect(dashB.body.data.actualSpend.mtdTotalMinor).toBe(0);
    expect(dashB.body.data.estimatedResources.activeResourceCount).toBe(0);
    expect(dashB.body.data.alerts.activeCount).toBe(0);
  });
});
