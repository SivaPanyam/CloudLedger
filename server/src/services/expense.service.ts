import mongoose, { type Types } from 'mongoose';
import { buildExpensesCsv } from '../domain/csv.js';
import { getIstDateKey, getIstMonthKey } from '../domain/dates.js';
import { CloudResourceModel } from '../models/cloudResource.model.js';
import { ExpenseModel, type ExpenseDocument } from '../models/expense.model.js';
import { ProjectModel } from '../models/project.model.js';
import type {
  CreateExpenseInput,
  ExpenseSummaryQuery,
  ExportExpensesQuery,
  ListExpensesQuery,
  UpdateExpenseInput,
} from '../schemas/expense.schema.js';
import { badRequest, notFound } from '../utils/errors.js';
import { escapeRegex } from '../utils/regex.js';
import { buildPaginationMeta, type PaginationMeta } from '../utils/response.js';
import { logActivity } from './activity.service.js';
import { recomputeAlertsForScope } from './alert.service.js';
import { assertProjectExistsAndActive } from './project.service.js';

const MAX_EXPORT_ROWS = 50_000;

function formatMinorToRupeeString(minor: number): string {
  const big = BigInt(minor);
  const whole = big / 100n;
  const paise = (big % 100n).toString().padStart(2, '0');
  return `${whole.toString()}.${paise}`;
}

async function assertResourceBelongsToProject(
  ownerId: Types.ObjectId | string,
  resourceId: string,
  projectId: string,
): Promise<void> {
  const resource = await CloudResourceModel.findOne({ _id: resourceId, ownerId }).lean();
  if (!resource) {
    throw notFound('Referenced cloud resource not found', 'RESOURCE_NOT_FOUND');
  }
  if (String(resource.projectId) !== projectId) {
    throw badRequest(
      'Referenced cloud resource does not belong to the specified project',
      'RESOURCE_PROJECT_MISMATCH',
    );
  }
}

function buildExpenseFilter(
  ownerId: Types.ObjectId | string,
  query: Partial<ListExpensesQuery>,
): Record<string, unknown> {
  const filter: Record<string, unknown> = { ownerId };
  if (query.month) {
    filter.billingMonth = query.month;
  }
  if (query.projectId) {
    filter.projectId = query.projectId;
  }
  if (query.resourceId) {
    filter.resourceId = query.resourceId;
  }
  if (query.provider) {
    filter.provider = query.provider;
  }
  if (query.category && query.category.length > 0) {
    filter.category = query.category;
  }
  if (query.source) {
    filter.source = query.source;
  }
  if (query.search && query.search.length > 0) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ description: rx }, { category: rx }];
  }
  return filter;
}

export async function createExpense(
  ownerId: Types.ObjectId | string,
  input: CreateExpenseInput,
): Promise<ExpenseDocument> {
  await assertProjectExistsAndActive(ownerId, input.projectId);

  if (input.resourceId) {
    await assertResourceBelongsToProject(ownerId, input.resourceId, input.projectId);
  }

  const billingMonth = getIstMonthKey(input.incurredAt);

  const expense = await ExpenseModel.create({
    ownerId,
    projectId: input.projectId,
    resourceId: input.resourceId ?? null,
    provider: input.provider,
    category: input.category,
    description: input.description,
    amountMinor: input.amountMinor,
    currency: 'INR',
    incurredAt: input.incurredAt,
    billingMonth,
    source: 'manual',
    importBatchId: null,
    dedupHash: null,
  });

  await recomputeAlertsForScope(ownerId, [billingMonth], [input.projectId]);

  await logActivity({
    ownerId,
    action: 'expense.created',
    entityType: 'expense',
    entityId: expense._id,
    description: `Recorded ${expense.provider.toUpperCase()} expense "${expense.description}"`,
    metadata: {
      billingMonth,
      amountMinor: expense.amountMinor,
      projectId: input.projectId,
    },
  });

  return expense;
}

