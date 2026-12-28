import path from 'node:path';
import { pathToFileURL } from 'node:url';
import bcrypt from 'bcryptjs';
import mongoose, { type Types } from 'mongoose';
import { connectDb, disconnectDb } from '../config/db.js';
import { logger } from '../config/logger.js';
import {
  getIstDateKey,
  getIstMonthKey,
  getPreviousMonthKey,
  getRecentMonthKeys,
  parseIstDateToUtc,
} from '../domain/dates.js';
import { ActivityLogModel } from '../models/activityLog.model.js';
import { AlertModel } from '../models/alert.model.js';
import { BudgetModel } from '../models/budget.model.js';
import { CloudResourceModel } from '../models/cloudResource.model.js';
import type { CloudProvider, ResourceStatus } from '../models/constants.js';
import { ExpenseModel } from '../models/expense.model.js';
import { ImportBatchModel } from '../models/importBatch.model.js';
import { ProjectModel } from '../models/project.model.js';
import { UserModel } from '../models/user.model.js';
import { recomputeAlertsForScope } from '../services/alert.service.js';

export const DEFAULT_DEMO_EMAIL = 'demo@cloudledger.local';
export const DEFAULT_DEMO_PASSWORD = 'DemoLedger@2026!';
const DEFAULT_PRNG_SEED = 20260401;

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomInt(rng: () => number, min: number, max: number): number {
  return Math.floor(rng() * (max - min + 1)) + min;
}

export interface DemoSeedSummary {
  ownerId: string;
  currentMonth: string;
  projectsCount: number;
  resourcesCount: number;
  expensesCount: number;
  budgetsCount: number;
  alertsCount: number;
}

