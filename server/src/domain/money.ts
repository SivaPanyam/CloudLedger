export const CURRENCY_CODE = 'INR' as const;

// 1000 Crore INR in paise (10^9 INR * 100 paise/INR = 10^11 paise)
export const MAX_SINGLE_AMOUNT_MINOR = 100_000_000_000;

const STRICT_RUPEE_REGEX = /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/;

/**
 * Ensures a numeric value is a safe integer representing minor currency units (paise).
 */
export function assertSafeMinor(value: number, allowZero = false): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new RangeError('Amount in minor units must be a safe integer');
  }
  if (allowZero ? value < 0 : value <= 0) {
    throw new RangeError(
      allowZero
        ? 'Amount in minor units must be greater than or equal to zero'
        : 'Amount in minor units must be greater than zero',
    );
  }
  return value;
}

/**
 * Parses a decimal rupee string (e.g. "1250.50") into integer paise using BigInt.
 * Rejects floats, negative values, commas, leading zeros, and >2 decimal places.
 */
export function parseRupeesToMinor(input: string): number {
  if (typeof input !== 'string') {
    throw new TypeError('Rupee amount must be a string');
  }
  const trimmed = input.trim();
  if (!STRICT_RUPEE_REGEX.test(trimmed)) {
    throw new RangeError(`Invalid rupee amount format: "${input}"`);
  }

  const [wholePart, fracPart = ''] = trimmed.split('.');
  const paddedFrac = fracPart.padEnd(2, '0');
  const minorBig = BigInt(wholePart) * 100n + BigInt(paddedFrac);

  if (minorBig > BigInt(MAX_SINGLE_AMOUNT_MINOR)) {
    throw new RangeError(
      `Amount exceeds single-entry maximum of ${MAX_SINGLE_AMOUNT_MINOR} minor units`,
    );
  }

  return Number(minorBig);
}

/**
 * Safely adds two safe-integer minor amounts using BigInt overflow verification.
 */
export function addMinor(a: number, b: number): number {
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b)) {
    throw new RangeError('Both minor amounts must be safe integers');
  }
  const sum = BigInt(a) + BigInt(b);
  if (sum < BigInt(-Number.MAX_SAFE_INTEGER) || sum > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError('Minor amount addition exceeded safe integer bounds');
  }
  return Number(sum);
}

/**
 * Performs exact BigInt division with symmetric half-up rounding (0.5 rounds away from zero).
 */
export function halfUpDivideBigInt(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) {
    throw new RangeError('Division by zero');
  }
  let num = numerator;
  let den = denominator;
  if (den < 0n) {
    num = -num;
    den = -den;
  }
  const isNegative = num < 0n;
  const absNum = isNegative ? -num : num;
  const rounded = (2n * absNum + den) / (2n * den);
  return isNegative ? -rounded : rounded;
}

const inrWholeFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0,
});

/**
 * Formats integer paise into Indian numbering INR string (e.g. "₹1,23,456.78").
 */
export function formatMinorToInr(minor: number): string {
  if (typeof minor !== 'number' || !Number.isSafeInteger(minor)) {
    throw new RangeError('Minor amount must be a safe integer');
  }
  const isNegative = minor < 0;
  const absMinor = isNegative ? -BigInt(minor) : BigInt(minor);
  const whole = absMinor / 100n;
  const paise = (absMinor % 100n).toString().padStart(2, '0');
  const formattedWhole = inrWholeFormatter.format(whole);
  return `${isNegative ? '-' : ''}₹${formattedWhole}.${paise}`;
}