export async function listExpenses(
  ownerId: Types.ObjectId | string,
  query: ListExpensesQuery,
): Promise<{ items: ExpenseDocument[]; meta: PaginationMeta }> {
  const filter = buildExpenseFilter(ownerId, query);
  const dir = query.sortOrder === 'asc' ? 1 : -1;
  const sort: Record<string, 1 | -1> = { [query.sortBy]: dir, _id: -1 };

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    ExpenseModel.find(filter).sort(sort).skip(skip).limit(query.limit).lean(),
    ExpenseModel.countDocuments(filter),
  ]);

  return {
    items: items as unknown as ExpenseDocument[],
    meta: buildPaginationMeta(query.page, query.limit, total),
  };
}

export async function getExpenseById(
  ownerId: Types.ObjectId | string,
  expenseId: string,
): Promise<ExpenseDocument> {
  const expense = await ExpenseModel.findOne({ _id: expenseId, ownerId }).lean();
  if (!expense) {
    throw notFound('Expense not found', 'EXPENSE_NOT_FOUND');
  }
  return expense as unknown as ExpenseDocument;
}

export async function updateExpense(
  ownerId: Types.ObjectId | string,
  expenseId: string,
  input: UpdateExpenseInput,
): Promise<ExpenseDocument> {
  const expense = await ExpenseModel.findOne({ _id: expenseId, ownerId });
  if (!expense) {
    throw notFound('Expense not found', 'EXPENSE_NOT_FOUND');
  }

  const oldMonth = expense.billingMonth;
  const oldProjectId = String(expense.projectId);

  const effectiveProjectId = input.projectId ?? oldProjectId;
  if (input.projectId !== undefined && input.projectId !== oldProjectId) {
    await assertProjectExistsAndActive(ownerId, input.projectId);
    expense.projectId = input.projectId as unknown as Types.ObjectId;
  }

  const effectiveResourceId =
    input.resourceId !== undefined
      ? input.resourceId
      : expense.resourceId
        ? String(expense.resourceId)
        : null;

  if (effectiveResourceId) {
    await assertResourceBelongsToProject(ownerId, effectiveResourceId, effectiveProjectId);
  }

  if (input.resourceId !== undefined) {
    expense.resourceId = input.resourceId
      ? (input.resourceId as unknown as Types.ObjectId)
      : null;
  }
  if (input.provider !== undefined) expense.provider = input.provider;
  if (input.category !== undefined) expense.category = input.category;
  if (input.description !== undefined) expense.description = input.description;
  if (input.amountMinor !== undefined) expense.amountMinor = input.amountMinor;
  if (input.incurredAt !== undefined) {
    expense.incurredAt = input.incurredAt;
    expense.billingMonth = getIstMonthKey(input.incurredAt);
  }

  await expense.save();

  const newMonth = expense.billingMonth;
  const newProjectId = String(expense.projectId);
  await recomputeAlertsForScope(
    ownerId,
    [oldMonth, newMonth],
    [oldProjectId, newProjectId],
  );

  await logActivity({
    ownerId,
    action: 'expense.updated',
    entityType: 'expense',
    entityId: expense._id,
    description: `Updated expense "${expense.description}"`,
    metadata: { updatedFields: Object.keys(input) },
  });

  return expense;
}

export async function deleteExpense(
  ownerId: Types.ObjectId | string,
  expenseId: string,
): Promise<{ deletedId: string }> {
  const expense = await ExpenseModel.findOneAndDelete({ _id: expenseId, ownerId });
  if (!expense) {
    throw notFound('Expense not found', 'EXPENSE_NOT_FOUND');
  }

  await recomputeAlertsForScope(
    ownerId,
    [expense.billingMonth],
    [String(expense.projectId)],
  );

  await logActivity({
    ownerId,
    action: 'expense.deleted',
    entityType: 'expense',
    entityId: expense._id,
    description: `Deleted expense "${expense.description}"`,
    metadata: {
      billingMonth: expense.billingMonth,
      amountMinor: expense.amountMinor,
    },
  });

  return { deletedId: String(expense._id) };
}