export async function seedDemoDataForUser(
  ownerId: Types.ObjectId | string,
  options: { now?: Date; seed?: number } = {},
): Promise<DemoSeedSummary> {
  const now = options.now ?? new Date();
  const seed = options.seed ?? DEFAULT_PRNG_SEED;
  const rng = mulberry32(seed);
  const ownerObjectId =
    typeof ownerId === 'string' ? new mongoose.Types.ObjectId(ownerId) : ownerId;

  // Idempotent cleanup of existing workspace records for this owner
  await Promise.all([
    AlertModel.deleteMany({ ownerId: ownerObjectId }),
    BudgetModel.deleteMany({ ownerId: ownerObjectId }),
    ExpenseModel.deleteMany({ ownerId: ownerObjectId }),
    CloudResourceModel.deleteMany({ ownerId: ownerObjectId }),
    ProjectModel.deleteMany({ ownerId: ownerObjectId }),
    ImportBatchModel.deleteMany({ ownerId: ownerObjectId }),
    ActivityLogModel.deleteMany({ ownerId: ownerObjectId }),
  ]);

  // 1. Seed 4 Projects
  const projectDefs = [
    {
      name: 'Core Platform API',
      description: 'Production microservices, API gateways, and transactional databases',
    },
    {
      name: 'Analytics Pipeline',
      description: 'Data ingestion, ETL clusters, and warehouse storage',
    },
    {
      name: 'Customer Web Portal',
      description: 'Frontend CDN, edge auth services, and static asset buckets',
    },
    {
      name: 'Sandbox Lab',
      description: 'QA environments, staging VMs, and load-testing sandboxes',
    },
  ] as const;

  const createdProjects = await ProjectModel.insertMany(
    projectDefs.map((p) => ({
      ownerId: ownerObjectId,
      name: p.name,
      normalizedName: p.name.trim().toLowerCase(),
      description: p.description,
      status: 'active',
      currency: 'INR',
      archivedAt: null,
    })),
  );

  const projectByName = new Map(createdProjects.map((p) => [p.name, p]));
  const coreProject = projectByName.get('Core Platform API')!;
  const analyticsProject = projectByName.get('Analytics Pipeline')!;
  const portalProject = projectByName.get('Customer Web Portal')!;
  const sandboxProject = projectByName.get('Sandbox Lab')!;

  // 2. Seed 24 Cloud Resources across AWS, Azure, GCP, Other
  const daysAgo = (days: number): Date =>
    new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

  const resourceSpecs: Array<{
    projectId: Types.ObjectId;
    name: string;
    resourceType: string;
    provider: CloudProvider;
    region: string;
    externalResourceId: string;
    status: ResourceStatus;
    estimatedMonthlyCostMinor: number;
    utilizationPercentage: number | null;
    utilizationMeasuredAt: Date | null;
    tags: string[];
  }> = [
    // Core Platform API (8 resources)
    {
      projectId: coreProject._id,
      name: 'core-eks-prod-nodes',
      resourceType: 'kubernetes',
      provider: 'aws',
      region: 'ap-south-1',
      externalResourceId: 'arn:aws:eks:ap-south-1:demo:core-prod',
      status: 'running',
      estimatedMonthlyCostMinor: 4_250_000,
      utilizationPercentage: 68,
      utilizationMeasuredAt: daysAgo(1),
      tags: ['prod', 'core', 'eks'],
    },
    {
      projectId: coreProject._id,
      name: 'core-rds-postgres-primary',
      resourceType: 'database',
      provider: 'aws',
      region: 'ap-south-1',
      externalResourceId: 'arn:aws:rds:ap-south-1:demo:core-pg',
      status: 'running',
      estimatedMonthlyCostMinor: 3_100_000,
      utilizationPercentage: 74,
      utilizationMeasuredAt: daysAgo(1),
      tags: ['prod', 'postgres'],
    },
    {
      projectId: coreProject._id,
      name: 'core-redis-cluster',
      resourceType: 'cache',
      provider: 'aws',
      region: 'ap-south-1',
      externalResourceId: 'arn:aws:elasticache:ap-south-1:demo:core-redis',
      status: 'running',
      estimatedMonthlyCostMinor: 980_000,
      utilizationPercentage: 14,
      utilizationMeasuredAt: daysAgo(2),
      tags: ['prod', 'cache'],
    },
    {
      projectId: coreProject._id,
      name: 'core-alb-gateway',
      resourceType: 'networking',
      provider: 'aws',
      region: 'ap-south-1',
      externalResourceId: 'arn:aws:elbv2:ap-south-1:demo:core-alb',
      status: 'running',
      estimatedMonthlyCostMinor: 450_000,
      utilizationPercentage: 61,
      utilizationMeasuredAt: daysAgo(2),
      tags: ['prod', 'gateway'],
    },
    {
      projectId: coreProject._id,
      name: 'core-aks-failover-pool',
      resourceType: 'kubernetes',
      provider: 'azure',
      region: 'centralindia',
      externalResourceId: '/subscriptions/demo/core-aks-failover',
      status: 'idle',
      estimatedMonthlyCostMinor: 1_850_000,
      utilizationPercentage: 3,
      utilizationMeasuredAt: daysAgo(3),
      tags: ['failover', 'dr'],
    },
    {
      projectId: coreProject._id,
      name: 'core-kafka-brokers',
      resourceType: 'messaging',
      provider: 'other',
      region: 'in-west-1',
      externalResourceId: 'confluent-demo-core-kafka-01',
      status: 'running',
      estimatedMonthlyCostMinor: 1_640_000,
      utilizationPercentage: 54,
      utilizationMeasuredAt: daysAgo(2),
      tags: ['events', 'kafka'],
    },
    {
      projectId: coreProject._id,
      name: 'core-legacy-monolith-vm',
      resourceType: 'compute',
      provider: 'aws',
      region: 'ap-south-1',
      externalResourceId: 'i-demo-core-legacy-001',
      status: 'stopped',
      estimatedMonthlyCostMinor: 420_000,
      utilizationPercentage: 0,
      utilizationMeasuredAt: daysAgo(5),
      tags: ['legacy', 'ebs-attached'],
    },
    {
      projectId: coreProject._id,
      name: 'core-old-nat-gateway',
      resourceType: 'networking',
      provider: 'aws',
      region: 'ap-south-1',
      externalResourceId: 'nat-demo-core-old-009',
      status: 'terminated',
      estimatedMonthlyCostMinor: 290_000,
      utilizationPercentage: null,
      utilizationMeasuredAt: null,
      tags: ['decommissioned'],
    },

    // Analytics Pipeline (6 resources)
    {
      projectId: analyticsProject._id,
      name: 'analytics-bigquery-slots',
      resourceType: 'warehouse',
      provider: 'gcp',
      region: 'asia-south1',
      externalResourceId: 'projects/demo/reservations/bq-slots',
      status: 'running',
      estimatedMonthlyCostMinor: 2_650_000,
      utilizationPercentage: 79,
      utilizationMeasuredAt: daysAgo(1),
      tags: ['etl', 'warehouse'],
    },
    {
      projectId: analyticsProject._id,
      name: 'analytics-dataproc-workers',
      resourceType: 'compute',
      provider: 'gcp',
      region: 'asia-south1',
      externalResourceId: 'projects/demo/clusters/dataproc-main',
      status: 'running',
      estimatedMonthlyCostMinor: 1_720_000,
      utilizationPercentage: 11,
      utilizationMeasuredAt: daysAgo(3),
      tags: ['spark', 'batch'],
    },
    {
      projectId: analyticsProject._id,
      name: 'analytics-gcs-raw-lake',
      resourceType: 'storage',
      provider: 'gcp',
      region: 'asia-south1',
      externalResourceId: 'gs://demo-analytics-raw-lake',
      status: 'running',
      estimatedMonthlyCostMinor: 840_000,
      utilizationPercentage: 64,
      utilizationMeasuredAt: daysAgo(2),
      tags: ['datalake'],
    },
    {
      projectId: analyticsProject._id,
      name: 'analytics-gpu-notebook-vm',
      resourceType: 'compute',
      provider: 'gcp',
      region: 'asia-south1',
      externalResourceId: 'projects/demo/instances/gpu-ml-01',
      status: 'idle',
      estimatedMonthlyCostMinor: 1_450_000,
      utilizationPercentage: 4,
      utilizationMeasuredAt: daysAgo(2),
      tags: ['ml', 'gpu'],
    },
    {
      projectId: analyticsProject._id,
      name: 'analytics-synapse-dev',
      resourceType: 'warehouse',
      provider: 'azure',
      region: 'centralindia',
      externalResourceId: '/subscriptions/demo/synapse-dev',
      status: 'stopped',
      estimatedMonthlyCostMinor: 390_000,
      utilizationPercentage: 0,
      utilizationMeasuredAt: daysAgo(6),
      tags: ['dev', 'synapse'],
    },
    {
      projectId: analyticsProject._id,
      name: 'analytics-old-redshift',
      resourceType: 'warehouse',
      provider: 'aws',
      region: 'ap-south-1',
      externalResourceId: 'arn:aws:redshift:ap-south-1:demo:old',
      status: 'terminated',
      estimatedMonthlyCostMinor: 1_900_000,
      utilizationPercentage: null,
      utilizationMeasuredAt: null,
      tags: ['migrated'],
    },

    // Customer Web Portal (5 resources)
    {
      projectId: portalProject._id,
      name: 'portal-azure-app-service',
      resourceType: 'compute',
      provider: 'azure',
      region: 'centralindia',
      externalResourceId: '/subscriptions/demo/portal-app-svc',
      status: 'running',
      estimatedMonthlyCostMinor: 1_120_000,
      utilizationPercentage: 58,
      utilizationMeasuredAt: daysAgo(1),
      tags: ['web', 'frontend'],
    },
    {
      projectId: portalProject._id,
      name: 'portal-cosmosdb-sessions',
      resourceType: 'database',
      provider: 'azure',
      region: 'centralindia',
      externalResourceId: '/subscriptions/demo/portal-cosmos',
      status: 'running',
      estimatedMonthlyCostMinor: 760_000,
      utilizationPercentage: 16,
      utilizationMeasuredAt: daysAgo(4),
      tags: ['sessions', 'nosql'],
    },
    {
      projectId: portalProject._id,
      name: 'portal-cdn-distribution',
      resourceType: 'cdn',
      provider: 'other',
      region: 'global-edge',
      externalResourceId: 'cf-demo-portal-edge-01',
      status: 'running',
      estimatedMonthlyCostMinor: 540_000,
      utilizationPercentage: 72,
      utilizationMeasuredAt: daysAgo(1),
      tags: ['cdn', 'edge'],
    },
    {
      projectId: portalProject._id,
      name: 'portal-s3-media-bucket',
      resourceType: 'storage',
      provider: 'aws',
      region: 'ap-south-1',
      externalResourceId: 'arn:aws:s3:::demo-portal-media',
      status: 'running',
      estimatedMonthlyCostMinor: 430_000,
      utilizationPercentage: 49,
      utilizationMeasuredAt: daysAgo(2),
      tags: ['media', 'assets'],
    },
    {
      projectId: portalProject._id,
      name: 'portal-waf-appliance-v1',
      resourceType: 'security',
      provider: 'azure',
      region: 'centralindia',
      externalResourceId: '/subscriptions/demo/portal-waf-v1',
      status: 'terminated',
      estimatedMonthlyCostMinor: 310_000,
      utilizationPercentage: null,
      utilizationMeasuredAt: null,
      tags: ['retired'],
    },

    // Sandbox Lab (5 resources)
    {
      projectId: sandboxProject._id,
      name: 'sandbox-gke-staging',
      resourceType: 'kubernetes',
      provider: 'gcp',
      region: 'asia-south1',
      externalResourceId: 'projects/demo/clusters/gke-staging',
      status: 'running',
      estimatedMonthlyCostMinor: 680_000,
      utilizationPercentage: 15,
      utilizationMeasuredAt: daysAgo(3),
      tags: ['staging', 'qa'],
    },
    {
      projectId: sandboxProject._id,
      name: 'sandbox-loadgen-fleet',
      resourceType: 'compute',
      provider: 'azure',
      region: 'southindia',
      externalResourceId: '/subscriptions/demo/sandbox-loadgen',
      status: 'idle',
      estimatedMonthlyCostMinor: 520_000,
      utilizationPercentage: 2,
      utilizationMeasuredAt: daysAgo(2),
      tags: ['loadtest'],
    },
    {
      projectId: sandboxProject._id,
      name: 'sandbox-grafana-observability',
      resourceType: 'monitoring',
      provider: 'other',
      region: 'in-west-1',
      externalResourceId: 'grafana-demo-sandbox-01',
      status: 'running',
      estimatedMonthlyCostMinor: 360_000,
      utilizationPercentage: 44,
      utilizationMeasuredAt: daysAgo(2),
      tags: ['observability'],
    },
    {
      projectId: sandboxProject._id,
      name: 'sandbox-preview-db-clone',
      resourceType: 'database',
      provider: 'other',
      region: 'in-west-1',
      externalResourceId: 'neon-demo-preview-clone-01',
      status: 'idle',
      estimatedMonthlyCostMinor: 280_000,
      utilizationPercentage: 1,
      utilizationMeasuredAt: daysAgo(4),
      tags: ['qa', 'db'],
    },
    {
      projectId: sandboxProject._id,
      name: 'sandbox-qa-windows-runner',
      resourceType: 'compute',
      provider: 'azure',
      region: 'centralindia',
      externalResourceId: '/subscriptions/demo/sandbox-qa-win',
      status: 'stopped',
      estimatedMonthlyCostMinor: 260_000,
      utilizationPercentage: 0,
      utilizationMeasuredAt: daysAgo(5),
      tags: ['ci', 'stopped'],
    },
  ];

  const createdResources = await CloudResourceModel.insertMany(
    resourceSpecs.map((spec) => ({
      ownerId: ownerObjectId,
      projectId: spec.projectId,
      name: spec.name,
      resourceType: spec.resourceType,
      provider: spec.provider,
      region: spec.region,
      externalResourceId: spec.externalResourceId,
      status: spec.status,
      estimatedMonthlyCostMinor: spec.estimatedMonthlyCostMinor,
      currency: 'INR',
      utilizationPercentage: spec.utilizationPercentage,
      utilizationMeasuredAt: spec.utilizationMeasuredAt,
      tags: spec.tags,
      notes: 'Seeded demo cloud resource',
      terminatedAt: spec.status === 'terminated' ? daysAgo(15) : null,
    })),
  );

  // Pick a few active resources per project to link expenses to
  const activeResourceByProject = new Map<string, Types.ObjectId[]>();
  for (const res of createdResources) {
    if (res.status === 'terminated') continue;
    const pid = String(res.projectId);
    const list = activeResourceByProject.get(pid) ?? [];
    list.push(res._id);
    activeResourceByProject.set(pid, list);
  }

  // 3. Seed 6 months of deterministic INR expenses ending in current IST month
  const currentMonth = getIstMonthKey(now);
  const currentIstDateKey = getIstDateKey(now);
  const currentIstDay = Number(currentIstDateKey.slice(8, 10));
  const monthKeys = getRecentMonthKeys(currentMonth, 6);

  const expenseCategoriesByProject: Record<
    string,
    Array<{
      provider: CloudProvider;
      category: string;
      description: string;
      minPaise: number;
      maxPaise: number;
    }>
  > = {
    [String(coreProject._id)]: [
      {
        provider: 'aws',
        category: 'compute',
        description: 'EKS production worker nodes compute',
        minPaise: 950_000,
        maxPaise: 1_550_000,
      },
      {
        provider: 'aws',
        category: 'database',
        description: 'RDS PostgreSQL multi-AZ instance hours',
        minPaise: 700_000,
        maxPaise: 1_100_000,
      },
      {
        provider: 'aws',
        category: 'networking',
        description: 'API Gateway & inter-AZ data transfer',
        minPaise: 250_000,
        maxPaise: 450_000,
      },
      {
        provider: 'other',
        category: 'messaging',
        description: 'Managed Kafka event streaming throughput',
        minPaise: 320_000,
        maxPaise: 540_000,
      },
    ],
    [String(analyticsProject._id)]: [
      {
        provider: 'gcp',
        category: 'warehouse',
        description: 'BigQuery reserved analytical compute slots',
        minPaise: 480_000,
        maxPaise: 820_000,
      },
      {
        provider: 'gcp',
        category: 'compute',
        description: 'Dataproc Spark daily ETL jobs',
        minPaise: 350_000,
        maxPaise: 620_000,
      },
      {
        provider: 'gcp',
        category: 'storage',
        description: 'Cloud Storage regional raw data lake',
        minPaise: 160_000,
        maxPaise: 310_000,
      },
    ],
    [String(portalProject._id)]: [
      {
        provider: 'azure',
        category: 'compute',
        description: 'Azure App Service production plan',
        minPaise: 240_000,
        maxPaise: 420_000,
      },
      {
        provider: 'azure',
        category: 'database',
        description: 'Cosmos DB session store RU/s',
        minPaise: 150_000,
        maxPaise: 290_000,
      },
      {
        provider: 'other',
        category: 'cdn',
        description: 'Global edge CDN bandwidth & TLS',
        minPaise: 110_000,
        maxPaise: 210_000,
      },
    ],
    [String(sandboxProject._id)]: [
      {
        provider: 'gcp',
        category: 'compute',
        description: 'GKE staging cluster ephemeral nodes',
        minPaise: 120_000,
        maxPaise: 240_000,
      },
      {
        provider: 'azure',
        category: 'compute',
        description: 'QA load generator & preview environments',
        minPaise: 90_000,
        maxPaise: 190_000,
      },
      {
        provider: 'other',
        category: 'monitoring',
        description: 'Observability metrics & log retention',
        minPaise: 80_000,
        maxPaise: 160_000,
      },
    ],
  };

  const expenseDocs: Array<{
    ownerId: Types.ObjectId;
    projectId: Types.ObjectId;
    resourceId: Types.ObjectId | null;
    provider: CloudProvider;
    category: string;
    description: string;
    amountMinor: number;
    currency: 'INR';
    incurredAt: Date;
    billingMonth: string;
    source: 'demo';
    importBatchId: null;
    dedupHash: null;
  }> = [];

  const currentMonthTotalsByProject = new Map<string, number>();
  const currentMonthTotalsByProvider = new Map<CloudProvider, number>();
  let currentMonthTotal = 0;

  for (let mIdx = 0; mIdx < monthKeys.length; mIdx += 1) {
    const monthKey = monthKeys[mIdx];
    const isCurrentMonth = monthKey === currentMonth;
    const maxDay = isCurrentMonth ? Math.max(1, currentIstDay) : 28;
    // Slight realistic upward trend across months
    const monthScale = 0.85 + mIdx * 0.04;

    for (const project of createdProjects) {
      const pid = String(project._id);
      const templates = expenseCategoriesByProject[pid] ?? [];
      const linkedResources = activeResourceByProject.get(pid) ?? [];

      // Core Platform gets 2 cycles per template to ensure realistic >50% concentration
      const cycles = pid === String(coreProject._id) ? 2 : 1;

      for (let cycle = 0; cycle < cycles; cycle += 1) {
        for (let tIdx = 0; tIdx < templates.length; tIdx += 1) {
          const tpl = templates[tIdx];
          const day = randomInt(rng, 1, maxDay);
          const dateStr = `${monthKey}-${String(day).padStart(2, '0')}`;
          const baseDate = parseIstDateToUtc(dateStr);
          const hourOffsetMs = randomInt(rng, 1, 20) * 3600 * 1000;
          const incurredAt = new Date(baseDate.getTime() + hourOffsetMs);

          const rawAmount = randomInt(rng, tpl.minPaise, tpl.maxPaise);
          // Round to clean 100 paise (whole rupees)
          const amountMinor = Math.max(
            100,
            Math.round((rawAmount * monthScale) / 100) * 100,
          );

          const resourceId =
            linkedResources.length > 0 && tIdx % 2 === 0
              ? linkedResources[tIdx % linkedResources.length]
              : null;

          expenseDocs.push({
            ownerId: ownerObjectId,
            projectId: project._id,
            resourceId,
            provider: tpl.provider,
            category: tpl.category,
            description: `${tpl.description} (${monthKey})`,
            amountMinor,
            currency: 'INR',
            incurredAt,
            billingMonth: monthKey,
            source: 'demo',
            importBatchId: null,
            dedupHash: null,
          });

          if (isCurrentMonth) {
            currentMonthTotal += amountMinor;
            currentMonthTotalsByProject.set(
              pid,
              (currentMonthTotalsByProject.get(pid) ?? 0) + amountMinor,
            );
            currentMonthTotalsByProvider.set(
              tpl.provider,
              (currentMonthTotalsByProvider.get(tpl.provider) ?? 0) + amountMinor,
            );
          }
        }
      }
    }
  }

  await ExpenseModel.insertMany(expenseDocs);

  // 4. Seed realistic budgets tuned to produce 80% / 90% / 100%+ alert examples
  const coreSpend = currentMonthTotalsByProject.get(String(coreProject._id)) ?? 100_000;
  const analyticsSpend =
    currentMonthTotalsByProject.get(String(analyticsProject._id)) ?? 100_000;
  const portalSpend =
    currentMonthTotalsByProject.get(String(portalProject._id)) ?? 100_000;
  const awsSpend = currentMonthTotalsByProvider.get('aws') ?? 100_000;
  const previousMonth = getPreviousMonthKey(currentMonth);

  const roundTo100 = (val: number): number =>
    Math.max(10_000, Math.round(val / 100) * 100);

  const budgetDefs = [
    // Current month global budget (~85% utilized -> 80% warning alert)
    {
      ownerId: ownerObjectId,
      projectId: null,
      provider: null,
      month: currentMonth,
      name: `Global Cloud Budget (${currentMonth})`,
      monthlyLimitMinor: roundTo100(currentMonthTotal / 0.85),
      currency: 'INR' as const,
      thresholdPercentages: [80, 90, 100],
      active: true,
      archivedAt: null,
    },
    // Core Platform API (~108% utilized -> 80%, 90%, 100% critical alerts)
    {
      ownerId: ownerObjectId,
      projectId: coreProject._id,
      provider: null,
      month: currentMonth,
      name: 'Core Platform API Monthly Cap',
      monthlyLimitMinor: roundTo100(coreSpend * 0.92),
      currency: 'INR' as const,
      thresholdPercentages: [80, 90, 100],
      active: true,
      archivedAt: null,
    },
    // Analytics Pipeline (~94% utilized -> 80%, 90% high alerts)
    {
      ownerId: ownerObjectId,
      projectId: analyticsProject._id,
      provider: null,
      month: currentMonth,
      name: 'Analytics Pipeline Monthly Cap',
      monthlyLimitMinor: roundTo100(analyticsSpend / 0.94),
      currency: 'INR' as const,
      thresholdPercentages: [80, 90, 100],
      active: true,
      archivedAt: null,
    },
    // Customer Web Portal (~62% utilized -> healthy, 0 alerts)
    {
      ownerId: ownerObjectId,
      projectId: portalProject._id,
      provider: null,
      month: currentMonth,
      name: 'Customer Web Portal Cap',
      monthlyLimitMinor: roundTo100(portalSpend * 1.6),
      currency: 'INR' as const,
      thresholdPercentages: [80, 90, 100],
      active: true,
      archivedAt: null,
    },
    // AWS Provider Budget (~83% utilized -> 80% warning alert)
    {
      ownerId: ownerObjectId,
      projectId: null,
      provider: 'aws' as CloudProvider,
      month: currentMonth,
      name: 'AWS Infrastructure Guardrail',
      monthlyLimitMinor: roundTo100(awsSpend / 0.83),
      currency: 'INR' as const,
      thresholdPercentages: [80, 90, 100],
      active: true,
      archivedAt: null,
    },
    // Previous month global budget for trend comparison
    {
      ownerId: ownerObjectId,
      projectId: null,
      provider: null,
      month: previousMonth,
      name: `Global Cloud Budget (${previousMonth})`,
      monthlyLimitMinor: roundTo100(currentMonthTotal * 1.05),
      currency: 'INR' as const,
      thresholdPercentages: [80, 90, 100],
      active: true,
      archivedAt: null,
    },
  ];

  const createdBudgets = await BudgetModel.insertMany(budgetDefs);

  // 5. Run real alert recomputation (zero hardcoded alerts)
  await recomputeAlertsForScope(ownerObjectId, [previousMonth, currentMonth]);

  const alertsCount = await AlertModel.countDocuments({
    ownerId: ownerObjectId,
  });

  // 6. Write consistent ActivityLog entries
  await ActivityLogModel.insertMany([
    {
      ownerId: ownerObjectId,
      action: 'project.created',
      entityType: 'project',
      entityId: String(coreProject._id),
      description: `Created project "${coreProject.name}"`,
      currency: 'INR',
      metadata: { demo: true },
    },
    {
      ownerId: ownerObjectId,
      action: 'resource.created',
      entityType: 'resource',
      entityId: String(createdResources[0]._id),
      description: `Provisioned ${createdResources.length} cloud resources across AWS, Azure, GCP, and Other`,
      currency: 'INR',
      metadata: { demo: true, count: createdResources.length },
    },
    {
      ownerId: ownerObjectId,
      action: 'expense.demo_seeded',
      entityType: 'expense',
      entityId: null,
      description: `Seeded ${expenseDocs.length} INR cloud expense entries across 6 months`,
      currency: 'INR',
      metadata: { demo: true, count: expenseDocs.length, months: monthKeys },
    },
    {
      ownerId: ownerObjectId,
      action: 'budget.created',
      entityType: 'budget',
      entityId: String(createdBudgets[0]._id),
      description: `Configured ${createdBudgets.length} monthly budgets and evaluated ${alertsCount} alerts`,
      currency: 'INR',
      metadata: { demo: true, budgetsCount: createdBudgets.length, alertsCount },
    },
    {
      ownerId: ownerObjectId,
      action: 'workspace.demo_seeded',
      entityType: 'workspace',
      entityId: String(ownerObjectId),
      description: 'Initialized CloudLedger demo FinOps workspace',
      currency: 'INR',
      metadata: {
        currentMonth,
        projectsCount: createdProjects.length,
        resourcesCount: createdResources.length,
        expensesCount: expenseDocs.length,
        budgetsCount: createdBudgets.length,
        alertsCount,
      },
    },
  ]);

  return {
    ownerId: String(ownerObjectId),
    currentMonth,
    projectsCount: createdProjects.length,
    resourcesCount: createdResources.length,
    expensesCount: expenseDocs.length,
    budgetsCount: createdBudgets.length,
    alertsCount,
  };
}

