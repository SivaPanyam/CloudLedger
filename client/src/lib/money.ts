const MAX_SINGLE_AMOUNT_MINOR = 100_000_000_000;
const STRICT_RUPEE_REGEX = /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/;

const inrWholeFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0,
});

/**
 * Formats integer paise into Indian numbering INR string (e.g. "₹1,23,456.78").
 */
export function formatInr(minor: number): string {
  if (!Number.isSafeInteger(minor)) {
    return '₹0.00';
  }
  const isNegative = minor < 0;
  const absMinor = isNegative ? -BigInt(minor) : BigInt(minor);
  const whole = absMinor / 100n;
  const paise = (absMinor % 100n).toString().padStart(2, '0');
  const formattedWhole = inrWholeFormatter.format(whole);
  return `${isNegative ? '-' : ''}₹${formattedWhole}.${paise}`;
}

/**
 * Formats integer paise into compact Indian units for chart axes (K, L, Cr).
 */
export function formatCompactInr(minor: number): string {
  if (!Number.isFinite(minor)) return '₹0';
  const rupees = minor / 100;
  const abs = Math.abs(rupees);
  const sign = rupees < 0 ? '-' : '';

  if (abs >= 1_00_00_000) {
    return `${sign}₹${(abs / 1_00_00_000).toFixed(2).replace(/\.00$/, '')}Cr`;
  }
  if (abs >= 1_00_000) {
    return `${sign}₹${(abs / 1_00_000).toFixed(2).replace(/\.00$/, '')}L`;
  }
  if (abs >= 1_000) {
    return `${sign}₹${(abs / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  }
  return `${sign}₹${Math.round(abs)}`;
}

/**
 * Parses a decimal rupee string (e.g. "1250.50") into integer paise using BigInt.
 */
export function parseRupeesToMinor(str: string): number {
  const trimmed = str.trim();
  if (!STRICT_RUPEE_REGEX.test(trimmed)) {
    throw new RangeError('Enter a valid non-negative INR amount (up to 2 decimal places)');
  }

  const [wholePart, fracPart = ''] = trimmed.split('.');
  const paddedFrac = fracPart.padEnd(2, '0');
  const minorBig = BigInt(wholePart) * 100n + BigInt(paddedFrac);

  if (minorBig > BigInt(MAX_SINGLE_AMOUNT_MINOR)) {
    throw new RangeError('Amount exceeds maximum single entry limit (₹1,000 Cr)');
  }

  return Number(minorBig);
}

export function isValidRupeeInput(str: string, allowZero = false): boolean {
  try {
    const minor = parseRupeesToMinor(str);
    return allowZero ? minor >= 0 : minor > 0;
  } catch {
    return false;
  }
}

export function minorToRupeeInput(minor: number): string {
  if (!Number.isSafeInteger(minor) || minor < 0) return '0.00';
  const big = BigInt(minor);
  const whole = big / 100n;
  const paise = (big % 100n).toString().padStart(2, '0');
  return `${whole.toString()}.${paise}`;
}