export async function getExpenseSummary(
  ownerId: Types.ObjectId | string,
  query: ExpenseSummaryQuery,
) {
  const month = query.month ?? getIstMonthKey(new Date());
  const ownerObjectId =
    typeof ownerId === 'string' ? new mongoose.Types.ObjectId(ownerId) : ownerId;

  const match: Record<string, unknown> = {
    ownerId: ownerObjectId,
    billingMonth: month,
  };
  if (query.projectId) {
    match.projectId = new mongoose.Types.ObjectId(query.projectId);
  }
  if (query.provider) {
    match.provider = query.provider;
  }

  const [facetResult] = await ExpenseModel.aggregate<{
    totals: Array<{ totalMinor: number; count: number }>;
    byProvider: Array<{ _id: string; totalMinor: number; count: number }>;
    byCategory: Array<{ _id: string; totalMinor: number; count: number }>;
    byProject: Array<{ _id: Types.ObjectId; totalMinor: number; count: number }>;
  }>([
    { $match: match },
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              totalMinor: { $sum: '$amountMinor' },
              count: { $sum: 1 },
            },
          },
        ],
        byProvider: [
          {
            $group: {
              _id: '$provider',
              totalMinor: { $sum: '$amountMinor' },
              count: { $sum: 1 },
            },
          },
          { $sort: { totalMinor: -1 } },
        ],
        byCategory: [
          {
            $group: {
              _id: '$category',
              totalMinor: { $sum: '$amountMinor' },
              count: { $sum: 1 },
            },
          },
          { $sort: { totalMinor: -1 } },
        ],
        byProject: [
          {
            $group: {
              _id: '$projectId',
              totalMinor: { $sum: '$amountMinor' },
              count: { $sum: 1 },
            },
          },
          { $sort: { totalMinor: -1 } },
        ],
      },
    },
  ]);

  const projectIds = (facetResult?.byProject ?? []).map((p) => p._id);
  const projects =
    projectIds.length > 0
      ? await ProjectModel.find({ _id: { $in: projectIds }, ownerId })
          .select('_id name')
          .lean()
      : [];
  const projectNameMap = new Map(projects.map((p) => [String(p._id), p.name]));

  return {
    month,
    currency: 'INR' as const,
    totalMinor: facetResult?.totals[0]?.totalMinor ?? 0,
    count: facetResult?.totals[0]?.count ?? 0,
    byProvider: (facetResult?.byProvider ?? []).map((row) => ({
      provider: row._id,
      totalMinor: row.totalMinor,
      count: row.count,
    })),
    byCategory: (facetResult?.byCategory ?? []).map((row) => ({
      category: row._id,
      totalMinor: row.totalMinor,
      count: row.count,
    })),
    byProject: (facetResult?.byProject ?? []).map((row) => ({
      projectId: String(row._id),
      projectName: projectNameMap.get(String(row._id)) ?? 'Unknown Project',
      totalMinor: row.totalMinor,
      count: row.count,
    })),
  };
}

export async function exportExpensesCsv(
  ownerId: Types.ObjectId | string,
  query: ExportExpensesQuery,
): Promise<{ csv: string; rowCount: number; truncated: boolean }> {
  const filter = buildExpenseFilter(ownerId, query);

  const expenses = await ExpenseModel.find(filter)
    .sort({ incurredAt: -1, _id: -1 })
    .limit(MAX_EXPORT_ROWS + 1)
    .lean();

  const truncated = expenses.length > MAX_EXPORT_ROWS;
  const rowsToExport = truncated ? expenses.slice(0, MAX_EXPORT_ROWS) : expenses;

  const projectIds = [...new Set(rowsToExport.map((e) => String(e.projectId)))];
  const projects =
    projectIds.length > 0
      ? await ProjectModel.find({ _id: { $in: projectIds }, ownerId })
          .select('_id name')
          .lean()
      : [];
  const projectNameMap = new Map(projects.map((p) => [String(p._id), p.name]));

  const csvRows = rowsToExport.map((expense) => ({
    date: getIstDateKey(new Date(expense.incurredAt)),
    provider: expense.provider,
    project: projectNameMap.get(String(expense.projectId)) ?? String(expense.projectId),
    category: expense.category,
    description: expense.description,
    amount: formatMinorToRupeeString(expense.amountMinor),
    currency: expense.currency,
  }));

  return {
    csv: buildExpensesCsv(csvRows),
    rowCount: csvRows.length,
    truncated,
  };
}
