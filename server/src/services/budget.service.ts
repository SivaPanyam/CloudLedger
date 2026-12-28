import mongoose, { type Types } from 'mongoose';
import { evaluateBudgetThresholds } from '../domain/budget.js';
import { calculateMonthEndForecast, type MonthEndForecastResult } from '../domain/forecast.js';
import { AlertModel } from '../models/alert.model.js';
import { BudgetModel, type BudgetDocument } from '../models/budget.model.js';
import { ExpenseModel } from '../models/expense.model.js';
import { ProjectModel } from '../models/project.model.js';
import type {
  CreateBudgetInput,
  ListBudgetsQuery,
  UpdateBudgetInput,
} from '../schemas/budget.schema.js';
import { conflict, notFound } from '../utils/errors.js';
import { buildPaginationMeta, type PaginationMeta } from '../utils/response.js';
import { logActivity } from './activity.service.js';
import {
  aggregateBudgetActualSpend,
  recomputeBudgetAlerts,
  resolveAlertsForArchivedBudget,
} from './alert.service.js';
import { assertProjectExistsAndActive } from './project.service.js';

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { code?: number }).code === 11000
  );
}

export interface EnrichedBudget {
  id: string;
  ownerId: string;
  projectId: string | null;
  projectName: string | null;
  provider: string | null;
  month: string;
  name: string;
  monthlyLimitMinor: number;
  currency: 'INR';
  thresholdPercentages: number[];
  active: boolean;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  actualSpendMinor: number;
  utilizationPct: number;
  crossedThresholds: number[];
  uncrossedThresholds: number[];
  remainingMinor: number;
  isExceeded: boolean;
  highestSeverity: string;
  forecast: MonthEndForecastResult;
}

function buildEnrichedBudget(
  budget: BudgetDocument,
  actualSpendMinor: number,
  projectName: string | null,
): EnrichedBudget {
  const evaluation = evaluateBudgetThresholds(
    actualSpendMinor,
    budget.monthlyLimitMinor,
    budget.thresholdPercentages,
  );
  const forecast = calculateMonthEndForecast({
    mtdActualMinor: actualSpendMinor,
    monthKey: budget.month,
    monthlyLimitMinor: budget.monthlyLimitMinor,
  });

  return {
    id: String(budget._id),
    ownerId: String(budget.ownerId),
    projectId: budget.projectId ? String(budget.projectId) : null,
    projectName,
    provider: budget.provider ?? null,
    month: budget.month,
    name: budget.name,
    monthlyLimitMinor: budget.monthlyLimitMinor,
    currency: budget.currency,
    thresholdPercentages: budget.thresholdPercentages,
    active: budget.active,
    archivedAt: budget.archivedAt,
    createdAt: budget.createdAt,
    updatedAt: budget.updatedAt,
    actualSpendMinor,
    utilizationPct: evaluation.utilizationPct,
    crossedThresholds: evaluation.crossedThresholds,
    uncrossedThresholds: evaluation.uncrossedThresholds,
    remainingMinor: evaluation.remainingMinor,
    isExceeded: evaluation.isExceeded,
    highestSeverity: evaluation.highestSeverity,
    forecast,
  };
}

async function enrichSingleBudget(
  ownerId: Types.ObjectId | string,
  budget: BudgetDocument,
): Promise<EnrichedBudget> {
  const [actualSpendMinor, project] = await Promise.all([
    aggregateBudgetActualSpend(ownerId, budget),
    budget.projectId
      ? ProjectModel.findOne({ _id: budget.projectId, ownerId }).select('name').lean()
      : Promise.resolve(null),
  ]);
  return buildEnrichedBudget(budget, actualSpendMinor, project?.name ?? null);
}

export async function createBudget(
  ownerId: Types.ObjectId | string,
  input: CreateBudgetInput,
): Promise<EnrichedBudget> {
  if (input.projectId) {
    await assertProjectExistsAndActive(ownerId, input.projectId);
  }

  let budget: BudgetDocument;
  try {
    budget = await BudgetModel.create({
      ownerId,
      projectId: input.projectId ?? null,
      provider: input.provider ?? null,
      month: input.month,
      name: input.name,
      monthlyLimitMinor: input.monthlyLimitMinor,
      currency: 'INR',
      thresholdPercentages: input.thresholdPercentages,
      active: true,
      archivedAt: null,
    });
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw conflict(
        'An active budget already exists for this scope and month',
        'BUDGET_ALREADY_EXISTS',
      );
    }
    throw err;
  }

  await recomputeBudgetAlerts(ownerId, budget, 'spend_dropped');

  await logActivity({
    ownerId,
    action: 'budget.created',
    entityType: 'budget',
    entityId: budget._id,
    description: `Created budget "${budget.name}" for ${budget.month}`,
    metadata: {
      month: budget.month,
      monthlyLimitMinor: budget.monthlyLimitMinor,
      projectId: budget.projectId ? String(budget.projectId) : null,
      provider: budget.provider,
    },
  });

  return enrichSingleBudget(ownerId, budget);
}

