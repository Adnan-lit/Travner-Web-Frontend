import { formatMoney, parseServerDate, timeAgo, tripDays } from './format';

describe('format', () => {
  it('counts calendar days in a trip, ignoring the times', () => {
    expect(tripDays('2027-01-15T07:00:00', '2027-01-17T20:00:00')).toBe(3);
    expect(tripDays('2027-01-15T07:00:00', '2027-01-15T22:00:00')).toBe(1);
    expect(tripDays(null, '2027-01-17')).toBeNull();
  });

  it('writes money with Latin digits and the currency code', () => {
    expect(formatMoney(1200)).toBe('BDT 1,200');
    expect(formatMoney(3000, 'EUR')).toBe('EUR 3,000');
    expect(formatMoney(12.5, 'BDT')).toBe('BDT 12.50');
  });
});

describe('parseServerDate', () => {
  it('reads offset-less timestamps as UTC', () => {
    expect(parseServerDate('2026-12-14T10:00:00')!.toISOString()).toBe('2026-12-14T10:00:00.000Z');
    expect(parseServerDate('2026-12-14T10:00:00.123456789')!.toISOString()).toBe('2026-12-14T10:00:00.123Z');
  });

  it('leaves explicit offsets alone', () => {
    expect(parseServerDate('2026-12-14T10:00:00Z')!.toISOString()).toBe('2026-12-14T10:00:00.000Z');
    expect(parseServerDate('2026-12-14T16:00:00+06:00')!.toISOString()).toBe('2026-12-14T10:00:00.000Z');
  });

  it('returns null for empty or invalid input', () => {
    expect(parseServerDate(null)).toBeNull();
    expect(parseServerDate('')).toBeNull();
    expect(parseServerDate('not a date')).toBeNull();
  });
});

describe('timeAgo', () => {
  const now = new Date('2026-12-14T10:00:00Z');

  it('describes recent times in words', () => {
    expect(timeAgo('2026-12-14T09:59:30', now)).toBe('just now');
    expect(timeAgo('2026-12-14T09:59:00', now)).toBe('1 minute ago');
    expect(timeAgo('2026-12-14T09:55:00', now)).toBe('5 minutes ago');
    expect(timeAgo('2026-12-14T07:00:00', now)).toBe('3 hours ago');
    expect(timeAgo('2026-12-12T10:00:00', now)).toBe('2 days ago');
  });

  it('treats small clock skew into the future as just now', () => {
    expect(timeAgo('2026-12-14T10:00:20', now)).toBe('just now');
  });

  it('falls back to the date after a week', () => {
    expect(timeAgo('2026-11-01T10:00:00', now)).toBe('1 Nov 2026');
  });
});
