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

/** "12 Jan 2027", or '' for a missing or invalid date. */
export function formatDay(value: string | null | undefined): string {
  if (!value) {
    return '';
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
