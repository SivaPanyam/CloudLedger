import crypto from 'node:crypto';
import mongoose, { type Types } from 'mongoose';
import { supportsTransactions } from '../config/db.js';
import { logger } from '../config/logger.js';
import {
  EXPECTED_CSV_HEADERS,
  buildCsvTemplate,
  parseExpenseCsv,
} from '../domain/csv.js';
import {
  getIstMonthKey,
  isValidDateString,
  parseIstDateToUtc,
} from '../domain/dates.js';
import { parseRupeesToMinor } from '../domain/money.js';
import { CLOUD_PROVIDERS, type CloudProvider } from '../models/constants.js';
import { ExpenseModel } from '../models/expense.model.js';
import { ImportBatchModel } from '../models/importBatch.model.js';
import { ProjectModel } from '../models/project.model.js';
import type { CommitImportInput } from '../schemas/expense.schema.js';
import { AppError, badRequest, conflict, notFound } from '../utils/errors.js';
import { logActivity } from './activity.service.js';
import { recomputeAlertsForScope } from './alert.service.js';

const MAX_STAGED_ROWS = 5000;
const MAX_STORED_ERRORS = 200;
const MAX_PREVIEW_ROWS = 50;
const MAX_PREVIEW_ERRORS = 100;
const IMPORT_CHUNK_SIZE = 250;
const STAGING_TTL_MS = 30 * 60 * 1000;
const COMMIT_LEASE_MS = 60 * 60 * 1000;
const COMMITTED_RETENTION_MS = 24 * 60 * 60 * 1000;

const ALLOWED_PROVIDER_SET = new Set<string>(CLOUD_PROVIDERS);

export interface CandidateImportRow {
  rowNumber: number;
  date: string;
  provider: CloudProvider;
  projectId: string;
  projectName: string;
  category: string;
  description: string;
  amountMinor: number;
  currency: 'INR';
  incurredAt: string;
  billingMonth: string;
  dedupHash: string;
}

export interface StagedImportRow extends CandidateImportRow {
  isDuplicate: boolean;
  duplicateSource: 'csv' | 'db' | null;
}

export interface ImportRowError {
  rowNumber: number;
  field: string;
  message: string;
}

export interface ImportPreviewResult {
  batchId: string;
  filename: string;
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  errorRows: number;
  previewRows: StagedImportRow[];
  errors: ImportRowError[];
  expiresAt: Date;
}

export interface ImportCommitResult {
  batchId: string;
  status: 'committed';
  insertedCount: number;
  skippedDuplicates: number;
  affectedMonths: string[];
}

export function getImportTemplateCsv(): string {
  return buildCsvTemplate();
}

export function computeExpenseDedupHash(input: {
  ownerId: string;
  date: string;
  provider: string;
  projectId: string;
  category: string;
  description: string;
  amountMinor: number;
}): string {
  const payload = JSON.stringify([
    input.ownerId,
    input.date,
    input.provider,
    input.projectId,
    input.category,
    input.description,
    input.amountMinor,
  ]);
  return crypto.createHash('sha256').update(payload).digest('hex');
}

