import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as apiModule from '../lib/api';
import type {
  AlertItem,
  AlertsMeta,
  DashboardProviderBreakdown,
  DashboardSummary,
  DashboardTrends,
  PaginationMeta,
  Project,
} from '../lib/types';
import { OverviewPage } from '../pages/OverviewPage';
import { renderWithProviders } from './testUtils';

vi.mock('../lib/api', async () => {
  const actual = await vi.importActual<typeof import('../lib/api')>('../lib/api');
  return {
    ...actual,
    apiGet: vi.fn(),
    apiGetWithMeta: vi.fn(),
    apiPatch: vi.fn(),
  };
});

const mockedApiGet = vi.mocked(apiModule.apiGet);
const mockedApiGetWithMeta = vi.mocked(apiModule.apiGetWithMeta);

const DEFAULT_PAGINATION: PaginationMeta = {
  page: 1,
  limit: 100,
  total: 1,
  totalPages: 1,
  hasNextPage: false,
  hasPrevPage: false,
};

const SAMPLE_PROJECT: Project = {
  _id: 'proj-1',
  ownerId: 'user-1',
  name: 'Core Platform',
  normalizedName: 'core platform',
  description: 'Primary workloads',
  status: 'active',
  currency: 'INR',
  archivedAt: null,
  createdAt: '2026-03-01T00:00:00.000Z',
  updatedAt: '2026-03-01T00:00:00.000Z',
};

function createSummaryFixture(overrides?: Partial<DashboardSummary>): DashboardSummary {
  return {
    month: '2026-03',
    currency: 'INR',
    actualSpend: {
      mtdTotalMinor: 4_250_000, // ₹42,500.00
      previousMonthTotalMinor: 3_800_000,
      momDeltaPct: 11.84,
      expenseCount: 6,
      hasExpenses: true,
      forecast: {
        mtdActualMinor: 4_250_000,
        projectedMonthEndMinor: 6_500_000,
        elapsedDays: 20,
        daysInMonth: 31,
        elapsedFraction: 20 / 31,
        dailyAverageMinor: 212_500,
        remainingBudgetMinor: 750_000,
        forecastOverspendMinor: 0,
        basis: 'run_rate',
        assumptions: 'Linear Asia/Kolkata MTD run-rate over 20 of 31 elapsed days.',
      },
    },
    estimatedResources: {
      activeResourceCount: 3,
      runningCount: 2,
      idleCount: 1,
      stoppedCount: 0,
      terminatedCount: 0,
      totalMonthlyEstimatedMinor: 1_800_000, // ₹18,000.00
      topExpensiveResources: [
        {
          id: 'res-1',
          name: 'api-gateway-prod',
          provider: 'aws',
          resourceType: 'ec2',
          region: 'ap-south-1',
          status: 'running',
          projectId: 'proj-1',
          projectName: 'Core Platform',
          estimatedMonthlyCostMinor: 1_200_000,
          utilizationPercentage: 65,
        },
      ],
    },
    budgets: {
      count: 1,
      totalLimitMinor: 5_000_000,
      totalActualSpendMinor: 4_250_000,
      overallUtilizationPct: 85.0,
      riskSummary: {
        healthy: 0,
        warning: 1,
        high: 0,
        exceeded: 0,
      },
    },
    optimization: {
      totalPotentialMonthlySavingsMinor: 600_000,
      savingsEligibleCount: 1,
      concentrationRiskCount: 0,
      topRecommendations: [],
    },
    alerts: {
      unreadCount: 0,
      activeCount: 1,
    },
    recentActivity: [],
    byProvider: [{ provider: 'aws', totalMinor: 4_250_000, count: 6 }],
    byCategory: [{ category: 'compute', totalMinor: 4_250_000, count: 6 }],
    byProject: [
      {
        projectId: 'proj-1',
        projectName: 'Core Platform',
        totalMinor: 4_250_000,
        count: 6,
      },
    ],
    dailyTrend: [{ date: '2026-03-01', totalMinor: 4_250_000, count: 6 }],
    ...overrides,
  };
}

const SAMPLE_TRENDS: DashboardTrends = {
  months: 6,
  currency: 'INR',
  items: [
    {
      month: '2026-03',
      actualSpendMinor: 4_250_000,
      expenseCount: 6,
      budgetLimitMinor: 5_000_000,
      utilizationPct: 85,
    },
  ],
};

const SAMPLE_BREAKDOWN: DashboardProviderBreakdown = {
  month: '2026-03',
  currency: 'INR',
  items: [
    {
      provider: 'aws',
      actualSpendMinor: 4_250_000,
      expenseCount: 6,
      estimatedMonthlyResourceCostMinor: 1_800_000,
      activeResourceCount: 3,
      terminatedResourceCount: 0,
    },
  ],
  totals: {
    actualSpendMinor: 4_250_000,
    estimatedMonthlyResourceCostMinor: 1_800_000,
    expenseCount: 6,
    activeResourceCount: 3,
    terminatedResourceCount: 0,
  },
};

