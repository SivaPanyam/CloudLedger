import { describe, expect, it } from 'vitest';
import { generateOptimizationRecommendations } from '../../src/domain/optimization.js';

describe('optimization domain', () => {
  const now = new Date('2026-03-15T12:00:00.000Z');

  it('applies mutually exclusive resource rules and excludes governance from savings', () => {
    const result = generateOptimizationRecommendations({
      monthKey: '2026-03',
      now,
      projectsById: {
        p1: { id: 'p1', name: 'Core Platform', status: 'active' },
        p2: { id: 'p2', name: 'Analytics', status: 'active' },
        p3: { id: 'p3', name: 'Legacy', status: 'archived' },
      },
      projectSpendById: {
        p1: 750_000,
        p2: 250_000,
      },
      resources: [
        {
          id: 'r-idle',
          name: 'db-staging',
          provider: 'aws',
          projectId: 'p1',
          status: 'idle',
          monthlyCostMinor: 100_000,
          utilizationPct: 5, // idle rule wins; must NOT double-emit LOW_UTILIZATION
          utilizationMeasuredAt: '2026-03-14T12:00:00.000Z',
        },
        {
          id: 'r-idle', // duplicate id should be deduplicated
          name: 'db-staging',
          provider: 'aws',
          projectId: 'p1',
          status: 'idle',
          monthlyCostMinor: 100_000,
        },
        {
          id: 'r-low',
          name: 'api-worker-3',
          provider: 'gcp',
          projectId: 'p1',
          status: 'running',
          monthlyCostMinor: 80_001, // half-up 50% = 40001
          utilizationPct: 12,
          utilizationMeasuredAt: '2026-03-10T12:00:00.000Z',
        },
        {
          id: 'r-stale',
          name: 'old-telemetry-vm',
          provider: 'azure',
          projectId: 'p2',
          status: 'running',
          monthlyCostMinor: 50_000,
          utilizationPct: 5,
          utilizationMeasuredAt: '2026-02-20T12:00:00.000Z', // > 14 days old -> skipped
        },
        {
          id: 'r-stopped',
          name: 'gpu-node-01',
          provider: 'aws',
          projectId: 'p2',
          status: 'stopped',
          monthlyCostMinor: 40_000,
        },
        {
          id: 'r-stopped-free',
          name: 'stopped-free',
          provider: 'aws',
          projectId: 'p2',
          status: 'stopped',
          monthlyCostMinor: 0, // zero cost -> skipped
        },
      ],
    });

    expect(result.savingsEligibleCount).toBe(3);
    expect(result.concentrationRiskCount).toBe(1);
    expect(result.totalPotentialMonthlySavingsMinor).toBe(100_000 + 40_001 + 40_000);

    const rules = result.items.map((item) => [item.targetId, item.rule, item.potentialMonthlySavingsMinor]);
    expect(rules).toEqual([
      ['r-idle', 'IDLE_RESOURCE', 100_000],
      ['r-low', 'LOW_UTILIZATION', 40_001],
      ['r-stopped', 'EXPENSIVE_STOPPED', 40_000],
      ['p1', 'PROJECT_CONCENTRATION', 0],
    ]);
  });

  it('does not flag PROJECT_CONCENTRATION when fewer than 2 active projects exist', () => {
    const result = generateOptimizationRecommendations({
      monthKey: '2026-03',
      now,
      projectsById: {
        p1: { id: 'p1', name: 'Solo Project', status: 'active' },
        p2: { id: 'p2', name: 'Archived Project', status: 'archived' },
      },
      projectSpendById: { p1: 500_000 },
      resources: [],
    });

    expect(result.concentrationRiskCount).toBe(0);
    expect(result.items).toHaveLength(0);
  });

  it('respects 14-day boundary inclusively and custom utilization threshold', () => {
    const exact14dAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
    const futureTelemetry = new Date(now.getTime() + 1000);

    const result = generateOptimizationRecommendations({
      monthKey: '2026-03',
      now,
      lowUtilizationThresholdPct: 30,
      projectsById: {},
      projectSpendById: {},
      resources: [
        {
          id: 'r-boundary',
          name: 'boundary-vm',
          provider: 'aws',
          projectId: 'p1',
          status: 'running',
          monthlyCostMinor: 20_000,
          utilizationPct: 25,
          utilizationMeasuredAt: exact14dAgo,
        },
        {
          id: 'r-future',
          name: 'future-vm',
          provider: 'aws',
          projectId: 'p1',
          status: 'running',
          monthlyCostMinor: 20_000,
          utilizationPct: 10,
          utilizationMeasuredAt: futureTelemetry,
        },
      ],
    });

    expect(result.items).toHaveLength(1);
    expect(result.items[0].targetId).toBe('r-boundary');
    expect(result.items[0].potentialMonthlySavingsMinor).toBe(10_000);
  });
});
