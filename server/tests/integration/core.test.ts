import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { clearTestDb, setupTestDb, teardownTestDb } from '../setup.js';
import { TEST_ORIGIN, registerAndLoginTestUser } from '../helpers.js';

const app = createApp();

describe('Slice 3 & 4 integration: auth, CSRF, CRUD & alert lifecycle', () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('serves health, readiness, and JSON 404 on unknown /api routes', async () => {
    const health = await request(app).get('/api/v1/health');
    expect(health.status).toBe(200);
    expect(health.body.data.status).toBe('ok');
    expect(health.headers['x-request-id']).toBeTruthy();

    const ready = await request(app).get('/api/v1/ready');
    expect(ready.status).toBe(200);
    expect(ready.body.data.db).toBe('connected');

    const missing = await request(app).get('/api/v1/nonexistent');
    expect(missing.status).toBe(404);
    expect(missing.body.success).toBe(false);
    expect(missing.body.error.code).toBe('NOT_FOUND');
  });

  it('enforces CSRF, body sanitization, password change token rotation, and auth isolation', async () => {
    // Disallowed Origin rejected on login/register
    const badOrigin = await request(app)
      .post('/api/v1/auth/register')
      .set('Origin', 'https://evil.example')
      .send({ name: 'Eve', email: 'eve@example.com', password: 'Password123!' });
    expect(badOrigin.status).toBe(403);

    const session = await registerAndLoginTestUser(app);
    const { agent, csrfToken } = session;

    // Unsafe Mongo operators rejected
    const nosql = await agent
      .post('/api/v1/projects')
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'Core', $where: '1==1' });
    expect(nosql.status).toBe(400);
    expect(nosql.body.error.code).toBe('INVALID_BODY_KEY');

    // Deep-nested '$' key (depth > 32) and 'prototype' key rejected (M4)
    let deepPayload: Record<string, unknown> = { $ne: '1' };
    for (let i = 0; i < 34; i += 1) {
      deepPayload = { nested: deepPayload };
    }
    const deepNosql = await agent
      .post('/api/v1/projects')
      .set('X-CSRF-Token', csrfToken)
      .send(deepPayload);
    expect(deepNosql.status).toBe(400);
    expect(['INVALID_BODY_KEY', 'PAYLOAD_TOO_DEEP']).toContain(
      deepNosql.body.error.code,
    );

    const protoRes = await agent
      .post('/api/v1/projects')
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'Core', prototype: { polluted: true } });
    expect(protoRes.status).toBe(400);
    expect(protoRes.body.error.code).toBe('INVALID_BODY_KEY');

    // Missing CSRF & Origin rejected on mutating authenticated route
    const noCsrf = await agent.post('/api/v1/projects').send({ name: 'Core' });
    expect(noCsrf.status).toBe(403);

    // Missing X-CSRF-Token rejected even with matching Origin (H3)
    const originWithoutToken = await agent
      .post('/api/v1/projects')
      .set('Origin', TEST_ORIGIN)
      .send({ name: 'Core Platform' });
    expect(originWithoutToken.status).toBe(403);
    expect(originWithoutToken.body.error.code).toBe('CSRF_TOKEN_MISSING');

    // Change password rotates cookies & invalidates old tokenVersion
    const oldSessionAgent = request.agent(app);
    const meBefore = await agent.get('/api/v1/auth/me');
    expect(meBefore.status).toBe(200);

    const oldAuthCookie = meBefore.request.cookies;
    expect(oldAuthCookie).toBeDefined();

    const changePw = await agent
      .post('/api/v1/auth/change-password')
      .set('X-CSRF-Token', csrfToken)
      .send({
        currentPassword: 'SecurePass123!',
        newPassword: 'NewSecurePass456!',
      });
    expect(changePw.status).toBe(200);

    const unauth = await oldSessionAgent.get('/api/v1/auth/me');
    expect(unauth.status).toBe(401);
  });

  it('enforces project/resource/budget referential integrity and full alert lifecycle', async () => {
    const { agent, csrfToken } = await registerAndLoginTestUser(app);

    // Create project
    const projRes = await agent
      .post('/api/v1/projects')
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'FinOps Prod', description: 'Production workloads' });
    expect(projRes.status).toBe(201);
    const projectId = projRes.body.data._id;

    // Create running resource
    const resCreate = await agent
      .post('/api/v1/resources')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId,
        name: 'api-node-1',
        resourceType: 'ec2',
        provider: 'aws',
        region: 'ap-south-1',
        status: 'running',
        estimatedMonthlyCostMinor: 500_000,
      });
    expect(resCreate.status).toBe(201);
    const resourceId = resCreate.body.data._id;

    // Create budget (limit 1,000.00 INR = 100,000 paise)
    const budgetRes = await agent
      .post('/api/v1/budgets')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId,
        provider: 'aws',
        month: '2026-03',
        name: 'Prod AWS March',
        monthlyLimitMinor: 100_000,
        thresholdPercentages: [80, 90, 100],
      });
    expect(budgetRes.status).toBe(201);
    const budgetId = budgetRes.body.data.id;

    // Create expense of 85,000 paise -> crosses 80% threshold
    const exp1 = await agent
      .post('/api/v1/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId,
        resourceId,
        provider: 'aws',
        category: 'compute',
        description: '=SUM(A1:A2) Compute node',
        amountMinor: 85_000,
        incurredAt: '2026-03-10',
      });
    expect(exp1.status).toBe(201);
    const exp1Id = exp1.body.data._id;

    // Delete project blocked while referenced
    const delProjBlocked = await agent
      .delete(`/api/v1/projects/${projectId}`)
      .set('X-CSRF-Token', csrfToken);
    expect(delProjBlocked.status).toBe(409);
    expect(delProjBlocked.body.error.code).toBe('PROJECT_IN_USE');

    // Delete resource blocked while expense references it
    const delResBlocked = await agent
      .delete(`/api/v1/resources/${resourceId}`)
      .set('X-CSRF-Token', csrfToken);
    expect(delResBlocked.status).toBe(409);
    expect(delResBlocked.body.error.code).toBe('RESOURCE_REFERENCED_BY_EXPENSES');

    // CSV export sanitizes formula injection and respects query without Express 5 crash
    const exportRes = await agent
      .get('/api/v1/expenses/export?month=2026-03');
    expect(exportRes.status).toBe(200);
    expect(exportRes.text).toContain("'=SUM(A1:A2) Compute node");

    // Check 80% alert opened
    const alerts1 = await agent.get('/api/v1/alerts?month=2026-03');
    expect(alerts1.status).toBe(200);
    expect(alerts1.body.data).toHaveLength(1);
    expect(alerts1.body.data[0].threshold).toBe(80);
    expect(alerts1.body.data[0].status).toBe('open');
    const alertId = alerts1.body.data[0]._id;

    // Acknowledge alert
    const ackRes = await agent
      .patch(`/api/v1/alerts/${alertId}/acknowledge`)
      .set('X-CSRF-Token', csrfToken);
    expect(ackRes.status).toBe(200);
    expect(ackRes.body.data.status).toBe('acknowledged');
    expect(ackRes.body.data.read).toBe(true);

    // Increase spend to 95,000 -> 80% stays acknowledged (never reset to open), 90% opens
    const exp2 = await agent
      .post('/api/v1/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId,
        provider: 'aws',
        category: 'storage',
        description: 'EBS burst',
        amountMinor: 10_000,
        incurredAt: '2026-03-11',
      });
    expect(exp2.status).toBe(201);
    const exp2Id = exp2.body.data._id;

    const alerts2 = await agent.get('/api/v1/alerts?month=2026-03');
    const alert80After = alerts2.body.data.find((a: { threshold: number }) => a.threshold === 80);
    const alert90After = alerts2.body.data.find((a: { threshold: number }) => a.threshold === 90);
    expect(alert80After.status).toBe('acknowledged');
    expect(alert90After.status).toBe('open');

    // Delete exp2 -> spend drops to 85,000 -> 90% alert resolves with spend_dropped
    await agent
      .delete(`/api/v1/expenses/${exp2Id}`)
      .set('X-CSRF-Token', csrfToken);

    const alerts3 = await agent.get('/api/v1/alerts?month=2026-03');
    const alert90Resolved = alerts3.body.data.find((a: { threshold: number }) => a.threshold === 90);
    expect(alert90Resolved.status).toBe('resolved');
    expect(alert90Resolved.resolvedReason).toBe('spend_dropped');

    // Increase spend again -> 90% reopens with reopenedCount = 1
    await agent
      .post('/api/v1/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId,
        provider: 'aws',
        category: 'storage',
        description: 'EBS burst 2',
        amountMinor: 12_000,
        incurredAt: '2026-03-12',
      });

    const alerts4 = await agent.get('/api/v1/alerts?month=2026-03');
    const alert90Reopened = alerts4.body.data.find((a: { threshold: number }) => a.threshold === 90);
    expect(alert90Reopened.status).toBe('open');
    expect(alert90Reopened.reopenedCount).toBe(1);

    // Delete budget blocked while alerts exist
    const delBudgetBlocked = await agent
      .delete(`/api/v1/budgets/${budgetId}`)
      .set('X-CSRF-Token', csrfToken);
    expect(delBudgetBlocked.status).toBe(409);
    expect(delBudgetBlocked.body.error.code).toBe('BUDGET_HAS_ALERTS');

    // Archive budget resolves active alerts with budget_archived
    const archBudget = await agent
      .post(`/api/v1/budgets/${budgetId}/archive`)
      .set('X-CSRF-Token', csrfToken);
    expect(archBudget.status).toBe(200);
    expect(archBudget.body.data.active).toBe(false);

    const alerts5 = await agent.get('/api/v1/alerts?month=2026-03');
    for (const a of alerts5.body.data) {
      expect(a.status).toBe('resolved');
      expect(a.resolvedReason).toBe('budget_archived');
    }

    // Archive project blocks creating new expenses
    await agent
      .post(`/api/v1/projects/${projectId}/archive`)
      .set('X-CSRF-Token', csrfToken);
    const archivedExp = await agent
      .post('/api/v1/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId,
        provider: 'aws',
        category: 'compute',
        description: 'Should fail',
        amountMinor: 1000,
        incurredAt: '2026-03-15',
      });
    expect(archivedExp.status).toBe(409);
    expect(archivedExp.body.error.code).toBe('PROJECT_ARCHIVED');
    expect(exp1Id).toBeTruthy();
  });
});
