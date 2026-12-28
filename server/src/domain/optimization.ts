import { halfUpDivideBigInt } from './money.js';

export type OptimizationRuleCode =
  | 'IDLE_RESOURCE'
  | 'LOW_UTILIZATION'
  | 'EXPENSIVE_STOPPED'
  | 'PROJECT_CONCENTRATION';

export type OptimizationSeverity = 'high' | 'medium' | 'low';

export interface OptimizationResourceInput {
  id: string;
  name: string;
  provider: string;
  projectId: string;
  serviceType?: string;
  region?: string;
  status: string;
  monthlyCostMinor: number;
  utilizationPct?: number | null;
  utilizationMeasuredAt?: Date | string | null;
}

export interface OptimizationProjectInput {
  id: string;
  name: string;
  status?: string;
}

export interface OptimizationInput {
  resources: readonly OptimizationResourceInput[];
  projectSpendById: Record<string, number>;
  projectsById: Record<string, OptimizationProjectInput>;
  monthKey: string;
  now?: Date;
  lowUtilizationThresholdPct?: number;
}

export interface OptimizationRecommendationItem {
  rule: OptimizationRuleCode;
  category: 'cost_savings' | 'governance';
  severity: OptimizationSeverity;
  targetType: 'resource' | 'project';
  targetId: string;
  targetName: string;
  projectId: string;
  provider?: string;
  potentialMonthlySavingsMinor: number;
  savingsUpperBoundPct: number;
  title: string;
  rationale: string;
  recommendedAction: string;
}

export interface OptimizationAnalysisResult {
  items: OptimizationRecommendationItem[];
  totalPotentialMonthlySavingsMinor: number;
  savingsEligibleCount: number;
  concentrationRiskCount: number;
  methodology: string;
}

const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;
const DEFAULT_LOW_UTILIZATION_THRESHOLD_PCT = 20;

