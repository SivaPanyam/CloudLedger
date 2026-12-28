import { describe, expect, it } from 'vitest';
import {
  CURRENCY_CODE,
  MAX_SINGLE_AMOUNT_MINOR,
  addMinor,
  assertSafeMinor,
  formatMinorToInr,
  halfUpDivideBigInt,
  parseRupeesToMinor,
} from '../../src/domain/money.js';

describe('money domain', () => {
  it('exposes INR currency code and 1000 Cr paise limit', () => {
    expect(CURRENCY_CODE).toBe('INR');
    expect(MAX_SINGLE_AMOUNT_MINOR).toBe(100_000_000_000);
  });

  describe('parseRupeesToMinor', () => {
    it('parses valid integer and decimal rupee strings without float drift', () => {
      expect(parseRupeesToMinor('0')).toBe(0);
      expect(parseRupeesToMinor('0.00')).toBe(0);
      expect(parseRupeesToMinor('0.5')).toBe(50);
      expect(parseRupeesToMinor('0.05')).toBe(5);
      expect(parseRupeesToMinor('19.99')).toBe(1999);
      expect(parseRupeesToMinor('123456.78')).toBe(12_345_678);
      expect(parseRupeesToMinor(' 4500.5 ')).toBe(450_050);
      expect(parseRupeesToMinor('1000000000.00')).toBe(MAX_SINGLE_AMOUNT_MINOR);
    });

    it('rejects leading zeros, negatives, >2 decimals, commas, and overflow', () => {
      expect(() => parseRupeesToMinor('')).toThrow();
      expect(() => parseRupeesToMinor('01')).toThrow();
      expect(() => parseRupeesToMinor('-10.00')).toThrow();
      expect(() => parseRupeesToMinor('+10.00')).toThrow();
      expect(() => parseRupeesToMinor('10.123')).toThrow();
      expect(() => parseRupeesToMinor('10.')).toThrow();
      expect(() => parseRupeesToMinor('.50')).toThrow();
      expect(() => parseRupeesToMinor('1,000.00')).toThrow();
      expect(() => parseRupeesToMinor('1e5')).toThrow();
      expect(() => parseRupeesToMinor('1000000000.01')).toThrow();
    });
  });

  describe('assertSafeMinor', () => {
    it('validates positive and optionally zero safe integers', () => {
      expect(assertSafeMinor(1)).toBe(1);
      expect(assertSafeMinor(0, true)).toBe(0);
      expect(() => assertSafeMinor(0)).toThrow();
      expect(() => assertSafeMinor(-1, true)).toThrow();
      expect(() => assertSafeMinor(12.34, true)).toThrow();
      expect(() => assertSafeMinor(Number.NaN, true)).toThrow();
      expect(() => assertSafeMinor(Number.MAX_SAFE_INTEGER + 1, true)).toThrow();
    });
  });

  describe('addMinor', () => {
    it('adds safe integers and throws on non-integers or overflow', () => {
      expect(addMinor(150, 250)).toBe(400);
      expect(addMinor(0, 99)).toBe(99);
      expect(() => addMinor(1.5, 2)).toThrow();
      expect(() => addMinor(Number.MAX_SAFE_INTEGER, 1)).toThrow();
    });
  });

  describe('halfUpDivideBigInt', () => {
    it('rounds half away from zero for positive and negative quotients', () => {
      expect(halfUpDivideBigInt(1n, 2n)).toBe(1n);
      expect(halfUpDivideBigInt(3n, 2n)).toBe(2n);
      expect(halfUpDivideBigInt(1n, 3n)).toBe(0n);
      expect(halfUpDivideBigInt(2n, 3n)).toBe(1n);
      expect(halfUpDivideBigInt(0n, 5n)).toBe(0n);
      expect(halfUpDivideBigInt(-1n, 2n)).toBe(-1n);
      expect(halfUpDivideBigInt(-1n, 3n)).toBe(0n);
      expect(() => halfUpDivideBigInt(10n, 0n)).toThrow();
    });
  });

  describe('formatMinorToInr', () => {
    it('formats minor paise in en-IN grouping with two decimals', () => {
      expect(formatMinorToInr(0)).toBe('₹0.00');
      expect(formatMinorToInr(5)).toBe('₹0.05');
      expect(formatMinorToInr(12345678)).toBe('₹1,23,456.78');
      expect(formatMinorToInr(-50025)).toBe('-₹500.25');
      expect(() => formatMinorToInr(12.5)).toThrow();
    });
  });
});
