import {
  getDaysInMonth,
  getElapsedDaysInIstMonth,
  getIstMonthKey,
  isValidMonthKey,
} from './dates.js';
import { halfUpDivideBigInt } from './money.js';

export type ForecastBasis = 'run_rate' | 'closed_month' | 'future_month' | 'invalid';

export interface MonthEndForecastInput {
  mtdActualMinor: number;
  monthKey: string;
  now?: Date;
  monthlyLimitMinor?: number | null;
}

export interface MonthEndForecastResult {
  mtdActualMinor: number;
  projectedMonthEndMinor: number | null;
  elapsedDays: number;
  daysInMonth: number;
  elapsedFraction: number;
  dailyAverageMinor: number | null;
  remainingBudgetMinor: number | null;
  forecastOverspendMinor: number | null;
  basis: ForecastBasis;
  assumptions: string;
}

/**
 * Computes a deterministic IST month-end spend projection using BigInt half-up rounding.
 */
export function calculateMonthEndForecast(input: MonthEndForecastInput): MonthEndForecastResult {
  const { mtdActualMinor, monthKey, now = new Date(), monthlyLimitMinor } = input;

  const isValidActual =
    typeof mtdActualMinor === 'number' &&
    Number.isSafeInteger(mtdActualMinor) &&
    mtdActualMinor >= 0;
  const isValidNow = now instanceof Date && !Number.isNaN(now.getTime());
  const hasLimit = monthlyLimitMinor !== undefined && monthlyLimitMinor !== null;
  const isValidLimit =
    !hasLimit ||
    (typeof monthlyLimitMinor === 'number' &&
      Number.isSafeInteger(monthlyLimitMinor) &&
      monthlyLimitMinor >= 0);

  if (!isValidMonthKey(monthKey) || !isValidActual || !isValidNow || !isValidLimit) {
    return {
      mtdActualMinor: isValidActual ? mtdActualMinor : 0,
      projectedMonthEndMinor: null,
      elapsedDays: 0,
      daysInMonth: 0,
      elapsedFraction: 0,
      dailyAverageMinor: null,
      remainingBudgetMinor: null,
      forecastOverspendMinor: null,
      basis: 'invalid',
      assumptions: 'Invalid forecast input parameters.',
    };
  }

  const daysInMonth = getDaysInMonth(monthKey);
  const currentMonthKey = getIstMonthKey(now);
  const elapsedDays = getElapsedDaysInIstMonth(monthKey, now);
  const elapsedFraction = elapsedDays / daysInMonth;

  const remainingBudgetMinor = hasLimit
    ? Math.max(0, monthlyLimitMinor - mtdActualMinor)
    : null;

  if (monthKey > currentMonthKey || elapsedDays === 0) {
    return {
      mtdActualMinor,
      projectedMonthEndMinor: null,
      elapsedDays: 0,
      daysInMonth,
      elapsedFraction: 0,
      dailyAverageMinor: null,
      remainingBudgetMinor,
      forecastOverspendMinor: null,
      basis: 'future_month',
      assumptions: `Month ${monthKey} has not started in Asia/Kolkata; run-rate projection is unavailable.`,
    };
  }

  const mtdBig = BigInt(mtdActualMinor);
  const daysBig = BigInt(daysInMonth);

  if (monthKey < currentMonthKey) {
    const dailyAverageMinor = Number(halfUpDivideBigInt(mtdBig, daysBig));
    const projectedMonthEndMinor = mtdActualMinor;
    const forecastOverspendMinor = hasLimit
      ? Math.max(0, projectedMonthEndMinor - monthlyLimitMinor)
      : null;

    return {
      mtdActualMinor,
      projectedMonthEndMinor,
      elapsedDays: daysInMonth,
      daysInMonth,
      elapsedFraction: 1,
      dailyAverageMinor,
      remainingBudgetMinor,
      forecastOverspendMinor,
      basis: 'closed_month',
      assumptions: `Month ${monthKey} is closed in Asia/Kolkata; projected total equals recorded actuals over ${daysInMonth} days.`,
    };
  }

  const elapsedBig = BigInt(elapsedDays);
  const dailyAverageMinor = Number(halfUpDivideBigInt(mtdBig, elapsedBig));
  const projectedMonthEndMinor = Number(halfUpDivideBigInt(mtdBig * daysBig, elapsedBig));
  const forecastOverspendMinor = hasLimit
    ? Math.max(0, projectedMonthEndMinor - monthlyLimitMinor)
    : null;

  return {
    mtdActualMinor,
    projectedMonthEndMinor,
    elapsedDays,
    daysInMonth,
    elapsedFraction,
    dailyAverageMinor,
    remainingBudgetMinor,
    forecastOverspendMinor,
    basis: 'run_rate',
    assumptions: `Linear Asia/Kolkata MTD run-rate over ${elapsedDays} of ${daysInMonth} elapsed days in ${monthKey}.`,
  };
}
