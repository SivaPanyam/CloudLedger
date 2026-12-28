export const REPORTING_TIMEZONE = 'Asia/Kolkata' as const;
export const IST_OFFSET_MS = 330 * 60 * 1000;

const DATE_STRING_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_KEY_REGEX = /^(\d{4})-(0[1-9]|1[0-2])$/;

function assertValidDateInstance(date: Date): void {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new RangeError('Invalid Date instance');
  }
}

/**
 * Checks whether a string is a valid calendar date in YYYY-MM-DD format.
 */
export function isValidDateString(s: string): boolean {
  if (typeof s !== 'string') return false;
  const match = DATE_STRING_REGEX.exec(s);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;

  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

/**
 * Checks whether a string is a valid YYYY-MM month key.
 */
export function isValidMonthKey(s: string): boolean {
  return typeof s === 'string' && MONTH_KEY_REGEX.test(s);
}

/**
 * Parses an IST calendar date (YYYY-MM-DD at 00:00:00.000+05:30) to its UTC Date instant.
 */
export function parseIstDateToUtc(dateStr: string): Date {
  if (!isValidDateString(dateStr)) {
    throw new RangeError(`Invalid calendar date string: "${dateStr}"`);
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) - IST_OFFSET_MS);
}

/**
 * Formats a UTC Date instant into an IST YYYY-MM-DD calendar date key.
 */
export function getIstDateKey(date: Date): string {
  assertValidDateInstance(date);
  const istShifted = new Date(date.getTime() + IST_OFFSET_MS);
  const year = istShifted.getUTCFullYear();
  const month = String(istShifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(istShifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Formats a UTC Date instant into an IST YYYY-MM month key.
 */
export function getIstMonthKey(date: Date): string {
  return getIstDateKey(date).slice(0, 7);
}

/**
 * Returns the number of calendar days in a YYYY-MM month (leap-year aware).
 */
export function getDaysInMonth(monthKey: string): number {
  if (!isValidMonthKey(monthKey)) {
    throw new RangeError(`Invalid month key: "${monthKey}"`);
  }
  const [year, month] = monthKey.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Returns [startUtc, endUtcExclusive) bounds for an IST reporting month.
 */
export function getIstMonthBoundsUtc(monthKey: string): {
  startUtc: Date;
  endUtcExclusive: Date;
} {
  if (!isValidMonthKey(monthKey)) {
    throw new RangeError(`Invalid month key: "${monthKey}"`);
  }
  const [year, month] = monthKey.split('-').map(Number);
  const startUtc = new Date(Date.UTC(year, month - 1, 1) - IST_OFFSET_MS);
  const endUtcExclusive = new Date(Date.UTC(year, month, 1) - IST_OFFSET_MS);
  return { startUtc, endUtcExclusive };
}

/**
 * Returns the YYYY-MM month key immediately preceding the given monthKey.
 */
export function getPreviousMonthKey(monthKey: string): string {
  if (!isValidMonthKey(monthKey)) {
    throw new RangeError(`Invalid month key: "${monthKey}"`);
  }
  const [year, month] = monthKey.split('-').map(Number);
  if (month === 1) {
    return `${String(year - 1).padStart(4, '0')}-12`;
  }
  return `${String(year).padStart(4, '0')}-${String(month - 1).padStart(2, '0')}`;
}

/**
 * Returns `count` consecutive YYYY-MM month keys ending with `endMonthKey` in chronological order.
 */
export function getRecentMonthKeys(endMonthKey: string, count: number): string[] {
  if (!isValidMonthKey(endMonthKey)) {
    throw new RangeError(`Invalid month key: "${endMonthKey}"`);
  }
  if (!Number.isInteger(count) || count < 1) {
    throw new RangeError('Month count must be a positive integer');
  }

  const keys: string[] = [];
  let cursor = endMonthKey;
  for (let i = 0; i < count; i += 1) {
    keys.push(cursor);
    if (i < count - 1) {
      cursor = getPreviousMonthKey(cursor);
    }
  }
  return keys.reverse();
}

/**
 * Returns elapsed IST days in `monthKey` as of `now` (0 for future months, daysInMonth for closed months).
 */
export function getElapsedDaysInIstMonth(monthKey: string, now: Date = new Date()): number {
  if (!isValidMonthKey(monthKey)) {
    throw new RangeError(`Invalid month key: "${monthKey}"`);
  }
  assertValidDateInstance(now);

  const daysInMonth = getDaysInMonth(monthKey);
  const currentMonthKey = getIstMonthKey(now);

  if (monthKey < currentMonthKey) {
    return daysInMonth;
  }
  if (monthKey > currentMonthKey) {
    return 0;
  }

  const istDateKey = getIstDateKey(now);
  return Number(istDateKey.slice(8, 10));
}

/**
 * Enumerates all YYYY-MM-DD calendar date keys within `monthKey`.
 */
export function enumerateIstDatesInMonth(monthKey: string): string[] {
  const days = getDaysInMonth(monthKey);
  const dates: string[] = [];
  for (let day = 1; day <= days; day += 1) {
    dates.push(`${monthKey}-${String(day).padStart(2, '0')}`);
  }
  return dates;
}