export async function previewExpenseCsvImport(
  ownerId: Types.ObjectId | string,
  file: Express.Multer.File,
): Promise<ImportPreviewResult> {
  const parsed = parseExpenseCsv(file.buffer);
  if (parsed.headerErrors.length > 0) {
    throw badRequest(
      parsed.headerErrors.join('; '),
      'INVALID_CSV_HEADER',
      { headerErrors: parsed.headerErrors },
    );
  }

  const ownerIdStr = String(ownerId);
  const projects = await ProjectModel.find({ ownerId })
    .select('_id name normalizedName status')
    .lean();

  const activeProjectsByNormalized = new Map<
    string,
    { id: string; name: string }
  >();
  const archivedProjectNames = new Set<string>();

  for (const project of projects) {
    const key = project.normalizedName.trim().toLowerCase();
    if (project.status === 'active') {
      activeProjectsByNormalized.set(key, {
        id: String(project._id),
        name: project.name,
      });
    } else {
      archivedProjectNames.add(key);
    }
  }

  const errors: ImportRowError[] = [];
  const candidateRows: CandidateImportRow[] = [];
  let errorRows = 0;

  const pushError = (rowNumber: number, field: string, message: string): void => {
    if (errors.length < MAX_STORED_ERRORS) {
      errors.push({ rowNumber, field, message });
    }
  };

  for (const row of parsed.rows) {
    let rowHasError = false;

    if (row.columnCount !== EXPECTED_CSV_HEADERS.length) {
      rowHasError = true;
      pushError(
        row.rowNumber,
        'row',
        `Expected ${EXPECTED_CSV_HEADERS.length} columns, found ${row.columnCount}`,
      );
    }

    let incurredAtDate: Date | null = null;
    if (!isValidDateString(row.date)) {
      rowHasError = true;
      pushError(row.rowNumber, 'date', `Invalid IST date "${row.date}" (expected YYYY-MM-DD)`);
    } else {
      incurredAtDate = parseIstDateToUtc(row.date);
    }

    const provider = row.provider.trim().toLowerCase();
    if (!ALLOWED_PROVIDER_SET.has(provider)) {
      rowHasError = true;
      pushError(
        row.rowNumber,
        'provider',
        `Unsupported provider "${row.provider}" (allowed: aws, azure, gcp, other)`,
      );
    }

    const normalizedProjectName = row.project.trim().toLowerCase();
    const matchedProject = activeProjectsByNormalized.get(normalizedProjectName);
    if (!matchedProject) {
      rowHasError = true;
      if (archivedProjectNames.has(normalizedProjectName)) {
        pushError(
          row.rowNumber,
          'project',
          `Project "${row.project}" is archived and cannot accept imported expenses`,
        );
      } else {
        pushError(
          row.rowNumber,
          'project',
          `Unknown active project "${row.project}"`,
        );
      }
    }

    const category = row.category.trim().toLowerCase();
    if (category.length === 0 || category.length > 64) {
      rowHasError = true;
      pushError(
        row.rowNumber,
        'category',
        'Category must be between 1 and 64 characters',
      );
    }

    const description = row.description.trim();
    if (description.length === 0 || description.length > 500) {
      rowHasError = true;
      pushError(
        row.rowNumber,
        'description',
        'Description must be between 1 and 500 characters',
      );
    }

    let amountMinor = 0;
    try {
      amountMinor = parseRupeesToMinor(row.amount);
      if (amountMinor <= 0) {
        rowHasError = true;
        pushError(row.rowNumber, 'amount', 'Amount must be greater than 0');
      }
    } catch {
      rowHasError = true;
      pushError(
        row.rowNumber,
        'amount',
        `Invalid INR amount "${row.amount}" (expected positive decimal up to 2 places)`,
      );
    }

    const currency = row.currency.trim().toUpperCase();
    if (currency !== 'INR') {
      rowHasError = true;
      pushError(
        row.rowNumber,
        'currency',
        `Unsupported currency "${row.currency}" (only INR is supported)`,
      );
    }

    if (rowHasError || !incurredAtDate || !matchedProject) {
      errorRows += 1;
      continue;
    }

    const billingMonth = getIstMonthKey(incurredAtDate);
    const dedupHash = computeExpenseDedupHash({
      ownerId: ownerIdStr,
      date: row.date,
      provider,
      projectId: matchedProject.id,
      category,
      description,
      amountMinor,
    });

    candidateRows.push({
      rowNumber: row.rowNumber,
      date: row.date,
      provider: provider as CloudProvider,
      projectId: matchedProject.id,
      projectName: matchedProject.name,
      category,
      description,
      amountMinor,
      currency: 'INR',
      incurredAt: incurredAtDate.toISOString(),
      billingMonth,
      dedupHash,
    });
  }

  const candidateHashes = [...new Set(candidateRows.map((r) => r.dedupHash))];
  const existingDbExpenses =
    candidateHashes.length > 0
      ? await ExpenseModel.find({
          ownerId,
          dedupHash: { $in: candidateHashes },
        })
          .select('dedupHash')
          .lean()
      : [];

  const existingDbHashSet = new Set<string>(
    existingDbExpenses
      .map((e) => e.dedupHash)
      .filter((h): h is string => typeof h === 'string' && h.length > 0),
  );
  const seenInCsv = new Set<string>();

  const stagedRows: StagedImportRow[] = [];
  let validRows = 0;
  let duplicateRows = 0;

  for (const row of candidateRows) {
    let isDuplicate = false;
    let duplicateSource: 'csv' | 'db' | null = null;

    if (existingDbHashSet.has(row.dedupHash)) {
      isDuplicate = true;
      duplicateSource = 'db';
      duplicateRows += 1;
    } else if (seenInCsv.has(row.dedupHash)) {
      isDuplicate = true;
      duplicateSource = 'csv';
      duplicateRows += 1;
    } else {
      seenInCsv.add(row.dedupHash);
      validRows += 1;
    }

    if (stagedRows.length < MAX_STAGED_ROWS) {
      stagedRows.push({
        ...row,
        isDuplicate,
        duplicateSource,
      });
    }
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + STAGING_TTL_MS);
  const fileSha256 = crypto
    .createHash('sha256')
    .update(file.buffer)
    .digest('hex');
  const filename = (file.originalname || 'import.csv').trim().slice(0, 255);

  const batch = await ImportBatchModel.create({
    ownerId,
    filename,
    status: 'pending',
    fileSha256,
    currency: 'INR',
    totalRows: parsed.rows.length,
    validRows,
    duplicateRows,
    errorRows,
    stagedRows: stagedRows as unknown as Record<string, unknown>[],
    errors: errors as unknown as Record<string, unknown>[],
    insertedCount: 0,
    expiresAt,
  });

  return {
    batchId: String(batch._id),
    filename: batch.filename,
    totalRows: batch.totalRows,
    validRows: batch.validRows,
    duplicateRows: batch.duplicateRows,
    errorRows: batch.errorRows,
    previewRows: stagedRows.slice(0, MAX_PREVIEW_ROWS),
    errors: errors.slice(0, MAX_PREVIEW_ERRORS),
    expiresAt: batch.expiresAt,
  };
}

