import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import { useState, type ChangeEvent, type DragEvent } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader } from '../components/ui/Card';
import { CurrencyDisplay } from '../components/ui/CurrencyDisplay';
import { PageHeader } from '../components/ui/PageHeader';
import { ProviderBadge } from '../components/ui/ProviderBadge';
import { ApiError, apiDownloadFile, apiPost, apiUpload } from '../lib/api';
import { formatIstDateTime } from '../lib/dates';
import { queryKeys } from '../lib/queryKeys';
import type { ImportCommitResult, ImportPreviewResult } from '../lib/types';

export function CsvImportPage() {
  const queryClient = useQueryClient();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [preview, setPreview] = useState<ImportPreviewResult | null>(null);
  const [commitResult, setCommitResult] = useState<ImportCommitResult | null>(null);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const previewMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      return apiUpload<ImportPreviewResult>('/expenses/import/preview', formData);
    },
    onSuccess: (data) => {
      setPreview(data);
      setCommitResult(null);
      setUploadError(null);
      toast.success(`Staged ${data.totalRows} row(s) for review`);
    },
    onError: (err) => {
      const msg =
        err instanceof ApiError ? err.message : 'Failed to parse CSV file.';
      setUploadError(msg);
      toast.error(msg);
    },
  });

  const commitMutation = useMutation({
    mutationFn: async () => {
      if (!preview) throw new Error('No preview batch');
      return apiPost<ImportCommitResult>('/expenses/import/commit', {
        batchId: preview.batchId,
        skipDuplicates,
      });
    },
    onSuccess: (result) => {
      setCommitResult(result);
      toast.success(`Imported ${result.insertedCount} expense(s)`);
      void queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.budgets.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.alerts.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.analytics.all });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Import commit failed');
    },
  });

  const handleFileChosen = (file: File | undefined | null) => {
    if (!file) return;
    setSelectedFile(file);
    setUploadError(null);
    previewMutation.mutate(file);
  };

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    handleFileChosen(e.target.files?.[0]);
  };

  const handleDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setDragActive(false);
    handleFileChosen(e.dataTransfer.files?.[0]);
  };

  const handleDownloadTemplate = async () => {
    setDownloadingTemplate(true);
    try {
      await apiDownloadFile(
        '/expenses/import/template',
        'cloudledger-expenses-template.csv',
      );
      toast.success('CSV template downloaded');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to download template');
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const insertableCount = preview
    ? skipDuplicates
      ? preview.validRows
      : preview.validRows + preview.duplicateRows
    : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="CSV Expense Import"
        description="Stage, validate, and deduplicate INR cloud billing CSVs before committing to the ledger."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              loading={downloadingTemplate}
              leftIcon={<Download className="h-3.5 w-3.5" />}
              onClick={() => void handleDownloadTemplate()}
            >
              Download Template
            </Button>
            <Link to="/expenses">
              <Button variant="outline" size="sm" leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}>
                Back to Expenses
              </Button>
            </Link>
          </>
        }
      />

      {/* Upload Dropzone */}
      <Card>
        <CardHeader
          title="1. Upload CSV File"
          subtitle="Expected headers: date, provider, project, category, description, amount, currency (max 2 MB, 5,000 rows)"
        />
        <CardContent>
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors cursor-pointer ${
              dragActive
                ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/30'
                : 'border-slate-300 bg-slate-50/60 hover:border-indigo-400 dark:border-slate-700 dark:bg-slate-900/50'
            }`}
          >
            <Upload className="mb-3 h-7 w-7 text-indigo-600 dark:text-indigo-400" />
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              {previewMutation.isPending
                ? 'Parsing and validating CSV...'
                : selectedFile
                  ? `Selected: ${selectedFile.name}`
                  : 'Drop your CSV file here or click to browse'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Project names must match an active project in your workspace.
            </p>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleInputChange}
              className="sr-only"
            />
          </label>

          {uploadError && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{uploadError}</span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Preview Stage */}
      {preview && !commitResult && (
        <Card>
          <CardHeader
            title={`2. Review Staged Batch (${preview.filename})`}
            subtitle={`Batch expires ${formatIstDateTime(preview.expiresAt)}`}
            action={
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={skipDuplicates}
                    onChange={(e) => setSkipDuplicates(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  Skip duplicates ({preview.duplicateRows})
                </label>
                <Button
                  disabled={insertableCount === 0}
                  loading={commitMutation.isPending}
                  onClick={() => commitMutation.mutate()}
                >
                  Commit {insertableCount} Row(s)
                </Button>
              </div>
            }
          />
          <CardContent className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <p className="text-xs text-slate-500">Total Rows</p>
                <p className="mt-1 text-lg font-bold tabular-nums">{preview.totalRows}</p>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/20">
                <p className="text-xs text-emerald-700 dark:text-emerald-400">Valid New</p>
                <p className="mt-1 text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {preview.validRows}
                </p>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3 dark:border-amber-900/60 dark:bg-amber-950/20">
                <p className="text-xs text-amber-700 dark:text-amber-400">Duplicates</p>
                <p className="mt-1 text-lg font-bold tabular-nums text-amber-700 dark:text-amber-400">
                  {preview.duplicateRows}
                </p>
              </div>
              <div className="rounded-lg border border-rose-200 bg-rose-50/50 p-3 dark:border-rose-900/60 dark:bg-rose-950/20">
                <p className="text-xs text-rose-700 dark:text-rose-400">Invalid Rows</p>
                <p className="mt-1 text-lg font-bold tabular-nums text-rose-700 dark:text-rose-400">
                  {preview.errorRows}
                </p>
              </div>
            </div>

            {preview.errors.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                  Row Validation Errors ({preview.errors.length})
                </h4>
                <div className="max-h-48 overflow-y-auto rounded-lg border border-rose-200 bg-rose-50/40 p-3 text-xs dark:border-rose-900/60 dark:bg-rose-950/20">
                  <ul className="space-y-1">
                    {preview.errors.map((err, idx) => (
                      <li key={idx} className="text-rose-700 dark:text-rose-300">
                        <span className="font-semibold">Row {err.rowNumber}</span> ({err.field}):{' '}
                        {err.message}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {preview.previewRows.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Staged Preview (showing up to 50 rows)
                </h4>
                <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                  <table className="min-w-full divide-y divide-slate-200 text-xs dark:divide-slate-800">
                    <thead className="bg-slate-50 dark:bg-slate-900">
                      <tr className="text-left text-slate-500 dark:text-slate-400">
                        <th className="px-3 py-2 font-semibold">Row</th>
                        <th className="px-3 py-2 font-semibold">Status</th>
                        <th className="px-3 py-2 font-semibold">Date</th>
                        <th className="px-3 py-2 font-semibold">Provider</th>
                        <th className="px-3 py-2 font-semibold">Project</th>
                        <th className="px-3 py-2 font-semibold">Description</th>
                        <th className="px-3 py-2 text-right font-semibold">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {preview.previewRows.map((row) => (
                        <tr key={row.rowNumber}>
                          <td className="px-3 py-2 tabular-nums text-slate-500">
                            {row.rowNumber}
                          </td>
                          <td className="px-3 py-2">
                            {row.isDuplicate ? (
                              <Badge tone="amber">
                                Duplicate ({row.duplicateSource})
                              </Badge>
                            ) : (
                              <Badge tone="emerald">Valid</Badge>
                            )}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">{row.date}</td>
                          <td className="px-3 py-2">
                            <ProviderBadge provider={row.provider} />
                          </td>
                          <td className="px-3 py-2">{row.projectName}</td>
                          <td className="px-3 py-2 max-w-xs truncate">
                            {row.description}
                          </td>
                          <td className="px-3 py-2 text-right font-medium">
                            <CurrencyDisplay minor={row.amountMinor} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Commit Result */}
      {commitResult && (
        <Card>
          <CardContent className="flex flex-col items-center py-10 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Import Committed Successfully
            </h3>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Inserted <strong className="tabular-nums">{commitResult.insertedCount}</strong>{' '}
              new expense(s) and skipped{' '}
              <strong className="tabular-nums">{commitResult.skippedDuplicates}</strong>{' '}
              duplicate(s).
            </p>
            {commitResult.affectedMonths.length > 0 && (
              <p className="mt-1 text-xs text-slate-500">
                Affected billing months: {commitResult.affectedMonths.join(', ')} (budget alerts recalculated)
              </p>
            )}
            <div className="mt-6 flex items-center gap-3">
              <Link to="/expenses">
                <Button leftIcon={<FileSpreadsheet className="h-4 w-4" />}>
                  View Expense Ledger
                </Button>
              </Link>
              <Button
                variant="outline"
                onClick={() => {
                  setPreview(null);
                  setCommitResult(null);
                  setSelectedFile(null);
                }}
              >
                Import Another CSV
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
