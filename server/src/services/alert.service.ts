import mongoose, { type Types } from 'mongoose';
import { evaluateBudgetThresholds } from '../domain/budget.js';
import { formatMinorToInr } from '../domain/money.js';
import { AlertModel, type AlertDocument } from '../models/alert.model.js';
import { BudgetModel, type BudgetDocument } from '../models/budget.model.js';
import type { AlertSeverity, AlertThreshold } from '../models/constants.js';
import { ExpenseModel } from '../models/expense.model.js';
import type { ListAlertsQuery } from '../schemas/alert.schema.js';
import { conflict, notFound } from '../utils/errors.js';
import { buildPaginationMeta, type PaginationMeta } from '../utils/response.js';
import { logActivity } from './activity.service.js';

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { code?: number }).code === 11000
  );
}

function severityForThreshold(threshold: AlertThreshold): AlertSeverity {
  if (threshold >= 100) return 'critical';
  if (threshold >= 90) return 'high';
  return 'warning';
}

function buildAlertCopy(
  budget: Pick<BudgetDocument, 'name' | 'month' | 'monthlyLimitMinor'>,
  threshold: AlertThreshold,
  actualSpendMinor: number,
  utilizationPct: number,
): { title: string; message: string } {
  const spendFormatted = formatMinorToInr(actualSpendMinor);
  const limitFormatted = formatMinorToInr(budget.monthlyLimitMinor);
  const title =
    threshold >= 100
      ? `Budget "${budget.name}" exceeded (${utilizationPct.toFixed(1)}%)`
      : `Budget "${budget.name}" reached ${threshold}% threshold`;
  const message = `Spend for ${budget.month} reached ${spendFormatted} (${utilizationPct.toFixed(1)}% of ${limitFormatted} limit).`;
  return { title, message };
}

export async function aggregateBudgetActualSpend(
  ownerId: Types.ObjectId | string,
  budget: Pick<BudgetDocument, 'month' | 'projectId' | 'provider'>,
): Promise<number> {
  const ownerObjectId =
    typeof ownerId === 'string' ? new mongoose.Types.ObjectId(ownerId) : ownerId;

  const match: Record<string, unknown> = {
    ownerId: ownerObjectId,
    billingMonth: budget.month,
  };
  if (budget.projectId) {
    match.projectId =
      typeof budget.projectId === 'string'
        ? new mongoose.Types.ObjectId(budget.projectId)
        : budget.projectId;
  }
  if (budget.provider) {
    match.provider = budget.provider;
  }

  const [agg] = await ExpenseModel.aggregate<{ totalMinor: number }>([
    { $match: match },
    { $group: { _id: null, totalMinor: { $sum: '$amountMinor' } } },
  ]);

  return agg?.totalMinor ?? 0;
}

async function applyCrossedAlertUpdate(
  existing: AlertDocument,
  budget: BudgetDocument,
  threshold: AlertThreshold,
  actualSpendMinor: number,
  utilizationPct: number,
  now: Date,
): Promise<void> {
  const { title, message } = buildAlertCopy(
    budget,
    threshold,
    actualSpendMinor,
    utilizationPct,
  );
  const severity = severityForThreshold(threshold);

  if (existing.status === 'resolved') {
    await AlertModel.findOneAndUpdate(
      { _id: existing._id, ownerId: existing.ownerId, status: 'resolved' },
      {
        $set: {
          status: 'open',
          read: false,
          resolvedAt: null,
          resolvedReason: null,
          triggeredAt: now,
          title,
          message,
          severity,
          monthlyLimitMinor: budget.monthlyLimitMinor,
          actualSpendLatestMinor: actualSpendMinor,
        },
        $inc: { reopenedCount: 1 },
      },
      { returnDocument: 'after' },
    );
    return;
  }

  // IMPORTANT: Never reset 'acknowledged' back to 'open'
  existing.monthlyLimitMinor = budget.monthlyLimitMinor;
  existing.actualSpendLatestMinor = actualSpendMinor;
  existing.title = title;
  existing.message = message;
  existing.severity = severity;
  await existing.save();
}