function buildExpenseInsertDocs(
  ownerId: Types.ObjectId | string,
  batchId: Types.ObjectId,
  rows: StagedImportRow[],
) {
  return rows.map((row) => ({
    ownerId,
    projectId: row.projectId,
    resourceId: null,
    provider: row.provider,
    category: row.category,
    description: row.description,
    amountMinor: row.amountMinor,
    currency: 'INR' as const,
    incurredAt: new Date(row.incurredAt),
    billingMonth: row.billingMonth,
    source: 'csv' as const,
    importBatchId: batchId,
    dedupHash: row.dedupHash,
  }));
}

async function insertExpensesChunked(
  docs: ReturnType<typeof buildExpenseInsertDocs>,
  session?: mongoose.ClientSession,
): Promise<void> {
  for (let i = 0; i < docs.length; i += IMPORT_CHUNK_SIZE) {
    const chunk = docs.slice(i, i + IMPORT_CHUNK_SIZE);
    await ExpenseModel.insertMany(
      chunk,
      session ? { session, ordered: true } : { ordered: true },
    );
  }
}

async function assertProjectsActiveAtCommit(
  ownerId: Types.ObjectId | string,
  projectIds: string[],
  session?: mongoose.ClientSession,
): Promise<void> {
  if (projectIds.length === 0) return;
  const query = ProjectModel.countDocuments({
    _id: { $in: projectIds },
    ownerId,
    status: 'active',
  });
  if (session) {
    query.session(session);
  }
  const activeCount = await query;
  if (activeCount !== projectIds.length) {
    throw conflict(
      'One or more target projects were archived or deleted since preview',
      'PROJECT_ARCHIVED',
    );
  }
}

async function filterExistingDbDuplicatesAtCommit(
  ownerId: Types.ObjectId | string,
  rows: StagedImportRow[],
  skipDuplicates: boolean,
  session?: mongoose.ClientSession,
): Promise<StagedImportRow[]> {
  if (!skipDuplicates || rows.length === 0) {
    return rows;
  }
  const candidateHashes = [...new Set(rows.map((r) => r.dedupHash))];
  const existingQuery = ExpenseModel.find({
    ownerId,
    dedupHash: { $in: candidateHashes },
  }).select('dedupHash');
  if (session) {
    existingQuery.session(session);
  }
  const existingExpenses = await existingQuery.lean();
  const existingHashSet = new Set(
    existingExpenses
      .map((e) => e.dedupHash)
      .filter((h): h is string => typeof h === 'string' && h.length > 0),
  );
  if (existingHashSet.size === 0) {
    return rows;
  }
  return rows.filter((r) => !existingHashSet.has(r.dedupHash));
}

