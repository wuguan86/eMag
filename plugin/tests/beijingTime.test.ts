import { describe, expect, it } from 'vitest';
import { formatBeijingTime } from '../src/utils/beijingTime';

describe('官网与插件共用的北京时间显示', () => {
  it.each([
    ['2027-01-02T03:28:00Z', '2027-01-02 11:28:00'],
    ['2027-01-02T03:28:00', '2027-01-02 11:28:00'],
    ['2026-12-31T15:59:59+00:00', '2026-12-31 23:59:59'],
    ['2026-12-31T16:00:00Z', '2027-01-01 00:00:00'],
    ['2026-12-31T23:59:59Z', '2027-01-01 07:59:59'],
    ['2027-01-01T00:00:00Z', '2027-01-01 08:00:00'],
  ])('将 %s 显示为 %s', (utc, expected) => {
    expect(formatBeijingTime(utc)).toBe(expected);
  });
});