export async function recomputeBudgetAlerts(
  ownerId: Types.ObjectId | string,
  budget: BudgetDocument,
  reasonIfResolved: 'spend_dropped' | 'budget_increased' = 'spend_dropped',
): Promise<void> {
  if (!budget.active) {
    await resolveAlertsForArchivedBudget(ownerId, budget._id);
    return;
  }

  const actualSpendMinor = await aggregateBudgetActualSpend(ownerId, budget);
  const evalResult = evaluateBudgetThresholds(
    actualSpendMinor,
    budget.monthlyLimitMinor,
    budget.thresholdPercentages,
  );

  const crossedSet = new Set<number>(evalResult.crossedThresholds);
  const existingAlerts = await AlertModel.find({
    ownerId,
    budgetId: budget._id,
    month: budget.month,
  });

  const existingByThreshold = new Map<number, AlertDocument>();
  for (const alert of existingAlerts) {
    existingByThreshold.set(alert.threshold, alert);
  }

  const now = new Date();

  // 1. Handle crossed thresholds: create, update, or reopen resolved alerts
  for (const rawThreshold of evalResult.crossedThresholds) {
    const threshold = rawThreshold as AlertThreshold;
    const existing = existingByThreshold.get(threshold);

    if (existing) {
      if (existing.status === 'resolved') {
        const stillActive = await BudgetModel.exists({
          _id: budget._id,
          ownerId,
          active: true,
        });
        if (!stillActive) {
          await resolveAlertsForArchivedBudget(ownerId, budget._id);
          return;
        }
      }
      await applyCrossedAlertUpdate(
        existing,
        budget,
        threshold,
        actualSpendMinor,
        evalResult.utilizationPct,
        now,
      );
      continue;
    }

    const stillActive = await BudgetModel.exists({
      _id: budget._id,
      ownerId,
      active: true,
    });
    if (!stillActive) {
      await resolveAlertsForArchivedBudget(ownerId, budget._id);
      return;
    }

    const { title, message } = buildAlertCopy(
      budget,
      threshold,
      actualSpendMinor,
      evalResult.utilizationPct,
    );

    try {
      await AlertModel.create({
        ownerId,
        budgetId: budget._id,
        projectId: budget.projectId ?? null,
        provider: budget.provider ?? null,
        month: budget.month,
        threshold,
        severity: severityForThreshold(threshold),
        title,
        message,
        status: 'open',
        read: false,
        currency: 'INR',
        monthlyLimitMinor: budget.monthlyLimitMinor,
        actualSpendAtTriggerMinor: actualSpendMinor,
        actualSpendLatestMinor: actualSpendMinor,
        triggeredAt: now,
        acknowledgedAt: null,
        resolvedAt: null,
        resolvedReason: null,
        reopenedCount: 0,
      });
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        // Concurrent request created the alert first; re-fetch and update idempotently
        const concurrentExisting = await AlertModel.findOne({
          ownerId,
          budgetId: budget._id,
          month: budget.month,
          threshold,
        });
        if (concurrentExisting) {
          await applyCrossedAlertUpdate(
            concurrentExisting,
            budget,
            threshold,
            actualSpendMinor,
            evalResult.utilizationPct,
            now,
          );
        }
      } else {
        throw err;
      }
    }
  }

  // 2. Resolve any existing open/acknowledged alerts whose threshold is no longer crossed
  for (const alert of existingAlerts) {
    if (crossedSet.has(alert.threshold)) {
      continue;
    }
    if (alert.status === 'open' || alert.status === 'acknowledged') {
      alert.monthlyLimitMinor = budget.monthlyLimitMinor;
      alert.actualSpendLatestMinor = actualSpendMinor;
      alert.status = 'resolved';
      alert.resolvedAt = now;
      alert.resolvedReason = reasonIfResolved;
      await alert.save();
    }
  }
}