function parseMeasuredAt(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Generates deterministic, deduplicated, mutually exclusive optimization recommendations.
 */
export function generateOptimizationRecommendations(
  input: OptimizationInput,
): OptimizationAnalysisResult {
  const {
    resources,
    projectSpendById,
    projectsById,
    monthKey,
    now = new Date(),
    lowUtilizationThresholdPct = DEFAULT_LOW_UTILIZATION_THRESHOLD_PCT,
  } = input;

  const nowMs = now instanceof Date && !Number.isNaN(now.getTime()) ? now.getTime() : Date.now();
  const minMeasuredMs = nowMs - FOURTEEN_DAYS_MS;

  const items: OptimizationRecommendationItem[] = [];
  const seenResourceIds = new Set<string>();

  for (const resource of resources) {
    if (!resource.id || seenResourceIds.has(resource.id)) {
      continue;
    }
    seenResourceIds.add(resource.id);

    const costMinor = resource.monthlyCostMinor;
    if (typeof costMinor !== 'number' || !Number.isSafeInteger(costMinor) || costMinor <= 0) {
      continue;
    }

    if (resource.status === 'idle') {
      items.push({
        rule: 'IDLE_RESOURCE',
        category: 'cost_savings',
        severity: 'high',
        targetType: 'resource',
        targetId: resource.id,
        targetName: resource.name,
        projectId: resource.projectId,
        provider: resource.provider,
        potentialMonthlySavingsMinor: costMinor,
        savingsUpperBoundPct: 100,
        title: `Decommission idle resource ${resource.name}`,
        rationale: `Resource is marked idle in ${monthKey} while incurring recurring monthly cost.`,
        recommendedAction:
          'Verify whether workload is still required; snapshot if needed and terminate or release.',
      });
    } else if (resource.status === 'stopped') {
      items.push({
        rule: 'EXPENSIVE_STOPPED',
        category: 'cost_savings',
        severity: 'high',
        targetType: 'resource',
        targetId: resource.id,
        targetName: resource.name,
        projectId: resource.projectId,
        provider: resource.provider,
        potentialMonthlySavingsMinor: costMinor,
        savingsUpperBoundPct: 100,
        title: `Clean up stopped resource ${resource.name} still incurring cost`,
        rationale: `Resource is stopped in ${monthKey} yet continues billing for attached volumes or reserved capacity.`,
        recommendedAction:
          'Archive or delete orphaned disks, elastic IPs, and snapshots tied to the stopped resource.',
      });
    } else if (resource.status === 'running') {
      const pct = resource.utilizationPct;
      const measuredAt = parseMeasuredAt(resource.utilizationMeasuredAt);
      const isValidPct =
        typeof pct === 'number' &&
        Number.isFinite(pct) &&
        pct >= 0 &&
        pct < lowUtilizationThresholdPct;
      const isFreshTelemetry =
        measuredAt !== null &&
        measuredAt.getTime() >= minMeasuredMs &&
        measuredAt.getTime() <= nowMs;

      if (isValidPct && isFreshTelemetry) {
        const savingsMinor = Number(halfUpDivideBigInt(BigInt(costMinor), 2n));
        items.push({
          rule: 'LOW_UTILIZATION',
          category: 'cost_savings',
          severity: 'medium',
          targetType: 'resource',
          targetId: resource.id,
          targetName: resource.name,
          projectId: resource.projectId,
          provider: resource.provider,
          potentialMonthlySavingsMinor: savingsMinor,
          savingsUpperBoundPct: 50,
          title: `Rightsize underutilized resource ${resource.name} (${pct}% utilization)`,
          rationale: `Running resource averaged ${pct}% utilization (< ${lowUtilizationThresholdPct}% threshold) within the last 14 days.`,
          recommendedAction:
            'Downsize instance tier by one size class or migrate to burstable/autoscaled capacity.',
        });
      }
    }
  }

  // Rule 4: PROJECT_CONCENTRATION (governance risk only, 0 savings)
  const activeProjects = Object.values(projectsById).filter(
    (project) => (project.status ?? 'active') === 'active',
  );

  let concentrationRiskCount = 0;
  if (activeProjects.length >= 2) {
    let totalSpendBig = 0n;
    for (const spend of Object.values(projectSpendById)) {
      if (typeof spend === 'number' && Number.isSafeInteger(spend) && spend > 0) {
        totalSpendBig += BigInt(spend);
      }
    }

    if (totalSpendBig > 0n) {
      const seenProjectIds = new Set<string>();
      const sortedProjects = [...activeProjects].sort((a, b) => a.id.localeCompare(b.id));

      for (const project of sortedProjects) {
        if (seenProjectIds.has(project.id)) continue;
        seenProjectIds.add(project.id);

        const spendMinor = projectSpendById[project.id] ?? 0;
        if (
          typeof spendMinor === 'number' &&
          Number.isSafeInteger(spendMinor) &&
          spendMinor > 0 &&
          BigInt(spendMinor) * 100n >= totalSpendBig * 50n
        ) {
          const sharePct = Number(
            halfUpDivideBigInt(BigInt(spendMinor) * 10_000n, totalSpendBig),
          ) / 100;

          concentrationRiskCount += 1;
          items.push({
            rule: 'PROJECT_CONCENTRATION',
            category: 'governance',
            severity: 'low',
            targetType: 'project',
            targetId: project.id,
            targetName: project.name,
            projectId: project.id,
            potentialMonthlySavingsMinor: 0,
            savingsUpperBoundPct: 0,
            title: `High spend concentration in ${project.name} (${sharePct}% of ${monthKey})`,
            rationale: `Project accounts for ${sharePct}% of total monthly spend across ${activeProjects.length} active projects.`,
            recommendedAction:
              'Review cost allocation tags, enforce per-project budget alerts, and verify workload isolation.',
          });
        }
      }
    }
  }

  items.sort((a, b) => {
    if (b.potentialMonthlySavingsMinor !== a.potentialMonthlySavingsMinor) {
      return b.potentialMonthlySavingsMinor - a.potentialMonthlySavingsMinor;
    }
    if (a.rule !== b.rule) {
      return a.rule.localeCompare(b.rule);
    }
    return a.targetId.localeCompare(b.targetId);
  });

  let totalPotentialMonthlySavingsMinor = 0;
  let savingsEligibleCount = 0;
  for (const item of items) {
    if (item.category === 'cost_savings') {
      totalPotentialMonthlySavingsMinor += item.potentialMonthlySavingsMinor;
      savingsEligibleCount += 1;
    }
  }

  return {
    items,
    totalPotentialMonthlySavingsMinor,
    savingsEligibleCount,
    concentrationRiskCount,
    methodology:
      'Upper-bound heuristic savings: 100% for idle/stopped resources with recurring spend, 50% for running resources below utilization threshold with telemetry <=14 days old. Governance concentration risks carry 0 savings.',
  };
}
