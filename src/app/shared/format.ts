/**
 * One number style across the app: Latin digits, no decimals for whole amounts,
 * the currency code in front ("BDT 1,200", "EUR 3,000").
 */
export function formatMoney(amount: number | null | undefined, currency = 'BDT'): string {
  const value = Number(amount ?? 0);
  try {
    return new Intl.NumberFormat('en-BD', {
      style: 'currency',
      currency: currency || 'BDT',
      currencyDisplay: 'code',
      maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
    })
      .format(value)
      .replace(/\u00a0/g, ' ');
  } catch {
    // Unknown currency code
    return `${currency} ${value.toLocaleString('en')}`;
  }
}

/** Whole days between two dates, counting both ends ("3 days" for Fri to Sun); null if either is missing. */
export function tripDays(start: string | null | undefined, end: string | null | undefined): number | null {
  if (!start || !end) {
    return null;
  }
  const from = new Date(start);
  const to = new Date(end);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    return null;
  }
  // Compare calendar days, so 15 Jan 07:00 to 17 Jan 20:00 is 3 days
  const fromDay = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const toDay = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.abs(toDay - fromDay) / 86_400_000 + 1;
}

const DAY_FORMAT: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' };

/** "12 Jan 2027", or '' for a missing or invalid date. */
export function formatDay(value: string | null | undefined): string {
  if (!value) {
    return '';
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-GB', DAY_FORMAT);
}

// Date, time, fraction, zone: "2026-12-14T10:00:00.123456789" has no zone
const SERVER_TIMESTAMP = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2})?)(?:\.(\d+))?(Z|[+-]\d{2}:\d{2})?$/i;

/**
 * A server timestamp as a Date. The server's clock runs in UTC and sends times without a zone,
 * so a time with no `Z` or offset is read as UTC rather than as the browser's local time.
 * Returns null for a missing or invalid value.
 */
export function parseServerDate(value: string | Date | null | undefined): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const text = value?.trim();
  if (!text) {
    return null;
  }
  const parts = SERVER_TIMESTAMP.exec(text);
  // Browsers read at most milliseconds; the server sends up to nanoseconds
  const iso = parts
    ? `${parts[1]}T${parts[2]}${parts[3] ? '.' + parts[3].slice(0, 3).padEnd(3, '0') : ''}${parts[4] ?? 'Z'}`
    : text;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "just now", "5 minutes ago", "3 hours ago", "2 days ago", then the date ("1 Nov 2026"); '' if unreadable. */
export function timeAgo(value: string | Date | null | undefined, now: Date = new Date()): string {
  const date = parseServerDate(value);
  if (!date) {
    return '';
  }
  // A time slightly ahead of this device's clock is clock skew, not the future
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) {
    return 'just now';
  }
  if (minutes < 60) {
    return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  }
  const days = Math.floor(hours / 24);
  if (days < 7) {
    return `${days} day${days === 1 ? '' : 's'} ago`;
  }
  return date.toLocaleDateString('en-GB', DAY_FORMAT);
}