export async function recomputeAlertsForScope(
  ownerId: Types.ObjectId | string,
  monthKeys: string[],
  projectIds?: Array<string | null | undefined>,
): Promise<void> {
  const uniqueMonths = [...new Set(monthKeys.filter(Boolean))];
  if (uniqueMonths.length === 0) return;

  const projectIdSet = projectIds
    ? new Set(projectIds.filter((id): id is string => typeof id === 'string' && id.length > 0))
    : null;

  const activeBudgets = await BudgetModel.find({
    ownerId,
    active: true,
    month: { $in: uniqueMonths },
  });

  for (const budget of activeBudgets) {
    if (projectIdSet !== null && budget.projectId !== null) {
      if (!projectIdSet.has(String(budget.projectId))) {
        continue;
      }
    }
    await recomputeBudgetAlerts(ownerId, budget, 'spend_dropped');
  }
}

export async function resolveAlertsForArchivedBudget(
  ownerId: Types.ObjectId | string,
  budgetId: Types.ObjectId | string,
): Promise<void> {
  await AlertModel.updateMany(
    {
      ownerId,
      budgetId,
      status: { $in: ['open', 'acknowledged'] },
    },
    {
      $set: {
        status: 'resolved',
        resolvedAt: new Date(),
        resolvedReason: 'budget_archived',
      },
    },
  );
}

export async function listAlerts(
  ownerId: Types.ObjectId | string,
  query: ListAlertsQuery,
): Promise<{
  items: AlertDocument[];
  meta: PaginationMeta & { unreadCount: number };
}> {
  const filter: Record<string, unknown> = { ownerId };
  if (query.status && query.status !== 'all') {
    filter.status = query.status;
  }
  if (query.activeOnly) {
    if (query.status === 'resolved') {
      filter.status = { $in: [] };
    } else if (!query.status || query.status === 'all') {
      filter.status = { $in: ['open', 'acknowledged'] };
    }
  }
  if (query.month) {
    filter.month = query.month;
  }
  if (query.severity) {
    filter.severity = query.severity;
  }
  if (query.read !== undefined) {
    filter.read = query.read;
  }
  if (query.projectId) {
    filter.projectId = query.projectId;
  }

  const skip = (query.page - 1) * query.limit;
  const [items, total, unreadCount] = await Promise.all([
    AlertModel.find(filter)
      .sort({ triggeredAt: -1, threshold: -1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),
    AlertModel.countDocuments(filter),
    AlertModel.countDocuments({
      ownerId,
      read: false,
      status: { $in: ['open', 'acknowledged'] },
    }),
  ]);

  return {
    items: items as unknown as AlertDocument[],
    meta: {
      ...buildPaginationMeta(query.page, query.limit, total),
      unreadCount,
    },
  };
}

export async function markAlertRead(
  ownerId: Types.ObjectId | string,
  alertId: string,
): Promise<AlertDocument> {
  const alert = await AlertModel.findOneAndUpdate(
    { _id: alertId, ownerId },
    { $set: { read: true } },
    { returnDocument: 'after' },
  );
  if (!alert) {
    throw notFound('Alert not found', 'ALERT_NOT_FOUND');
  }
  return alert;
}

export async function acknowledgeAlert(
  ownerId: Types.ObjectId | string,
  alertId: string,
): Promise<AlertDocument> {
  const alert = await AlertModel.findOne({ _id: alertId, ownerId });
  if (!alert) {
    throw notFound('Alert not found', 'ALERT_NOT_FOUND');
  }

  if (alert.status === 'resolved') {
    throw conflict(
      'Cannot acknowledge an alert that has already been resolved',
      'ALERT_ALREADY_RESOLVED',
    );
  }

  if (alert.status === 'open') {
    alert.status = 'acknowledged';
    alert.acknowledgedAt = new Date();
    alert.read = true;
    await alert.save();

    await logActivity({
      ownerId,
      action: 'alert.acknowledged',
      entityType: 'alert',
      entityId: alert._id,
      description: `Acknowledged alert "${alert.title}"`,
    });
  } else if (!alert.read) {
    alert.read = true;
    await alert.save();
  }

  return alert;
}
