import { parse } from 'csv-parse/sync';

export const EXPECTED_CSV_HEADERS = [
  'date',
  'provider',
  'project',
  'category',
  'description',
  'amount',
  'currency',
] as const;

export const MAX_CSV_BYTES = 2 * 1024 * 1024;
export const MAX_CSV_ROWS = 5000;

const FORMULA_INJECTION_PREFIX_REGEX = /^[\s\u00a0]*[=+\-@\t\r\n]/;

export interface ParsedExpenseCsvRow {
  rowNumber: number;
  date: string;
  provider: string;
  project: string;
  category: string;
  description: string;
  amount: string;
  currency: string;
  columnCount: number;
}

export interface ParseExpenseCsvResult {
  rows: ParsedExpenseCsvRow[];
  headerErrors: string[];
}

export interface ExportExpenseCsvRow {
  date: string;
  provider: string;
  project: string;
  category: string;
  description: string;
  amount: string | number;
  currency: string;
}

/**
 * Neutralizes spreadsheet formula injection and applies RFC-4180 CSV quoting.
 */
export function sanitizeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? '' : String(value);
  if (FORMULA_INJECTION_PREFIX_REGEX.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Parses an uploaded CSV buffer into normalized expense rows and header-level errors.
 */
export function parseExpenseCsv(buffer: Buffer): ParseExpenseCsvResult {
  if (!Buffer.isBuffer(buffer)) {
    return { rows: [], headerErrors: ['Input must be a valid file buffer'] };
  }
  if (buffer.byteLength === 0) {
    return { rows: [], headerErrors: ['CSV file is empty'] };
  }
  if (buffer.byteLength > MAX_CSV_BYTES) {
    return {
      rows: [],
      headerErrors: [`CSV file exceeds maximum allowed size of ${MAX_CSV_BYTES} bytes`],
    };
  }

  let text = buffer.toString('utf8');
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }
  if (text.trim().length === 0) {
    return { rows: [], headerErrors: ['CSV file is empty'] };
  }

  let records: string[][];
  try {
    records = parse(text, {
      columns: false,
      skip_empty_lines: true,
      trim: true,
      relax_column_count: true,
    }) as string[][];
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Malformed CSV syntax';
    return { rows: [], headerErrors: [`CSV parse error: ${message}`] };
  }

  if (records.length === 0) {
    return { rows: [], headerErrors: ['CSV file contains no header row'] };
  }

  const rawHeader = records[0].map((cell) => cell.trim().toLowerCase());
  const headerErrors: string[] = [];

  if (rawHeader.length !== EXPECTED_CSV_HEADERS.length) {
    headerErrors.push(
      `Expected ${EXPECTED_CSV_HEADERS.length} headers (${EXPECTED_CSV_HEADERS.join(', ')}), found ${rawHeader.length}`,
    );
  } else {
    for (let i = 0; i < EXPECTED_CSV_HEADERS.length; i += 1) {
      if (rawHeader[i] !== EXPECTED_CSV_HEADERS[i]) {
        headerErrors.push(
          `Header column ${i + 1} expected "${EXPECTED_CSV_HEADERS[i]}", found "${rawHeader[i]}"`,
        );
      }
    }
  }

  if (headerErrors.length > 0) {
    return { rows: [], headerErrors };
  }

  const dataRecords = records.slice(1);
  if (dataRecords.length > MAX_CSV_ROWS) {
    return {
      rows: [],
      headerErrors: [`CSV contains ${dataRecords.length} rows, exceeding limit of ${MAX_CSV_ROWS}`],
    };
  }

  const rows: ParsedExpenseCsvRow[] = dataRecords.map((record, index) => ({
    rowNumber: index + 2,
    date: (record[0] ?? '').trim(),
    provider: (record[1] ?? '').trim(),
    project: (record[2] ?? '').trim(),
    category: (record[3] ?? '').trim(),
    description: (record[4] ?? '').trim(),
    amount: (record[5] ?? '').trim(),
    currency: (record[6] ?? '').trim(),
    columnCount: record.length,
  }));

  return { rows, headerErrors: [] };
}

/**
 * Generates an importable CSV template with expected headers and a sample INR expense row.
 */
export function buildCsvTemplate(): string {
  const header = EXPECTED_CSV_HEADERS.join(',');
  const sampleRow = [
    '2026-03-01',
    'aws',
    'Core Platform',
    'compute',
    'EC2 m6i.large monthly compute',
    '4500.00',
    'INR',
  ]
    .map(sanitizeCsvCell)
    .join(',');

  return `${header}\n${sampleRow}\n`;
}

/**
 * Serializes expense records into a formula-safe RFC-4180 CSV string.
 */
export function buildExpensesCsv(rows: readonly ExportExpenseCsvRow[]): string {
  const header = EXPECTED_CSV_HEADERS.join(',');
  if (rows.length === 0) {
    return `${header}\n`;
  }

  const lines = rows.map((row) =>
    [
      row.date,
      row.provider,
      row.project,
      row.category,
      row.description,
      row.amount,
      row.currency,
    ]
      .map(sanitizeCsvCell)
      .join(','),
  );

  return `${header}\n${lines.join('\n')}\n`;
}
