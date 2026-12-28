import { describe, expect, it } from 'vitest';
import {
  formatCompactInr,
  formatInr,
  isValidRupeeInput,
  minorToRupeeInput,
  parseRupeesToMinor,
} from '../lib/money';

describe('client/lib/money', () => {
  describe('formatInr', () => {
    it('formats minor units using Indian numbering system', () => {
      expect(formatInr(0)).toBe('₹0.00');
      expect(formatInr(500)).toBe('₹5.00');
      expect(formatInr(12345678)).toBe('₹1,23,456.78');
      expect(formatInr(100000000)).toBe('₹10,00,000.00');
    });

    it('formats negative minor values and guards non-integer inputs', () => {
      expect(formatInr(-50050)).toBe('-₹500.50');
      expect(formatInr(Number.NaN)).toBe('₹0.00');
      expect(formatInr(12.34)).toBe('₹0.00');
    });
  });

  describe('formatCompactInr', () => {
    it('formats INR into compact K, L, Cr units', () => {
      expect(formatCompactInr(0)).toBe('₹0');
      expect(formatCompactInr(50_000)).toBe('₹500');
      expect(formatCompactInr(250_000)).toBe('₹2.5K');
      expect(formatCompactInr(1_000_000)).toBe('₹10K');
      expect(formatCompactInr(15_000_000)).toBe('₹1.50L');
      expect(formatCompactInr(250_000_000)).toBe('₹25L');
      expect(formatCompactInr(2_500_000_000)).toBe('₹2.50Cr');
      expect(formatCompactInr(-15_000_000)).toBe('-₹1.50L');
      expect(formatCompactInr(Number.POSITIVE_INFINITY)).toBe('₹0');
    });
  });

  describe('parseRupeesToMinor', () => {
    it('converts decimal rupee strings to integer paise without floating-point drift', () => {
      expect(parseRupeesToMinor('0')).toBe(0);
      expect(parseRupeesToMinor('0.1')).toBe(10);
      expect(parseRupeesToMinor('19.99')).toBe(1999);
      expect(parseRupeesToMinor('1234.5')).toBe(123450);
      expect(parseRupeesToMinor('  4500.00  ')).toBe(450000);
    });

    it('rejects invalid strings, negative values, and more than 2 decimal places', () => {
      expect(() => parseRupeesToMinor('')).toThrow(RangeError);
      expect(() => parseRupeesToMinor('abc')).toThrow(RangeError);
      expect(() => parseRupeesToMinor('-10.00')).toThrow(RangeError);
      expect(() => parseRupeesToMinor('01.50')).toThrow(RangeError);
      expect(() => parseRupeesToMinor('12,000.00')).toThrow(RangeError);
      expect(() => parseRupeesToMinor('10.123')).toThrow(RangeError);
      expect(() => parseRupeesToMinor('1000000000.01')).toThrow(RangeError);
    });
  });

  describe('isValidRupeeInput & minorToRupeeInput', () => {
    it('validates positive vs zero-allowed inputs and converts back cleanly', () => {
      expect(isValidRupeeInput('0')).toBe(false);
      expect(isValidRupeeInput('0', true)).toBe(true);
      expect(isValidRupeeInput('99.95')).toBe(true);
      expect(isValidRupeeInput('99.955')).toBe(false);

      expect(minorToRupeeInput(0)).toBe('0.00');
      expect(minorToRupeeInput(1999)).toBe('19.99');
      expect(minorToRupeeInput(-5)).toBe('0.00');
    });
  });
});
