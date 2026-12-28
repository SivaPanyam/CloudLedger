import { describe, expect, it } from 'vitest';
import {
  EXPECTED_CSV_HEADERS,
  MAX_CSV_BYTES,
  MAX_CSV_ROWS,
  buildCsvTemplate,
  buildExpensesCsv,
  parseExpenseCsv,
  sanitizeCsvCell,
} from '../../src/domain/csv.js';

describe('csv domain', () => {
  it('neutralizes spreadsheet formula injection and applies RFC-4180 quoting', () => {
    expect(sanitizeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(sanitizeCsvCell(' +cmd|calc')).toBe("' +cmd|calc");
    expect(sanitizeCsvCell('-100')).toBe("'-100");
    expect(sanitizeCsvCell('@NOW()')).toBe("'@NOW()");
    expect(sanitizeCsvCell('\tmalicious')).toBe("'\tmalicious");
    expect(sanitizeCsvCell('\n=CMD()')).toBe('"\'\n=CMD()"');
    expect(sanitizeCsvCell('\u00a0=SUM(1,2)')).toBe('"\'\u00a0=SUM(1,2)"');
    expect(sanitizeCsvCell('compute, prod "A"')).toBe('"compute, prod ""A"""');
    expect(sanitizeCsvCell('=1+1,test')).toBe('"\'=1+1,test"');
    expect(sanitizeCsvCell(null)).toBe('');
  });

  it('builds a valid parseable template and exports sanitized rows', () => {
    const template = buildCsvTemplate();
    const parsedTemplate = parseExpenseCsv(Buffer.from(template, 'utf8'));
    expect(parsedTemplate.headerErrors).toEqual([]);
    expect(parsedTemplate.rows).toHaveLength(1);
    expect(parsedTemplate.rows[0].currency).toBe('INR');

    const exported = buildExpensesCsv([
      {
        date: '2026-03-01',
        provider: 'aws',
        project: 'Core',
        category: 'compute',
        description: '=HYPERLINK("http://evil.test")',
        amount: '1500.00',
        currency: 'INR',
      },
    ]);
    expect(exported).toContain("'=HYPERLINK(\"\"http://evil.test\"\")");
  });

  it('parses valid UTF-8 BOM CSVs and rejects invalid headers or oversized inputs', () => {
    const csvWithBom =
      `\uFEFF${EXPECTED_CSV_HEADERS.join(',')}\n` +
      '2026-03-05,gcp,Analytics,storage,"GCS coldline, archive",250.50,INR\n';

    const parsed = parseExpenseCsv(Buffer.from(csvWithBom, 'utf8'));
    expect(parsed.headerErrors).toEqual([]);
    expect(parsed.rows).toEqual([
      {
        rowNumber: 2,
        date: '2026-03-05',
        provider: 'gcp',
        project: 'Analytics',
        category: 'storage',
        description: 'GCS coldline, archive',
        amount: '250.50',
        currency: 'INR',
        columnCount: 7,
      },
    ]);

    const badHeader = parseExpenseCsv(Buffer.from('date,provider,project\n', 'utf8'));
    expect(badHeader.headerErrors.length).toBeGreaterThan(0);
    expect(badHeader.rows).toEqual([]);

    const empty = parseExpenseCsv(Buffer.alloc(0));
    expect(empty.headerErrors).toEqual(['CSV file is empty']);

    const oversized = parseExpenseCsv(Buffer.alloc(MAX_CSV_BYTES + 1, 'a'));
    expect(oversized.headerErrors[0]).toContain('exceeds maximum');
  });

  it('enforces MAX_CSV_ROWS limit', () => {
    const header = EXPECTED_CSV_HEADERS.join(',');
    const row = '2026-03-01,aws,Core,compute,Node,100.00,INR';
    const tooManyRows = `${header}\n${Array.from({ length: MAX_CSV_ROWS + 1 }, () => row).join('\n')}\n`;

    const result = parseExpenseCsv(Buffer.from(tooManyRows, 'utf8'));
    expect(result.rows).toEqual([]);
    expect(result.headerErrors[0]).toContain(`${MAX_CSV_ROWS}`);
  });
});