export async function commitExpenseCsvImport(
  ownerId: Types.ObjectId | string,
  input: CommitImportInput,
): Promise<ImportCommitResult> {
  const existingBatch = await ImportBatchModel.findOne({
    _id: input.batchId,
    ownerId,
  });
  if (!existingBatch) {
    throw notFound('Import batch not found', 'IMPORT_BATCH_NOT_FOUND');
  }

  if (existingBatch.status === 'committed') {
    throw conflict(
      'Import batch has already been committed',
      'IMPORT_BATCH_ALREADY_COMMITTED',
    );
  }
  if (existingBatch.status === 'committing') {
    throw conflict(
      'Import batch commit is already in progress',
      'IMPORT_BATCH_IN_PROGRESS',
    );
  }
  if (existingBatch.status === 'failed') {
    throw conflict(
      'Import batch failed previously; please re-upload CSV',
      'IMPORT_BATCH_FAILED',
    );
  }
  if (existingBatch.expiresAt.getTime() <= Date.now()) {
    throw new AppError(
      410,
      'IMPORT_BATCH_EXPIRED',
      'Import preview batch has expired; please re-upload CSV',
    );
  }

  const allStaged = existingBatch.stagedRows as unknown as StagedImportRow[];
  const candidateRowsToInsert = input.skipDuplicates
    ? allStaged.filter((row) => !row.isDuplicate)
    : allStaged;
  const candidateProjectIds = [
    ...new Set(candidateRowsToInsert.map((r) => r.projectId)),
  ];

  const now = new Date();
  const commitLeaseExpiresAt = new Date(now.getTime() + COMMIT_LEASE_MS);
  let committedRows: StagedImportRow[] = candidateRowsToInsert;

  if (supportsTransactions()) {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const claimed = await ImportBatchModel.findOneAndUpdate(
          {
            _id: input.batchId,
            ownerId,
            status: 'pending',
            expiresAt: { $gt: now },
          },
          {
            $set: {
              status: 'committing',
              commitStartedAt: now,
              expiresAt: commitLeaseExpiresAt,
            },
          },
          { returnDocument: 'after', session },
        );

        if (!claimed) {
          throw conflict(
            'Import batch is no longer pending commit',
            'IMPORT_BATCH_CONFLICT',
          );
        }

        await assertProjectsActiveAtCommit(ownerId, candidateProjectIds, session);
        committedRows = await filterExistingDbDuplicatesAtCommit(
          ownerId,
          candidateRowsToInsert,
          input.skipDuplicates,
          session,
        );
        const docs = buildExpenseInsertDocs(
          ownerId,
          existingBatch._id,
          committedRows,
        );

        if (docs.length > 0) {
          await insertExpensesChunked(docs, session);
        }

        const committedAt = new Date();
        claimed.status = 'committed';
        claimed.insertedCount = docs.length;
        claimed.stagedRows = [];
        claimed.committedAt = committedAt;
        claimed.expiresAt = new Date(committedAt.getTime() + COMMITTED_RETENTION_MS);
        await claimed.save({ session });
      });
    } finally {
      await session.endSession();
    }
  } else {
    const claimed = await ImportBatchModel.findOneAndUpdate(
      {
        _id: input.batchId,
        ownerId,
        status: 'pending',
        expiresAt: { $gt: now },
      },
      {
        $set: {
          status: 'committing',
          commitStartedAt: now,
          expiresAt: commitLeaseExpiresAt,
        },
      },
      { returnDocument: 'after' },
    );

    if (!claimed) {
      throw conflict(
        'Import batch is no longer pending commit',
        'IMPORT_BATCH_CONFLICT',
      );
    }

    try {
      await assertProjectsActiveAtCommit(ownerId, candidateProjectIds);
      committedRows = await filterExistingDbDuplicatesAtCommit(
        ownerId,
        candidateRowsToInsert,
        input.skipDuplicates,
      );
      const docs = buildExpenseInsertDocs(
        ownerId,
        existingBatch._id,
        committedRows,
      );

      if (docs.length > 0) {
        await insertExpensesChunked(docs);
      }

      const committedAt = new Date();
      await ImportBatchModel.updateOne(
        { _id: claimed._id, ownerId },
        {
          $set: {
            status: 'committed',
            insertedCount: docs.length,
            stagedRows: [],
            committedAt,
            expiresAt: new Date(committedAt.getTime() + COMMITTED_RETENTION_MS),
          },
        },
      );
    } catch (err) {
      await ExpenseModel.deleteMany({ ownerId, importBatchId: claimed._id });
      const reason =
        err instanceof Error ? err.message.slice(0, 1000) : 'Unknown commit error';
      await ImportBatchModel.updateOne(
        { _id: claimed._id, ownerId },
        {
          $set: {
            status: 'failed',
            failureReason: reason,
          },
        },
      );
      throw err;
    }
  }

  const insertedCount = committedRows.length;
  const skippedDuplicates = allStaged.length - insertedCount;
  const committedProjectIds = [...new Set(committedRows.map((r) => r.projectId))];
  const affectedMonths = [...new Set(committedRows.map((r) => r.billingMonth))].sort();

  if (affectedMonths.length > 0) {
    try {
      await recomputeAlertsForScope(ownerId, affectedMonths, committedProjectIds);
    } catch (err) {
      logger.warn(
        { err, batchId: String(existingBatch._id), ownerId: String(ownerId) },
        'Failed to recompute alerts after CSV import commit',
      );
    }
  }

  try {
    await logActivity({
      ownerId,
      action: 'expense.csv_imported',
      entityType: 'import_batch',
      entityId: existingBatch._id,
      description: `Imported ${insertedCount} expense(s) from "${existingBatch.filename}"`,
      metadata: {
        batchId: String(existingBatch._id),
        filename: existingBatch.filename,
        insertedCount,
        skippedDuplicates,
        affectedMonths,
      },
    });
  } catch (err) {
    logger.warn(
      { err, batchId: String(existingBatch._id), ownerId: String(ownerId) },
      'Failed to log activity after CSV import commit',
    );
  }

  return {
    batchId: String(existingBatch._id),
    status: 'committed',
    insertedCount,
    skippedDuplicates,
    affectedMonths,
  };
}
