import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonthsFromOrigin,
  birthdayForAge,
  calculateAgeBreakdown,
  diffDays,
  formatISODate,
  fromDayNumber,
  generateLifeMap,
  getDefaultEndDate,
  getLifeStages,
  parseCalendarDate,
  toDayNumber,
  validateBirthDate,
  validateEndDate,
  validateName,
} from './lifeDates';

describe('calendar date primitives', () => {
  it('parses valid ISO dates and rejects invalid calendar dates', () => {
    expect(parseCalendarDate('2000-02-29')).toEqual({
      year: 2000,
      month: 2,
      day: 29,
    });
    expect(parseCalendarDate('2001-02-29')).toBeNull();
    expect(parseCalendarDate('2025-04-31')).toBeNull();
    expect(parseCalendarDate('2025-13-01')).toBeNull();
    expect(parseCalendarDate('not-a-date')).toBeNull();
  });

  it('round-trips day numbers accurately across century boundaries and leap years', () => {
    const samples = [
      '1900-02-28',
      '1900-03-01',
      '1970-01-01',
      '2000-02-29',
      '2024-02-29',
      '2080-01-01',
      '2100-03-01',
    ];
    for (const iso of samples) {
      const parsed = parseCalendarDate(iso)!;
      expect(formatISODate(fromDayNumber(toDayNumber(parsed)))).toBe(iso);
    }
    expect(toDayNumber(parseCalendarDate('1970-01-01')!)).toBe(0);
    expect(
      diffDays(parseCalendarDate('1900-02-28')!, parseCalendarDate('1900-03-01')!)
    ).toBe(1);
    expect(
      diffDays(parseCalendarDate('2000-02-28')!, parseCalendarDate('2000-03-01')!)
    ).toBe(2);
  });

  it('handles Feb 29 birthdays using Feb 28 in non-leap years', () => {
    const feb29 = { year: 2000, month: 2, day: 29 };
    expect(birthdayForAge(feb29, 0)).toEqual({ year: 2000, month: 2, day: 29 });
    expect(birthdayForAge(feb29, 1)).toEqual({ year: 2001, month: 2, day: 28 });
    expect(birthdayForAge(feb29, 3)).toEqual({ year: 2003, month: 2, day: 28 });
    expect(birthdayForAge(feb29, 4)).toEqual({ year: 2004, month: 2, day: 29 });
  });

  it('computes month boundaries from origin and clamps 31st birthdays', () => {
    const jan31 = { year: 2001, month: 1, day: 31 };
    expect(addMonthsFromOrigin(jan31, 0)).toEqual({ year: 2001, month: 1, day: 31 });
    expect(addMonthsFromOrigin(jan31, 1)).toEqual({ year: 2001, month: 2, day: 28 });
    expect(addMonthsFromOrigin(jan31, 2)).toEqual({ year: 2001, month: 3, day: 31 });
    expect(addMonthsFromOrigin(jan31, 3)).toEqual({ year: 2001, month: 4, day: 30 });
    expect(addMonthsFromOrigin(jan31, 4)).toEqual({ year: 2001, month: 5, day: 31 });
    // Leap year Feb gets 29
    expect(addMonthsFromOrigin(jan31, 37)).toEqual({ year: 2004, month: 2, day: 29 });
  });
});

describe('acceptance check: 1 Jan 2000 to 1 Jan 2080', () => {
  const birth = parseCalendarDate('2000-01-01')!;
  const end = parseCalendarDate('2080-01-01')!;
  const today = parseCalendarDate('2026-12-30')!;

  it('produces exactly 960 months', () => {
    const map = generateLifeMap(birth, end, 'months', today);
    expect(map.totalBoxes).toBe(960);
    expect(map.years).toHaveLength(80);
    expect(map.years[0].boxes).toHaveLength(12);
    expect(map.years[79].boxes[11].endInclusive).toEqual({
      year: 2079,
      month: 12,
      day: 31,
    });
  });

  it('produces exactly 4,160 weeks with 52nd box absorbing extra days', () => {
    const map = generateLifeMap(birth, end, 'weeks', today);
    expect(map.totalBoxes).toBe(4160);
    expect(map.years).toHaveLength(80);
    // 2000 is a leap year: 52nd box spans 9 days (51*7 = 357 -> 366, days 358..366)
    const leapLastWeek = map.years[0].boxes[51];
    expect(diffDays(leapLastWeek.start, leapLastWeek.endExclusive)).toBe(9);
    // 2001 is non-leap: 52nd box spans 8 days
    const normalLastWeek = map.years[1].boxes[51];
    expect(diffDays(normalLastWeek.start, normalLastWeek.endExclusive)).toBe(8);
  });

  it('produces exactly 29,220 days', () => {
    const map = generateLifeMap(birth, end, 'days', today);
    expect(map.totalBoxes).toBe(29220);
    expect(map.years[0].boxes).toHaveLength(366); // 2000 leap year
    expect(map.years[1].boxes).toHaveLength(365); // 2001 common year
    expect(map.years[79].boxes[364].start).toEqual({
      year: 2079,
      month: 12,
      day: 31,
    });
  });
});

