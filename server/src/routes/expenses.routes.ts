import { Router } from 'express';
import multer from 'multer';
import { MAX_CSV_BYTES } from '../domain/csv.js';
import { requireAuth } from '../middleware/auth.js';
import { verifyCsrf } from '../middleware/csrf.js';
import { importLimiter } from '../middleware/rateLimit.js';
import {
  validateBody,
  validateParams,
  validateQuery,
} from '../middleware/validate.js';
import { idParamSchema } from '../schemas/common.schema.js';
import {
  commitImportSchema,
  createExpenseSchema,
  expenseSummaryQuerySchema,
  exportExpensesQuerySchema,
  listExpensesQuerySchema,
  updateExpenseSchema,
  type CommitImportInput,
  type ExpenseSummaryQuery,
  type ExportExpensesQuery,
  type ListExpensesQuery,
} from '../schemas/expense.schema.js';
import {
  createExpense,
  deleteExpense,
  exportExpensesCsv,
  getExpenseById,
  getExpenseSummary,
  listExpenses,
  updateExpense,
} from '../services/expense.service.js';
import {
  commitExpenseCsvImport,
  getImportTemplateCsv,
  previewExpenseCsvImport,
} from '../services/import.service.js';
import { badRequest } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

const uploadCsv = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_CSV_BYTES,
    files: 1,
  },
});

export const expensesRouter = Router();

expensesRouter.use(requireAuth);

// Must be mounted before /:id
expensesRouter.get('/import/template', (_req, res) => {
  const csv = getImportTemplateCsv();
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="cloudledger-expenses-template.csv"',
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.status(200).send(csv);
});

expensesRouter.post(
  '/import/preview',
  verifyCsrf,
  importLimiter,
  uploadCsv.single('file'),
  async (req, res) => {
    if (!req.file) {
      throw badRequest(
        'CSV file upload is required (multipart field "file")',
        'FILE_REQUIRED',
      );
    }
    const preview = await previewExpenseCsvImport(req.user!.id, req.file);
    sendSuccess(res, preview, 200);
  },
);

expensesRouter.post(
  '/import/commit',
  verifyCsrf,
  importLimiter,
  validateBody(commitImportSchema),
  async (req, res) => {
    const body = req.body as CommitImportInput;
    const result = await commitExpenseCsvImport(req.user!.id, body);
    sendSuccess(res, result, 200);
  },
);

expensesRouter.get('/summary', validateQuery(expenseSummaryQuerySchema), async (req, res) => {
  const query = res.locals.query as ExpenseSummaryQuery;
  const summary = await getExpenseSummary(req.user!.id, query);
  sendSuccess(res, summary);
});

expensesRouter.get('/export', validateQuery(exportExpensesQuerySchema), async (req, res) => {
  const query = res.locals.query as ExportExpensesQuery;
  const { csv, rowCount, truncated } = await exportExpensesCsv(req.user!.id, query);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="cloudledger-expenses.csv"');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Export-Row-Count', String(rowCount));
  res.setHeader('X-Export-Truncated', String(truncated));
  res.status(200).send(csv);
});

expensesRouter.get('/', validateQuery(listExpensesQuerySchema), async (req, res) => {
  const query = res.locals.query as ListExpensesQuery;
  const { items, meta } = await listExpenses(req.user!.id, query);
  sendSuccess(res, items, 200, meta);
});

expensesRouter.post(
  '/',
  verifyCsrf,
  validateBody(createExpenseSchema),
  async (req, res) => {
    const expense = await createExpense(req.user!.id, req.body);
    sendSuccess(res, expense, 201);
  },
);

expensesRouter.get('/:id', validateParams(idParamSchema), async (req, res) => {
  const { id } = res.locals.params as { id: string };
  const expense = await getExpenseById(req.user!.id, id);
  sendSuccess(res, expense);
});

expensesRouter.patch(
  '/:id',
  verifyCsrf,
  validateParams(idParamSchema),
  validateBody(updateExpenseSchema),
  async (req, res) => {
    const { id } = res.locals.params as { id: string };
    const expense = await updateExpense(req.user!.id, id, req.body);
    sendSuccess(res, expense);
  },
);

expensesRouter.delete(
  '/:id',
  verifyCsrf,
  validateParams(idParamSchema),
  async (req, res) => {
    const { id } = res.locals.params as { id: string };
    const result = await deleteExpense(req.user!.id, id);
    sendSuccess(res, result);
  },
);
