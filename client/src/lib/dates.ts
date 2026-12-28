const IST_TIMEZONE = 'Asia/Kolkata';
const IST_OFFSET_MS = 330 * 60 * 1000;

const istDateFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIMEZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const istDateTimeFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIMEZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

const istMonthLabelFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIMEZONE,
  month: 'short',
  year: 'numeric',
});

export function getIstDateKey(date: Date = new Date()): string {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getCurrentIstMonth(): string {
  return getIstDateKey(new Date()).slice(0, 7);
}

export function formatIstDate(iso: string | Date): string {
  const date = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return istDateFormatter.format(date);
}

export function formatIstDateTime(iso: string | Date): string {
  const date = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return istDateTimeFormatter.format(date);
}

export function formatMonthLabel(monthKey: string): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(monthKey);
  if (!match) return monthKey;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const midMonthUtc = new Date(Date.UTC(year, month - 1, 15));
  return istMonthLabelFormatter.format(midMonthUtc);
}

export function getRecentMonths(count: number, endMonth = getCurrentIstMonth()): string[] {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(endMonth);
  if (!match || count < 1) return [getCurrentIstMonth()];

  let year = Number(match[1]);
  let month = Number(match[2]);
  const result: string[] = [];

  for (let i = 0; i < count; i += 1) {
    result.push(`${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`);
    month -= 1;
    if (month === 0) {
      month = 12;
      year -= 1;
    }
  }

  return result;
}
