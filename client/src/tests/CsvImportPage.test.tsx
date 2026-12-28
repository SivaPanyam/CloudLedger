import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as apiModule from '../lib/api';
import type { ImportCommitResult, ImportPreviewResult } from '../lib/types';
import { CsvImportPage } from '../pages/CsvImportPage';
import { renderWithProviders } from './testUtils';

vi.mock('../lib/api', async () => {
  const actual = await vi.importActual<typeof import('../lib/api')>('../lib/api');
  return {
    ...actual,
    apiUpload: vi.fn(),
    apiPost: vi.fn(),
    apiDownloadFile: vi.fn(),
  };
});

const mockedApiUpload = vi.mocked(apiModule.apiUpload);
const mockedApiPost = vi.mocked(apiModule.apiPost);
const mockedApiDownloadFile = vi.mocked(apiModule.apiDownloadFile);

const PREVIEW_FIXTURE: ImportPreviewResult = {
  batchId: 'batch-123',
  filename: 'march-billing.csv',
  totalRows: 4,
  validRows: 2,
  duplicateRows: 1,
  errorRows: 1,
  expiresAt: '2026-03-31T12:00:00.000Z',
  previewRows: [
    {
      rowNumber: 2,
      date: '2026-03-01',
      provider: 'aws',
      projectId: 'proj-1',
      projectName: 'Core Platform',
      category: 'compute',
      description: 'EC2 m6i.large compute',
      amountMinor: 450_000,
      currency: 'INR',
      incurredAt: '2026-02-28T18:30:00.000Z',
      billingMonth: '2026-03',
      dedupHash: 'hash-1',
      isDuplicate: false,
      duplicateSource: null,
    },
    {
      rowNumber: 3,
      date: '2026-03-02',
      provider: 'gcp',
      projectId: 'proj-1',
      projectName: 'Core Platform',
      category: 'storage',
      description: 'Cloud Storage bucket',
      amountMinor: 120_000,
      currency: 'INR',
      incurredAt: '2026-03-01T18:30:00.000Z',
      billingMonth: '2026-03',
      dedupHash: 'hash-2',
      isDuplicate: false,
      duplicateSource: null,
    },
    {
      rowNumber: 4,
      date: '2026-03-01',
      provider: 'aws',
      projectId: 'proj-1',
      projectName: 'Core Platform',
      category: 'compute',
      description: 'Duplicate row',
      amountMinor: 450_000,
      currency: 'INR',
      incurredAt: '2026-02-28T18:30:00.000Z',
      billingMonth: '2026-03',
      dedupHash: 'hash-1',
      isDuplicate: true,
      duplicateSource: 'csv',
    },
  ],
  errors: [
    {
      rowNumber: 5,
      field: 'amount',
      message: 'Invalid INR amount "10.999" (expected positive decimal up to 2 places)',
    },
  ],
};

const COMMIT_FIXTURE: ImportCommitResult = {
  batchId: 'batch-123',
  status: 'committed',
  insertedCount: 2,
  skippedDuplicates: 1,
  affectedMonths: ['2026-03'],
};

describe('CsvImportPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders upload dropzone and template download controls', async () => {
    const user = userEvent.setup();
    mockedApiDownloadFile.mockResolvedValueOnce(undefined);

    renderWithProviders(<CsvImportPage />);

    expect(
      screen.getByRole('heading', { name: /csv expense import/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/drop your csv file here or click to browse/i),
    ).toBeInTheDocument();

    const downloadBtn = screen.getByRole('button', { name: /download template/i });
    await user.click(downloadBtn);

    expect(mockedApiDownloadFile).toHaveBeenCalledWith(
      '/expenses/import/template',
      'cloudledger-expenses-template.csv',
    );
  });

  it('previews CSV validation errors & valid rows and commits valid batch', async () => {
    const user = userEvent.setup();
    mockedApiUpload.mockResolvedValueOnce(PREVIEW_FIXTURE);
    mockedApiPost.mockResolvedValueOnce(COMMIT_FIXTURE);

    const { container } = renderWithProviders(<CsvImportPage />);

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).toBeTruthy();

    const csvFile = new File(
      ['date,provider,project,category,description,amount,currency\n'],
      'march-billing.csv',
      { type: 'text/csv' },
    );
    await user.upload(fileInput, csvFile);

    await waitFor(() => {
      expect(mockedApiUpload).toHaveBeenCalledWith(
        '/expenses/import/preview',
        expect.any(FormData),
      );
    });

    expect(
      await screen.findByText(/2\. Review Staged Batch \(march-billing\.csv\)/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Row Validation Errors \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Invalid INR amount "10\.999"/i)).toBeInTheDocument();
    expect(screen.getByText('EC2 m6i.large compute')).toBeInTheDocument();
    expect(screen.getByText('Duplicate (csv)')).toBeInTheDocument();

    const commitBtn = screen.getByRole('button', { name: /commit 2 row\(s\)/i });
    await user.click(commitBtn);

    await waitFor(() => {
      expect(mockedApiPost).toHaveBeenCalledWith('/expenses/import/commit', {
        batchId: 'batch-123',
        skipDuplicates: true,
      });
    });

    expect(
      await screen.findByText(/import committed successfully/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/affected billing months: 2026-03/i)).toBeInTheDocument();
  });
});
