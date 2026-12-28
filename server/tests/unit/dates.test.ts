import { describe, expect, it } from 'vitest';
import {
  IST_OFFSET_MS,
  REPORTING_TIMEZONE,
  enumerateIstDatesInMonth,
  getDaysInMonth,
  getElapsedDaysInIstMonth,
  getIstDateKey,
  getIstMonthBoundsUtc,
  getIstMonthKey,
  getPreviousMonthKey,
  getRecentMonthKeys,
  isValidDateString,
  isValidMonthKey,
  parseIstDateToUtc,
} from '../../src/domain/dates.js';

describe('dates domain (IST)', () => {
  it('defines Asia/Kolkata constants', () => {
    expect(REPORTING_TIMEZONE).toBe('Asia/Kolkata');
    expect(IST_OFFSET_MS).toBe(19_800_000);
  });

  it('validates calendar dates including leap years', () => {
    expect(isValidDateString('2024-02-29')).toBe(true);
    expect(isValidDateString('2026-02-29')).toBe(false);
    expect(isValidDateString('2026-04-31')).toBe(false);
    expect(isValidDateString('2026-13-01')).toBe(false);
    expect(isValidDateString('2026-3-1')).toBe(false);

    expect(isValidMonthKey('2026-03')).toBe(true);
    expect(isValidMonthKey('2026-00')).toBe(false);
    expect(isValidMonthKey('2026-13')).toBe(false);
  });

  it('converts between IST date strings and UTC instants accurately', () => {
    const startOfMarch = parseIstDateToUtc('2026-03-01');
    expect(startOfMarch.toISOString()).toBe('2026-02-28T18:30:00.000Z');
    expect(getIstDateKey(startOfMarch)).toBe('2026-03-01');
    expect(getIstMonthKey(startOfMarch)).toBe('2026-03');

    // One millisecond before IST midnight is still previous IST day
    const lastMsOfFeb = new Date(startOfMarch.getTime() - 1);
    expect(getIstDateKey(lastMsOfFeb)).toBe('2026-02-28');
    expect(getIstMonthKey(lastMsOfFeb)).toBe('2026-02');
  });

  it('computes days in month and IST month UTC bounds', () => {
    expect(getDaysInMonth('2024-02')).toBe(29);
    expect(getDaysInMonth('2026-02')).toBe(28);
    expect(getDaysInMonth('2000-02')).toBe(29);
    expect(getDaysInMonth('1900-02')).toBe(28);
    expect(getDaysInMonth('2026-03')).toBe(31);

    const bounds = getIstMonthBoundsUtc('2026-03');
    expect(bounds.startUtc.toISOString()).toBe('2026-02-28T18:30:00.000Z');
    expect(bounds.endUtcExclusive.toISOString()).toBe('2026-03-31T18:30:00.000Z');
  });

  it('navigates previous and recent month keys across year boundaries', () => {
    expect(getPreviousMonthKey('2026-01')).toBe('2025-12');
    expect(getPreviousMonthKey('2026-03')).toBe('2026-02');
    expect(getRecentMonthKeys('2026-02', 4)).toEqual([
      '2025-11',
      '2025-12',
      '2026-01',
      '2026-02',
    ]);
  });

  it('computes elapsed days in IST month and enumerates month dates', () => {
    // 2026-03-10 00:15 IST = 2026-03-09T18:45:00.000Z
    const now = new Date('2026-03-09T18:45:00.000Z');
    expect(getElapsedDaysInIstMonth('2026-03', now)).toBe(10);
    expect(getElapsedDaysInIstMonth('2026-02', now)).toBe(28);
    expect(getElapsedDaysInIstMonth('2026-04', now)).toBe(0);

    const febDates = enumerateIstDatesInMonth('2024-02');
    expect(febDates).toHaveLength(29);
    expect(febDates[0]).toBe('2024-02-01');
    expect(febDates[28]).toBe('2024-02-29');
  });
});