describe('exclusive end date, statuses, stages, and stats', () => {
  it('never starts a box on or after endDate and clips partial trailing box', () => {
    const birth = parseCalendarDate('2000-01-01')!;
    const end = parseCalendarDate('2000-02-10')!;
    const today = parseCalendarDate('2000-01-15')!;

    const daysMap = generateLifeMap(birth, end, 'days', today);
    expect(daysMap.totalBoxes).toBe(40); // Jan (31) + Feb 1..9 (9)
    expect(daysMap.years[0].boxes[39].start).toEqual({
      year: 2000,
      month: 2,
      day: 9,
    });

    const weeksMap = generateLifeMap(birth, end, 'weeks', today);
    expect(weeksMap.totalBoxes).toBe(6);
    expect(weeksMap.years[0].boxes[5].start).toEqual({
      year: 2000,
      month: 2,
      day: 5,
    });
    expect(weeksMap.years[0].boxes[5].endInclusive).toEqual({
      year: 2000,
      month: 2,
      day: 9,
    });
  });

  it('marks lived, current, and future boxes consistently', () => {
    const birth = parseCalendarDate('2000-01-01')!;
    const end = parseCalendarDate('2000-01-06')!;
    const today = parseCalendarDate('2000-01-03')!;

    const map = generateLifeMap(birth, end, 'days', today);
    expect(map.years[0].boxes.map((b) => b.status)).toEqual([
      'lived',
      'lived',
      'current',
      'future',
      'future',
    ]);
    expect(map.stats.unitsLived).toBe(2);
    expect(map.stats.unitsCurrent).toBe(1);
    expect(map.stats.unitsRemaining).toBe(2);
    expect(map.stats.percentLived).toBeCloseTo(40, 5);
  });

  it('handles Feb 29 birth year boundaries seamlessly across views', () => {
    const birth = parseCalendarDate('2000-02-29')!;
    const end = parseCalendarDate('2005-02-28')!;
    const today = parseCalendarDate('2002-02-28')!;

    const weeksMap = generateLifeMap(birth, end, 'weeks', today);
    expect(weeksMap.years).toHaveLength(5);
    expect(weeksMap.years[1].start).toEqual({ year: 2001, month: 2, day: 28 });
    expect(weeksMap.years[4].start).toEqual({ year: 2004, month: 2, day: 29 });

    const monthsMap = generateLifeMap(birth, end, 'months', today);
    expect(monthsMap.totalBoxes).toBe(60);
    // Month 12 (start of age 1) should be 2001-02-28, and Month 48 (age 4) returns to 2004-02-29!
    expect(monthsMap.years[1].boxes[0].start).toEqual({
      year: 2001,
      month: 2,
      day: 28,
    });
    expect(monthsMap.years[4].boxes[0].start).toEqual({
      year: 2004,
      month: 2,
      day: 29,
    });
  });

  it('calculates exact age breakdown including day before and day of birthday', () => {
    const birth = parseCalendarDate('2000-01-31')!;
    expect(
      calculateAgeBreakdown(birth, parseCalendarDate('2026-01-30')!)
    ).toEqual({ years: 25, months: 11, days: 30 });
    expect(
      calculateAgeBreakdown(birth, parseCalendarDate('2026-01-31')!)
    ).toEqual({ years: 26, months: 0, days: 0 });
    expect(
      calculateAgeBreakdown(birth, parseCalendarDate('2026-03-01')!)
    ).toEqual({ years: 26, months: 1, days: 1 });
  });

  it('cuts off life stages beyond the map maxAge', () => {
    expect(getLifeStages(19).map((s) => [s.id, s.startAge, s.endAge])).toEqual([
      ['early', 0, 5],
      ['school', 6, 17],
      ['college', 18, 19],
    ]);
    expect(getLifeStages(85).map((s) => [s.id, s.startAge, s.endAge])).toEqual([
      ['early', 0, 5],
      ['school', 6, 17],
      ['college', 18, 21],
      ['career', 22, 59],
      ['retirement', 60, 85],
    ]);
  });

  it('computes default end date as birth + 80 years (clamping Feb 29 if needed)', () => {
    expect(getDefaultEndDate({ year: 2000, month: 2, day: 29 })).toEqual({
      year: 2080,
      month: 2,
      day: 29,
    });
    expect(getDefaultEndDate({ year: 1996, month: 2, day: 29 })).toEqual({
      year: 2076,
      month: 2,
      day: 29,
    });
    expect(getDefaultEndDate({ year: 2020, month: 2, day: 29 })).toEqual({
      year: 2100,
      month: 2,
      day: 28,
    });
  });

  it('validates onboarding inputs properly', () => {
    const today = parseCalendarDate('2026-12-30')!;
    expect(validateName('')).not.toBeNull();
    expect(validateName('   ')).not.toBeNull();
    expect(validateName('a'.repeat(41))).not.toBeNull();
    expect(validateName('Asha')).toBeNull();

    expect(validateBirthDate('2026-12-31', today)).not.toBeNull();
    expect(validateBirthDate('2026-12-30', today)).toBeNull();

    expect(validateEndDate('2026-12-30', '2000-01-01', today)).not.toBeNull();
    expect(validateEndDate('2120-01-02', '2000-01-01', today)).not.toBeNull();
    expect(validateEndDate('2120-01-01', '2000-01-01', today)).toBeNull();
    expect(
      validateEndDate(formatISODate(addDays(today, 1)), '2000-01-01', today)
    ).toBeNull();
  });
});
