import mongoose, { type Types } from 'mongoose';
import { getIstMonthKey } from '../domain/dates.js';
import {
  generateOptimizationRecommendations,
  type OptimizationAnalysisResult,
  type OptimizationProjectInput,
  type OptimizationResourceInput,
} from '../domain/optimization.js';
import { CloudResourceModel } from '../models/cloudResource.model.js';
import { ExpenseModel } from '../models/expense.model.js';
import { ProjectModel } from '../models/project.model.js';

export interface OptimizationRecommendationsResponse
  extends OptimizationAnalysisResult {
  month: string;
  currency: 'INR';
  lowUtilizationThreshold: number;
}

export async function getOptimizationRecommendations(
  ownerId: Types.ObjectId | string,
  options: {
    month?: string;
    lowUtilizationThreshold?: number;
    now?: Date;
  } = {},
): Promise<OptimizationRecommendationsResponse> {
  const now = options.now ?? new Date();
  const month = options.month ?? getIstMonthKey(now);
  const lowUtilizationThreshold = options.lowUtilizationThreshold ?? 20;
  const ownerObjectId =
    typeof ownerId === 'string' ? new mongoose.Types.ObjectId(ownerId) : ownerId;

  const [resources, activeProjects] = await Promise.all([
    CloudResourceModel.find({ ownerId, status: { $ne: 'terminated' } }).lean(),
    ProjectModel.find({ ownerId, status: 'active' })
      .select('_id name status')
      .lean(),
  ]);

  const activeProjectObjectIds = activeProjects.map((p) => p._id);
  const projectSpendAgg =
    activeProjectObjectIds.length > 0
      ? await ExpenseModel.aggregate<{ _id: Types.ObjectId; totalMinor: number }>([
          {
            $match: {
              ownerId: ownerObjectId,
              billingMonth: month,
              projectId: { $in: activeProjectObjectIds },
            },
          },
          {
            $group: {
              _id: '$projectId',
              totalMinor: { $sum: '$amountMinor' },
            },
          },
        ])
      : [];

  const projectsById: Record<string, OptimizationProjectInput> = {};
  for (const project of activeProjects) {
    const id = String(project._id);
    projectsById[id] = {
      id,
      name: project.name,
      status: project.status,
    };
  }

  const projectSpendById: Record<string, number> = {};
  for (const bucket of projectSpendAgg) {
    projectSpendById[String(bucket._id)] = bucket.totalMinor;
  }

  const mappedResources: OptimizationResourceInput[] = resources.map((r) => ({
    id: String(r._id),
    name: r.name,
    provider: r.provider,
    projectId: String(r.projectId),
    serviceType: r.resourceType,
    region: r.region,
    status: r.status,
    monthlyCostMinor: r.estimatedMonthlyCostMinor,
    utilizationPct: r.utilizationPercentage ?? null,
    utilizationMeasuredAt: r.utilizationMeasuredAt ?? null,
  }));

  const analysis = generateOptimizationRecommendations({
    resources: mappedResources,
    projectSpendById,
    projectsById,
    monthKey: month,
    now,
    lowUtilizationThresholdPct: lowUtilizationThreshold,
  });

  return {
    month,
    currency: 'INR',
    lowUtilizationThreshold,
    ...analysis,
  };
}
