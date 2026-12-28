import { assertSafeMinor, halfUpDivideBigInt } from './money.js';

export const ALLOWED_THRESHOLDS = [80, 90, 100] as const;

export type BudgetSeverity = 'none' | 'info' | 'warning' | 'high' | 'critical';

export interface BudgetThresholdEvaluation {
  utilizationPct: number;
  crossedThresholds: number[];
  uncrossedThresholds: number[];
  remainingMinor: number;
  isExceeded: boolean;
  highestSeverity: BudgetSeverity;
}

/**
 * Evaluates budget utilization and crossed thresholds using exact BigInt cross-multiplication.
 */
export function evaluateBudgetThresholds(
  actualSpendMinor: number,
  monthlyLimitMinor: number,
  thresholds: readonly number[] = ALLOWED_THRESHOLDS,
): BudgetThresholdEvaluation {
  assertSafeMinor(actualSpendMinor, true);
  assertSafeMinor(monthlyLimitMinor, false);

  const normalizedThresholds = [...new Set(thresholds)]
    .map((t) => {
      if (typeof t !== 'number' || !Number.isInteger(t) || t <= 0) {
        throw new RangeError(`Budget threshold must be a positive integer: ${String(t)}`);
      }
      return t;
    })
    .sort((a, b) => a - b);

  const actualBig = BigInt(actualSpendMinor);
  const limitBig = BigInt(monthlyLimitMinor);

  const crossedThresholds = normalizedThresholds.filter(
    (t) => actualBig * 100n >= limitBig * BigInt(t),
  );
  const uncrossedThresholds = normalizedThresholds.filter(
    (t) => actualBig * 100n < limitBig * BigInt(t),
  );

  // Basis points (1/100th of 1%) with half-up rounding for display precision
  const utilizationBps = halfUpDivideBigInt(actualBig * 10_000n, limitBig);
  const utilizationPct = Number(utilizationBps) / 100;

  const remainingMinor = Math.max(0, monthlyLimitMinor - actualSpendMinor);
  const isExceeded = actualBig > limitBig;

  let highestSeverity: BudgetSeverity = 'none';
  if (crossedThresholds.length > 0) {
    const highestCrossed = crossedThresholds[crossedThresholds.length - 1];
    if (highestCrossed >= 100) {
      highestSeverity = 'critical';
    } else if (highestCrossed >= 90) {
      highestSeverity = 'high';
    } else if (highestCrossed >= 80) {
      highestSeverity = 'warning';
    } else {
      highestSeverity = 'info';
    }
  }

  return {
    utilizationPct,
    crossedThresholds,
    uncrossedThresholds,
    remainingMinor,
    isExceeded,
    highestSeverity,
  };
}