async function runCliSeed(): Promise<void> {
  if (
    process.env.NODE_ENV === 'production' &&
    process.env.ALLOW_PROD_SEED !== 'true'
  ) {
    logger.error(
      'Demo seed CLI is blocked in production unless ALLOW_PROD_SEED=true',
    );
    process.exit(1);
  }

  const email = (process.env.DEMO_USER_EMAIL ?? DEFAULT_DEMO_EMAIL)
    .trim()
    .toLowerCase();
  const password = process.env.DEMO_USER_PASSWORD ?? DEFAULT_DEMO_PASSWORD;

  await connectDb();
  try {
    let user = await UserModel.findOne({ email });
    if (!user) {
      const passwordHash = await bcrypt.hash(password, 12);
      user = await UserModel.create({
        name: 'Demo FinOps Engineer',
        email,
        passwordHash,
        role: 'user',
        currency: 'INR',
        timezone: 'Asia/Kolkata',
        tokenVersion: 0,
      });
      logger.info({ email }, 'Created CloudLedger demo user');
    }

    const summary = await seedDemoDataForUser(user._id);
    logger.info({ summary, email }, 'CloudLedger demo seed completed');
  } finally {
    await disconnectDb();
  }
}

const isDirectExecution =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
  runCliSeed().catch((err) => {
    logger.error({ err }, 'Demo seed failed');
    process.exit(1);
  });
}
