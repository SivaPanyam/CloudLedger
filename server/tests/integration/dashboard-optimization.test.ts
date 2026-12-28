import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { getIstMonthKey, getPreviousMonthKey } from '../../src/domain/dates.js';
import { AlertModel } from '../../src/models/alert.model.js';
import { ExpenseModel } from '../../src/models/expense.model.js';
import { ProjectModel } from '../../src/models/project.model.js';
import { seedDemoDataForUser } from '../../src/seed/demoSeed.js';
import { registerAndLoginTestUser } from '../helpers.js';
import { clearTestDb, setupTestDb, teardownTestDb } from '../setup.js';

const app = createApp();

describe('Integration: Dashboard, Analytics, Optimization & Demo Seed', () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('enforces strict separation of actual spend vs estimated resource cost and excludes terminated resources', async () => {
    const { agent, csrfToken } = await registerAndLoginTestUser(app);
    const currentMonth = getIstMonthKey(new Date());
    const prevMonth = getPreviousMonthKey(currentMonth);

    const p1Res = await agent
      .post('/api/v1/projects')
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'Platform Core' });
    const p2Res = await agent
      .post('/api/v1/projects')
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'Data Science' });

    const p1Id = p1Res.body.data._id;
    const p2Id = p2Res.body.data._id;

    // Resources: running (500,000), idle (200,000), stopped (100,000), terminated (999,999 - MUST be excluded)
    await agent
      .post('/api/v1/resources')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId: p1Id,
        name: 'running-low-util',
        resourceType: 'compute',
        provider: 'aws',
        region: 'ap-south-1',
        status: 'running',
        estimatedMonthlyCostMinor: 500_000,
        utilizationPercentage: 10,
        utilizationMeasuredAt: new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString(),
      });

    // Running with stale telemetry (>14 days) -> should NOT trigger LOW_UTILIZATION
    await agent
      .post('/api/v1/resources')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId: p1Id,
        name: 'running-stale-telemetry',
        resourceType: 'compute',
        provider: 'aws',
        region: 'ap-south-1',
        status: 'running',
        estimatedMonthlyCostMinor: 400_000,
        utilizationPercentage: 5,
        utilizationMeasuredAt: new Date(Date.now() - 20 * 24 * 3600 * 1000).toISOString(),
      });

    await agent
      .post('/api/v1/resources')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId: p1Id,
        name: 'idle-node',
        resourceType: 'compute',
        provider: 'gcp',
        region: 'asia-south1',
        status: 'idle',
        estimatedMonthlyCostMinor: 200_000,
      });

    await agent
      .post('/api/v1/resources')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId: p2Id,
        name: 'stopped-with-ebs',
        resourceType: 'compute',
        provider: 'azure',
        region: 'centralindia',
        status: 'stopped',
        estimatedMonthlyCostMinor: 100_000,
      });

    await agent
      .post('/api/v1/resources')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId: p2Id,
        name: 'terminated-node',
        resourceType: 'compute',
        provider: 'aws',
        region: 'ap-south-1',
        status: 'terminated',
        estimatedMonthlyCostMinor: 999_999,
      });

    // Actual expenses: 300,000 in currentMonth (240k on p1, 60k on p2 -> 80% concentration on p1), 150,000 in prevMonth
    await agent
      .post('/api/v1/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId: p1Id,
        provider: 'aws',
        category: 'compute',
        description: 'Current AWS spend',
        amountMinor: 240_000,
        incurredAt: `${currentMonth}-01`,
      });
    await agent
      .post('/api/v1/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId: p2Id,
        provider: 'azure',
        category: 'storage',
        description: 'Current Azure spend',
        amountMinor: 60_000,
        incurredAt: `${currentMonth}-01`,
      });
    await agent
      .post('/api/v1/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId: p1Id,
        provider: 'aws',
        category: 'compute',
        description: 'Prev month AWS spend',
        amountMinor: 150_000,
        incurredAt: `${prevMonth}-10`,
      });

    // Global budget in currentMonth = 350,000 (300,000 / 350,000 = 85.71% -> warning)
    await agent
      .post('/api/v1/budgets')
      .set('X-CSRF-Token', csrfToken)
      .send({
        month: currentMonth,
        name: 'Global Budget',
        monthlyLimitMinor: 350_000,
      });

    // 1. Dashboard Summary
    const summaryRes = await agent.get(`/api/v1/dashboard/summary?month=${currentMonth}`);
    expect(summaryRes.status).toBe(200);
    const summary = summaryRes.body.data;

    // Actual spend is ONLY 300,000 (never mixed with 1,200,000 estimated resource cost)
    expect(summary.actualSpend.mtdTotalMinor).toBe(300_000);
    expect(summary.actualSpend.previousMonthTotalMinor).toBe(150_000);
    expect(summary.actualSpend.momDeltaPct).toBe(100);
    expect(summary.actualSpend.expenseCount).toBe(2);
    expect(summary.actualSpend.hasExpenses).toBe(true);

    // Non-terminated estimated cost = 500k + 400k + 200k + 100k = 1,200,000 (999,999 terminated excluded)
    expect(summary.estimatedResources.activeResourceCount).toBe(4);
    expect(summary.estimatedResources.runningCount).toBe(2);
    expect(summary.estimatedResources.idleCount).toBe(1);
    expect(summary.estimatedResources.stoppedCount).toBe(1);
    expect(summary.estimatedResources.terminatedCount).toBe(1);
    expect(summary.estimatedResources.totalMonthlyEstimatedMinor).toBe(1_200_000);

    // Daily trend zero-filled for every IST day in currentMonth
    expect(summary.dailyTrend.length).toBeGreaterThanOrEqual(28);
    expect(summary.budgets.riskSummary.warning).toBe(1);
    expect(summary.alerts.activeCount).toBe(1);

    // 2. Dashboard Trends & Provider Breakdown
    const trendsRes = await agent.get('/api/v1/dashboard/trends?months=6');
    expect(trendsRes.status).toBe(200);
    expect(trendsRes.body.data.items).toHaveLength(6);

    const breakdownRes = await agent.get(
      `/api/v1/dashboard/provider-breakdown?month=${currentMonth}`,
    );
    expect(breakdownRes.status).toBe(200);
    const awsBreakdown = breakdownRes.body.data.items.find(
      (i: { provider: string }) => i.provider === 'aws',
    );
    expect(awsBreakdown.actualSpendMinor).toBe(240_000);
    expect(awsBreakdown.estimatedMonthlyResourceCostMinor).toBe(900_000);
    expect(awsBreakdown.terminatedResourceCount).toBe(1);

    // 3. Analytics Spending, Forecast, Projects
    const spendingRes = await agent.get(
      `/api/v1/analytics/spending?month=${currentMonth}&months=3`,
    );
    expect(spendingRes.status).toBe(200);
    expect(spendingRes.body.data.monthlySpend).toHaveLength(3);
    expect(spendingRes.body.data.comparison.currentMonthTotalMinor).toBe(300_000);
    expect(spendingRes.body.data.comparison.previousMonthTotalMinor).toBe(150_000);

    const forecastRes = await agent.get(
      `/api/v1/analytics/forecast?month=${currentMonth}`,
    );
    expect(forecastRes.status).toBe(200);
    expect(forecastRes.body.data.mtdActualMinor).toBe(300_000);
    expect(forecastRes.body.data.budgetLimitMinor).toBe(350_000);
    expect(forecastRes.body.data.assumptions).toBeTruthy();

    const projectsAnalyticsRes = await agent.get(
      `/api/v1/analytics/projects?month=${currentMonth}`,
    );
    expect(projectsAnalyticsRes.status).toBe(200);
    expect(projectsAnalyticsRes.body.data.items).toHaveLength(2);

    // 4. Optimization Engine
    const optRes = await agent.get(
      `/api/v1/optimization/recommendations?month=${currentMonth}&lowUtilizationThreshold=20`,
    );
    expect(optRes.status).toBe(200);
    const opt = optRes.body.data;
    // Savings: running-low-util (50% of 500k = 250k) + idle-node (200k) + stopped-with-ebs (100k) = 550,000
    // Stale telemetry excluded; concentration risk on p1 carries 0 savings
    expect(opt.totalPotentialMonthlySavingsMinor).toBe(550_000);
    expect(opt.savingsEligibleCount).toBe(3);
    expect(opt.concentrationRiskCount).toBe(1);
    const rules = opt.items.map((item: { rule: string }) => item.rule);
    expect(rules).toContain('LOW_UTILIZATION');
    expect(rules).toContain('IDLE_RESOURCE');
    expect(rules).toContain('EXPENSIVE_STOPPED');
    expect(rules).toContain('PROJECT_CONCENTRATION');
  });

  it('runs demo seed idempotently and supports POST /api/v1/settings/demo-reset', async () => {
    const { agent, csrfToken, user } = await registerAndLoginTestUser(app);

    // First direct seed
    const first = await seedDemoDataForUser(user.id);
    expect(first.projectsCount).toBe(4);
    expect(first.resourcesCount).toBe(24);
    expect(first.expensesCount).toBeGreaterThan(40);
    expect(first.budgetsCount).toBe(6);
    expect(first.alertsCount).toBeGreaterThanOrEqual(4);

    // Second direct seed -> exact same counts (no duplicates)
    const second = await seedDemoDataForUser(user.id);
    expect(second.projectsCount).toBe(first.projectsCount);
    expect(second.resourcesCount).toBe(first.resourcesCount);
    expect(second.expensesCount).toBe(first.expensesCount);
    expect(second.budgetsCount).toBe(first.budgetsCount);
    expect(second.alertsCount).toBe(first.alertsCount);

    expect(await ProjectModel.countDocuments({ ownerId: user.id })).toBe(4);
    expect(await ExpenseModel.countDocuments({ ownerId: user.id })).toBe(
      first.expensesCount,
    );
    expect(await AlertModel.countDocuments({ ownerId: user.id })).toBe(
      first.alertsCount,
    );

    // Settings endpoint requires confirmation literal
    const badConfirm = await agent
      .post('/api/v1/settings/demo-reset')
      .set('X-CSRF-Token', csrfToken)
      .send({ confirm: 'WRONG' });
    expect(badConfirm.status).toBe(400);

    // Valid demo-reset via HTTP
    const resetRes = await agent
      .post('/api/v1/settings/demo-reset')
      .set('X-CSRF-Token', csrfToken)
      .send({ confirm: 'RESET_DEMO_DATA' });
    expect(resetRes.status).toBe(200);
    expect(resetRes.body.data.projectsCount).toBe(4);
    expect(resetRes.body.data.resourcesCount).toBe(24);
    expect(resetRes.body.data.alertsCount).toBe(first.alertsCount);
  });
});
