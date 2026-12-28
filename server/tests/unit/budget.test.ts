import { describe, expect, it } from 'vitest';
import { ALLOWED_THRESHOLDS, evaluateBudgetThresholds } from '../../src/domain/budget.js';

describe('budget domain', () => {
  it('defines allowed thresholds [80, 90, 100]', () => {
    expect(ALLOWED_THRESHOLDS).toEqual([80, 90, 100]);
  });

  it('prevents floating-point false positives via exact BigInt comparison', () => {
    // 79999 / 100000 = 79.999% (displays as 80.00%, but must NOT cross 80%)
    const justBelow = evaluateBudgetThresholds(79_999, 100_000);
    expect(justBelow.crossedThresholds).toEqual([]);
    expect(justBelow.uncrossedThresholds).toEqual([80, 90, 100]);
    expect(justBelow.highestSeverity).toBe('none');
    expect(justBelow.isExceeded).toBe(false);
    expect(justBelow.remainingMinor).toBe(20_001);

    // Exact 80% boundary
    const exact80 = evaluateBudgetThresholds(80_000, 100_000);
    expect(exact80.crossedThresholds).toEqual([80]);
    expect(exact80.uncrossedThresholds).toEqual([90, 100]);
    expect(exact80.highestSeverity).toBe('warning');
    expect(exact80.utilizationPct).toBe(80);
  });

  it('handles 90%, 100%, and exceeded states', () => {
    const at90 = evaluateBudgetThresholds(90_000, 100_000);
    expect(at90.crossedThresholds).toEqual([80, 90]);
    expect(at90.highestSeverity).toBe('high');

    const at100 = evaluateBudgetThresholds(100_000, 100_000);
    expect(at100.crossedThresholds).toEqual([80, 90, 100]);
    expect(at100.remainingMinor).toBe(0);
    expect(at100.isExceeded).toBe(false);
    expect(at100.highestSeverity).toBe('critical');

    const exceeded = evaluateBudgetThresholds(125_000, 100_000);
    expect(exceeded.crossedThresholds).toEqual([80, 90, 100]);
    expect(exceeded.remainingMinor).toBe(0);
    expect(exceeded.isExceeded).toBe(true);
    expect(exceeded.utilizationPct).toBe(125);
    expect(exceeded.highestSeverity).toBe('critical');
  });

  it('supports custom thresholds and rejects invalid inputs', () => {
    const custom = evaluateBudgetThresholds(50_000, 100_000, [90, 50]);
    expect(custom.crossedThresholds).toEqual([50]);
    expect(custom.uncrossedThresholds).toEqual([90]);
    expect(custom.highestSeverity).toBe('info');

    expect(() => evaluateBudgetThresholds(100, 0)).toThrow();
    expect(() => evaluateBudgetThresholds(-1, 100)).toThrow();
  });
});
