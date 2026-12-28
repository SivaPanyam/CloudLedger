import { describe, expect, it } from 'vitest';
import { calculateMonthEndForecast } from '../../src/domain/forecast.js';

describe('forecast domain', () => {
  it('computes linear run-rate projection using BigInt half-up rounding on current month', () => {
    // 2026-03-10 IST
    const now = new Date('2026-03-10T06:00:00.000Z');
    const result = calculateMonthEndForecast({
      mtdActualMinor: 100_000,
      monthKey: '2026-03',
      now,
      monthlyLimitMinor: 300_000,
    });

    expect(result.basis).toBe('run_rate');
    expect(result.elapsedDays).toBe(10);
    expect(result.daysInMonth).toBe(31);
    expect(result.dailyAverageMinor).toBe(10_000);
    expect(result.projectedMonthEndMinor).toBe(310_000);
    expect(result.remainingBudgetMinor).toBe(200_000);
    expect(result.forecastOverspendMinor).toBe(10_000);
  });

  it('handles day 1 of current month and zero spend cleanly', () => {
    // 2026-03-01 00:05 IST = 2026-02-28T18:35:00.000Z
    const now = new Date('2026-02-28T18:35:00.000Z');
    const day1 = calculateMonthEndForecast({
      mtdActualMinor: 5_000,
      monthKey: '2026-03',
      now,
      monthlyLimitMinor: 200_000,
    });
    expect(day1.basis).toBe('run_rate');
    expect(day1.elapsedDays).toBe(1);
    expect(day1.projectedMonthEndMinor).toBe(155_000);
    expect(day1.forecastOverspendMinor).toBe(0);

    const zeroSpend = calculateMonthEndForecast({
      mtdActualMinor: 0,
      monthKey: '2026-03',
      now,
    });
    expect(zeroSpend.dailyAverageMinor).toBe(0);
    expect(zeroSpend.projectedMonthEndMinor).toBe(0);
    expect(zeroSpend.remainingBudgetMinor).toBeNull();
    expect(zeroSpend.forecastOverspendMinor).toBeNull();
  });

  it('avoids double-rounding drift when projecting from fractional daily averages', () => {
    // 2026-04-03 IST (30 days in April)
    const now = new Date('2026-04-03T10:00:00.000Z');
    const result = calculateMonthEndForecast({
      mtdActualMinor: 100,
      monthKey: '2026-04',
      now,
    });

    expect(result.dailyAverageMinor).toBe(33);
    expect(result.projectedMonthEndMinor).toBe(1000);
  });

  it('handles leap-year February and closed past months', () => {
    const now = new Date('2024-03-05T10:00:00.000Z');
    const closedFeb = calculateMonthEndForecast({
      mtdActualMinor: 290_000,
      monthKey: '2024-02',
      now,
      monthlyLimitMinor: 250_000,
    });

    expect(closedFeb.basis).toBe('closed_month');
    expect(closedFeb.elapsedDays).toBe(29);
    expect(closedFeb.daysInMonth).toBe(29);
    expect(closedFeb.elapsedFraction).toBe(1);
    expect(closedFeb.dailyAverageMinor).toBe(10_000);
    expect(closedFeb.projectedMonthEndMinor).toBe(290_000);
    expect(closedFeb.remainingBudgetMinor).toBe(0);
    expect(closedFeb.forecastOverspendMinor).toBe(40_000);
  });

  it('handles future months and invalid inputs gracefully', () => {
    const now = new Date('2026-03-10T10:00:00.000Z');
    const future = calculateMonthEndForecast({
      mtdActualMinor: 0,
      monthKey: '2026-04',
      now,
      monthlyLimitMinor: 500_000,
    });
    expect(future.basis).toBe('future_month');
    expect(future.projectedMonthEndMinor).toBeNull();
    expect(future.dailyAverageMinor).toBeNull();
    expect(future.remainingBudgetMinor).toBe(500_000);

    const invalid = calculateMonthEndForecast({
      mtdActualMinor: -10,
      monthKey: '2026-13',
      now,
    });
    expect(invalid.basis).toBe('invalid');
    expect(invalid.projectedMonthEndMinor).toBeNull();

    const overflow = calculateMonthEndForecast({
      mtdActualMinor: Number.MAX_SAFE_INTEGER,
      monthKey: '2026-03',
      now: new Date('2026-03-01T10:00:00.000Z'),
    });
    expect(overflow.basis).toBe('invalid');
    expect(overflow.projectedMonthEndMinor).toBeNull();
    expect(overflow.dailyAverageMinor).toBeNull();
  });
});