export async function listBudgets(
  ownerId: Types.ObjectId | string,
  query: ListBudgetsQuery,
): Promise<{ items: EnrichedBudget[]; meta: PaginationMeta }> {
  const filter: Record<string, unknown> = { ownerId };
  if (query.month) filter.month = query.month;
  if (query.projectId) filter.projectId = query.projectId;
  if (query.provider) filter.provider = query.provider;
  if (query.active !== undefined) filter.active = query.active;

  const skip = (query.page - 1) * query.limit;
  const [budgets, total] = await Promise.all([
    BudgetModel.find(filter)
      .sort({ month: -1, createdAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),
    BudgetModel.countDocuments(filter),
  ]);

  if (budgets.length === 0) {
    return {
      items: [],
      meta: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  const months = [...new Set(budgets.map((b) => b.month))];
  const projectIds = [
    ...new Set(
      budgets
        .map((b) => (b.projectId ? String(b.projectId) : null))
        .filter((id): id is string => id !== null),
    ),
  ];

  const ownerObjectId =
    typeof ownerId === 'string' ? new mongoose.Types.ObjectId(ownerId) : ownerId;

  // Single grouped aggregation across relevant months avoids N+1 queries
  const [spendBuckets, projects] = await Promise.all([
    ExpenseModel.aggregate<{
      _id: { billingMonth: string; projectId: Types.ObjectId; provider: string };
      totalMinor: number;
    }>([
      {
        $match: {
          ownerId: ownerObjectId,
          billingMonth: { $in: months },
        },
      },
      {
        $group: {
          _id: {
            billingMonth: '$billingMonth',
            projectId: '$projectId',
            provider: '$provider',
          },
          totalMinor: { $sum: '$amountMinor' },
        },
      },
    ]),
    projectIds.length > 0
      ? ProjectModel.find({ _id: { $in: projectIds }, ownerId })
          .select('_id name')
          .lean()
      : Promise.resolve([]),
  ]);

  const projectNameMap = new Map(projects.map((p) => [String(p._id), p.name]));

  const items = budgets.map((b) => {
    let actualSpendMinor = 0;
    const bProjId = b.projectId ? String(b.projectId) : null;
    for (const bucket of spendBuckets) {
      if (bucket._id.billingMonth !== b.month) continue;
      if (bProjId !== null && String(bucket._id.projectId) !== bProjId) continue;
      if (b.provider !== null && bucket._id.provider !== b.provider) continue;
      actualSpendMinor += bucket.totalMinor;
    }
    return buildEnrichedBudget(
      b as unknown as BudgetDocument,
      actualSpendMinor,
      bProjId ? (projectNameMap.get(bProjId) ?? null) : null,
    );
  });

  return {
    items,
    meta: buildPaginationMeta(query.page, query.limit, total),
  };
}

export async function getBudgetById(
  ownerId: Types.ObjectId | string,
  budgetId: string,
): Promise<EnrichedBudget> {
  const budget = await BudgetModel.findOne({ _id: budgetId, ownerId });
  if (!budget) {
    throw notFound('Budget not found', 'BUDGET_NOT_FOUND');
  }
  return enrichSingleBudget(ownerId, budget);
}

export async function updateBudget(
  ownerId: Types.ObjectId | string,
  budgetId: string,
  input: UpdateBudgetInput,
): Promise<EnrichedBudget> {
  const budget = await BudgetModel.findOne({ _id: budgetId, ownerId });
  if (!budget) {
    throw notFound('Budget not found', 'BUDGET_NOT_FOUND');
  }
  if (!budget.active) {
    throw conflict('Cannot update an archived budget', 'BUDGET_ARCHIVED');
  }

  const oldLimit = budget.monthlyLimitMinor;
  if (input.name !== undefined) budget.name = input.name;
  if (input.monthlyLimitMinor !== undefined) {
    budget.monthlyLimitMinor = input.monthlyLimitMinor;
  }
  if (input.thresholdPercentages !== undefined) {
    budget.thresholdPercentages = input.thresholdPercentages;
  }

  await budget.save();

  const reason =
    budget.monthlyLimitMinor > oldLimit ? 'budget_increased' : 'spend_dropped';
  await recomputeBudgetAlerts(ownerId, budget, reason);

  await logActivity({
    ownerId,
    action: 'budget.updated',
    entityType: 'budget',
    entityId: budget._id,
    description: `Updated budget "${budget.name}"`,
    metadata: { updatedFields: Object.keys(input) },
  });

  return enrichSingleBudget(ownerId, budget);
}

export async function deactivateBudget(
  ownerId: Types.ObjectId | string,
  budgetId: string,
): Promise<EnrichedBudget> {
  const budget = await BudgetModel.findOne({ _id: budgetId, ownerId });
  if (!budget) {
    throw notFound('Budget not found', 'BUDGET_NOT_FOUND');
  }

  if (budget.active) {
    budget.active = false;
    budget.archivedAt = new Date();
    await budget.save();

    await resolveAlertsForArchivedBudget(ownerId, budget._id);

    await logActivity({
      ownerId,
      action: 'budget.archived',
      entityType: 'budget',
      entityId: budget._id,
      description: `Archived budget "${budget.name}"`,
    });
  }

  return enrichSingleBudget(ownerId, budget);
}

export async function deleteBudget(
  ownerId: Types.ObjectId | string,
  budgetId: string,
): Promise<{ deletedId: string }> {
  const budget = await BudgetModel.findOne({ _id: budgetId, ownerId });
  if (!budget) {
    throw notFound('Budget not found', 'BUDGET_NOT_FOUND');
  }

  const hasAlerts = await AlertModel.exists({ ownerId, budgetId: budget._id });
  if (hasAlerts) {
    throw conflict(
      'Cannot delete budget while alerts reference it. Deactivate/archive it instead.',
      'BUDGET_HAS_ALERTS',
    );
  }

  await BudgetModel.deleteOne({ _id: budget._id, ownerId });

  await logActivity({
    ownerId,
    action: 'budget.deleted',
    entityType: 'budget',
    entityId: budget._id,
    description: `Deleted budget "${budget.name}"`,
  });

  return { deletedId: String(budget._id) };
}