function setupDefaultMetadataMocks() {
  mockedApiGetWithMeta.mockImplementation(async (path: string) => {
    if (path.startsWith('/projects')) {
      return { data: [SAMPLE_PROJECT], meta: DEFAULT_PAGINATION };
    }
    if (path.startsWith('/alerts')) {
      const meta: AlertsMeta = { ...DEFAULT_PAGINATION, total: 0, unreadCount: 0 };
      return { data: [] as AlertItem[], meta };
    }
    throw new Error(`Unexpected apiGetWithMeta path: ${path}`);
  });
}

describe('OverviewPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupDefaultMetadataMocks();
  });

  it('separates Actual Expenditure from Estimated Monthly Resource Cost', async () => {
    mockedApiGet.mockImplementation(async (path: string) => {
      if (path.startsWith('/dashboard/summary')) {
        return createSummaryFixture();
      }
      if (path.startsWith('/dashboard/trends')) {
        return SAMPLE_TRENDS;
      }
      if (path.startsWith('/dashboard/provider-breakdown')) {
        return SAMPLE_BREAKDOWN;
      }
      throw new Error(`Unexpected apiGet path: ${path}`);
    });

    renderWithProviders(<OverviewPage />);

    expect(await screen.findByText('MTD Actual Spend')).toBeInTheDocument();
    expect(screen.getAllByText('₹42,500.00').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Actual Expenditure • 6 entries/i)).toBeInTheDocument();

    expect(screen.getByText('Active Resources')).toBeInTheDocument();
    expect(screen.getAllByText('₹18,000.00').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Est\. Inventory Cost/i)).toBeInTheDocument();

    expect(
      screen.getByText('Provider Ledger: Actual vs Estimated'),
    ).toBeInTheDocument();
  });

  it('renders clear empty zero-expense state when no expenses exist', async () => {
    const emptySummary = createSummaryFixture({
      actualSpend: {
        mtdTotalMinor: 0,
        previousMonthTotalMinor: 0,
        momDeltaPct: null,
        expenseCount: 0,
        hasExpenses: false,
        forecast: {
          mtdActualMinor: 0,
          projectedMonthEndMinor: 0,
          elapsedDays: 20,
          daysInMonth: 31,
          elapsedFraction: 20 / 31,
          dailyAverageMinor: 0,
          remainingBudgetMinor: null,
          forecastOverspendMinor: null,
          basis: 'run_rate',
          assumptions: 'Linear run-rate',
        },
      },
      byProvider: [],
      byCategory: [],
      byProject: [],
      dailyTrend: [],
    });

    mockedApiGet.mockImplementation(async (path: string) => {
      if (path.startsWith('/dashboard/summary')) return emptySummary;
      if (path.startsWith('/dashboard/trends')) return { ...SAMPLE_TRENDS, items: [] };
      if (path.startsWith('/dashboard/provider-breakdown')) return SAMPLE_BREAKDOWN;
      throw new Error(`Unexpected path: ${path}`);
    });

    renderWithProviders(<OverviewPage />);

    const emptyHeadings = await screen.findAllByText(/no expenditure recorded yet/i);
    expect(emptyHeadings.length).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByText(
        /estimated resource inventory costs are tracked separately from recorded expenditure/i,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /record manual expense/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /import csv expenses/i }),
    ).toBeInTheDocument();
  });

  it('renders error state with retry action and refetches when clicked', async () => {
    const user = userEvent.setup();
    let summaryAttempts = 0;

    mockedApiGet.mockImplementation(async (path: string) => {
      if (path.startsWith('/dashboard/summary')) {
        summaryAttempts += 1;
        if (summaryAttempts === 1) {
          throw new apiModule.ApiError(500, 'INTERNAL_ERROR', 'Summary service unavailable');
        }
        return createSummaryFixture();
      }
      if (path.startsWith('/dashboard/trends')) return SAMPLE_TRENDS;
      if (path.startsWith('/dashboard/provider-breakdown')) return SAMPLE_BREAKDOWN;
      throw new Error(`Unexpected path: ${path}`);
    });

    renderWithProviders(<OverviewPage />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Summary service unavailable');

    const retryButton = screen.getByRole('button', { name: /retry/i });
    await user.click(retryButton);

    await waitFor(() => {
      expect(screen.getByText('MTD Actual Spend')).toBeInTheDocument();
    });
    expect(summaryAttempts).toBe(2);
  });
});
