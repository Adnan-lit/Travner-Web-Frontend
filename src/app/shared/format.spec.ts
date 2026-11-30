import { formatMoney, tripDays } from './format';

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
