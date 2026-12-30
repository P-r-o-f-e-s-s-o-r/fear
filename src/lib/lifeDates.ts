import type {
  AgeBreakdown,
  BoxStatus,
  CalendarDate,
  LifeBox,
  LifeMapData,
  LifeStage,
  LifeStats,
  ViewMode,
  YearRow,
} from '../types/lifeMap';

export const MAX_NAME_LENGTH = 40;
export const DEFAULT_LIFESPAN_YEARS = 80;
export const MAX_LIFESPAN_YEARS = 120;

const MONTH_NAMES_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

export function isValidCalendarDate(date: CalendarDate): boolean {
  if (
    !Number.isInteger(date.year) ||
    !Number.isInteger(date.month) ||
    !Number.isInteger(date.day)
  ) {
    return false;
  }
  if (date.year < 1 || date.year > 9999) return false;
  if (date.month < 1 || date.month > 12) return false;
  return date.day >= 1 && date.day <= daysInMonth(date.year, date.month);
}

/**
 * Strictly parse a YYYY-MM-DD string into a CalendarDate without using Date parsing.
 */
export function parseCalendarDate(iso: string): CalendarDate | null {
  const match = ISO_DATE_RE.exec(iso.trim());
  if (!match) return null;
  const date: CalendarDate = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
  return isValidCalendarDate(date) ? date : null;
}

export function formatISODate(date: CalendarDate): string {
  const y = String(date.year).padStart(4, '0');
  const m = String(date.month).padStart(2, '0');
  const d = String(date.day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDisplayDate(date: CalendarDate): string {
  return `${date.day} ${MONTH_NAMES_SHORT[date.month - 1]} ${date.year}`;
}

/**
 * Returns today's local calendar date with no time-of-day component.
 */
export function getTodayCalendarDate(now: Date = new Date()): CalendarDate {
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  };
}

/**
 * Convert a proleptic Gregorian calendar date to an integer day number
 * (1970-01-01 = 0). Uses Howard Hinnant's exact civil-to-days algorithm.
 */
export function toDayNumber(date: CalendarDate): number {
  const y = date.year - (date.month <= 2 ? 1 : 0);
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const m = date.month;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + date.day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

/**
 * Convert an integer day number (1970-01-01 = 0) back to a CalendarDate.
 */
export function fromDayNumber(dayNum: number): CalendarDate {
  const shifted = dayNum + 719468;
  const era = Math.floor(shifted / 146097);
  const doe = shifted - era * 146097;
  const yoe = Math.floor(
    (doe -
      Math.floor(doe / 1460) +
      Math.floor(doe / 36524) -
      Math.floor(doe / 146096)) /
      365
  );
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp + (mp < 10 ? 3 : -9);
  return {
    year: y + (month <= 2 ? 1 : 0),
    month,
    day,
  };
}

export function addDays(date: CalendarDate, days: number): CalendarDate {
  return fromDayNumber(toDayNumber(date) + days);
}

/**
 * Signed difference in calendar days: b - a.
 */
export function diffDays(a: CalendarDate, b: CalendarDate): number {
  return toDayNumber(b) - toDayNumber(a);
}

export function compareDates(a: CalendarDate, b: CalendarDate): number {
  if (a.year !== b.year) return a.year - b.year;
  if (a.month !== b.month) return a.month - b.month;
  return a.day - b.day;
}

export function minDate(a: CalendarDate, b: CalendarDate): CalendarDate {
  return compareDates(a, b) <= 0 ? a : b;
}

/**
 * Return the birthday for a given age. Feb 29 falls on Feb 28 in non-leap years.
 */
export function birthdayForAge(birthDate: CalendarDate, age: number): CalendarDate {
  const year = birthDate.year + age;
  if (birthDate.month === 2 && birthDate.day === 29 && !isLeapYear(year)) {
    return { year, month: 2, day: 28 };
  }
  return { year, month: birthDate.month, day: birthDate.day };
}

/**
 * Add whole months directly from an origin date (never chaining from a previous box),
 * clamping the day to the target month's last valid day.
 */
export function addMonthsFromOrigin(
  origin: CalendarDate,
  totalMonths: number
): CalendarDate {
  const absoluteMonth = origin.year * 12 + (origin.month - 1) + totalMonths;
  const year = Math.floor(absoluteMonth / 12);
  const month = (absoluteMonth % 12 + 12) % 12 + 1;
  const day = Math.min(origin.day, daysInMonth(year, month));
  return { year, month, day };
}

export function getDefaultEndDate(birthDate: CalendarDate): CalendarDate {
  return birthdayForAge(birthDate, DEFAULT_LIFESPAN_YEARS);
}

export function getMaxEndDate(birthDate: CalendarDate): CalendarDate {
  return birthdayForAge(birthDate, MAX_LIFESPAN_YEARS);
}

export function getBoxStatus(
  startDay: number,
  endExclusiveDay: number,
  todayDay: number
): BoxStatus {
  if (endExclusiveDay <= todayDay) return 'lived';
  if (startDay <= todayDay && todayDay < endExclusiveDay) return 'current';
  return 'future';
}

export function calculateAgeBreakdown(
  birthDate: CalendarDate,
  today: CalendarDate
): AgeBreakdown {
  if (compareDates(today, birthDate) < 0) {
    return { years: 0, months: 0, days: 0 };
  }

  let years = today.year - birthDate.year;
  if (compareDates(birthdayForAge(birthDate, years), today) > 0) {
    years -= 1;
  }

  let months = 0;
  for (let m = 1; m < 12; m += 1) {
    const candidate = addMonthsFromOrigin(birthDate, years * 12 + m);
    if (compareDates(candidate, today) <= 0) {
      months = m;
    } else {
      break;
    }
  }

  const anchor = addMonthsFromOrigin(birthDate, years * 12 + months);
  const days = diffDays(anchor, today);
  return { years, months, days };
}

const STAGE_DEFINITIONS: ReadonlyArray<{
  id: LifeStage['id'];
  label: string;
  startAge: number;
  endAge: number;
  shade: string;
  textShade: string;
}> = [
  {
    id: 'early',
    label: 'Early Years 0–5',
    startAge: 0,
    endAge: 5,
    shade: '#9a9a9a',
    textShade: '#525252',
  },
  {
    id: 'school',
    label: 'School 6–17',
    startAge: 6,
    endAge: 17,
    shade: '#737373',
    textShade: '#3d3d3d',
  },
  {
    id: 'college',
    label: 'College 18–21',
    startAge: 18,
    endAge: 21,
    shade: '#525252',
    textShade: '#262626',
  },
  {
    id: 'career',
    label: 'Career 22–59',
    startAge: 22,
    endAge: 59,
    shade: '#1f1f1f',
    textShade: '#141414',
  },
  {
    id: 'retirement',
    label: 'Retirement 60+',
    startAge: 60,
    endAge: Number.POSITIVE_INFINITY,
    shade: '#6e6e6e',
    textShade: '#404040',
  },
];

/**
 * Return life stages clipped to the final age index present on the map.
 */
export function getLifeStages(maxAge: number): LifeStage[] {
  if (maxAge < 0) return [];
  return STAGE_DEFINITIONS.filter((stage) => stage.startAge <= maxAge).map(
    (stage) => ({
      id: stage.id,
      label: stage.label,
      startAge: stage.startAge,
      endAge: Math.min(stage.endAge, maxAge),
      shade: stage.shade,
      textShade: stage.textShade,
    })
  );
}

/**
 * Generate the full Life Map dataset for a given view mode.
 * endDate is strictly exclusive: no box starts on or after endDate.
 */
export function generateLifeMap(
  birthDate: CalendarDate,
  endDate: CalendarDate,
  view: ViewMode,
  today: CalendarDate = getTodayCalendarDate()
): LifeMapData {
  const years: YearRow[] = [];
  const birthDayNum = toDayNumber(birthDate);
  const endDayNum = toDayNumber(endDate);
  const todayDayNum = toDayNumber(today);

  let boxIndex = 0;
  let unitsLived = 0;
  let unitsCurrent = 0;
  let unitsRemaining = 0;
  let currentBox: LifeBox | null = null;

  if (birthDayNum < endDayNum) {
    for (let age = 0; age <= MAX_LIFESPAN_YEARS; age += 1) {
      const yearStart = birthdayForAge(birthDate, age);
      const yearStartDay = toDayNumber(yearStart);
      if (yearStartDay >= endDayNum) break;

      const nextBirthday = birthdayForAge(birthDate, age + 1);
      const nextBirthdayDay = toDayNumber(nextBirthday);
      const yearEndExclusiveDay = Math.min(nextBirthdayDay, endDayNum);
      const yearEndExclusive =
        yearEndExclusiveDay === nextBirthdayDay ? nextBirthday : endDate;

      const boxes: LifeBox[] = [];

      if (view === 'months') {
        for (let m = 0; m < 12; m += 1) {
          const globalMonth = age * 12 + m;
          const start = addMonthsFromOrigin(birthDate, globalMonth);
          const startDay = toDayNumber(start);
          if (startDay >= endDayNum) break;

          const rawEnd = addMonthsFromOrigin(birthDate, globalMonth + 1);
          const rawEndDay = toDayNumber(rawEnd);
          const endExclDay = Math.min(rawEndDay, endDayNum);
          const endExclusive = endExclDay === rawEndDay ? rawEnd : endDate;
          const endInclusive = fromDayNumber(endExclDay - 1);
          const status = getBoxStatus(startDay, endExclDay, todayDayNum);

          const box: LifeBox = {
            index: boxIndex++,
            age,
            unitIndex: m,
            start,
            endExclusive,
            endInclusive,
            status,
          };
          boxes.push(box);

          if (status === 'lived') unitsLived += 1;
          else if (status === 'current') {
            unitsCurrent += 1;
            currentBox = box;
          } else unitsRemaining += 1;
        }
      } else if (view === 'weeks') {
        for (let w = 0; w < 52; w += 1) {
          const startDay = yearStartDay + w * 7;
          if (startDay >= endDayNum) break;

          const start = fromDayNumber(startDay);
          // The 52nd box absorbs the remaining 1–2 days of the year (until next birthday).
          const rawEndDay =
            w < 51 ? yearStartDay + (w + 1) * 7 : nextBirthdayDay;
          const endExclDay = Math.min(rawEndDay, endDayNum);
          const endExclusive =
            endExclDay === nextBirthdayDay
              ? nextBirthday
              : endExclDay === endDayNum
                ? endDate
                : fromDayNumber(endExclDay);
          const endInclusive = fromDayNumber(endExclDay - 1);
          const status = getBoxStatus(startDay, endExclDay, todayDayNum);

          const box: LifeBox = {
            index: boxIndex++,
            age,
            unitIndex: w,
            start,
            endExclusive,
            endInclusive,
            status,
          };
          boxes.push(box);

          if (status === 'lived') unitsLived += 1;
          else if (status === 'current') {
            unitsCurrent += 1;
            currentBox = box;
          } else unitsRemaining += 1;
        }
      } else {
        // Days view: every calendar day in [yearStart, yearEndExclusive)
        const count = yearEndExclusiveDay - yearStartDay;
        for (let d = 0; d < count; d += 1) {
          const startDay = yearStartDay + d;
          const date = fromDayNumber(startDay);
          const endExclusive = fromDayNumber(startDay + 1);
          const status = getBoxStatus(startDay, startDay + 1, todayDayNum);

          const box: LifeBox = {
            index: boxIndex++,
            age,
            unitIndex: d,
            start: date,
            endExclusive,
            endInclusive: date,
            status,
          };
          boxes.push(box);

          if (status === 'lived') unitsLived += 1;
          else if (status === 'current') {
            unitsCurrent += 1;
            currentBox = box;
          } else unitsRemaining += 1;
        }
      }

      if (boxes.length > 0) {
        years.push({
          age,
          start: yearStart,
          endExclusive: yearEndExclusive,
          boxes,
        });
      }
    }
  }

  const totalDays = Math.max(0, endDayNum - birthDayNum);
  const rawDaysLived = todayDayNum - birthDayNum;
  const daysLived = Math.max(0, Math.min(totalDays, rawDaysLived));
  const daysRemaining = Math.max(0, totalDays - daysLived);
  const percentLived =
    totalDays > 0 ? Math.min(100, Math.max(0, (daysLived / totalDays) * 100)) : 0;

  const stats: LifeStats = {
    currentAge: calculateAgeBreakdown(birthDate, today),
    unitsLived,
    unitsCurrent,
    unitsRemaining,
    totalUnits: boxIndex,
    percentLived,
    daysLived,
    daysRemaining,
    totalDays,
    view,
  };

  const maxAge = years.length > 0 ? years[years.length - 1].age : -1;

  return {
    view,
    years,
    totalBoxes: boxIndex,
    currentBox,
    stages: getLifeStages(maxAge),
    stats,
    maxAge,
  };
}

export function formatBoxDateRange(box: LifeBox, view: ViewMode): string {
  if (view === 'days' || compareDates(box.start, box.endInclusive) === 0) {
    return formatDisplayDate(box.start);
  }
  return `${formatDisplayDate(box.start)} – ${formatDisplayDate(box.endInclusive)}`;
}

export function formatStatusLabel(status: BoxStatus): string {
  if (status === 'lived') return 'Lived';
  if (status === 'current') return 'Current';
  return 'Future';
}

export function formatUnitWord(view: ViewMode, count: number): string {
  const singular =
    view === 'days' ? 'day' : view === 'weeks' ? 'week' : 'month';
  return count === 1 ? singular : `${singular}s`;
}

// ---------------------------------------------------------------------------
// Profile validation helpers (pure, calendar-date accurate)
// ---------------------------------------------------------------------------

export function validateName(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return 'Please enter your name.';
  if (trimmed.length > MAX_NAME_LENGTH) {
    return `Name must be ${MAX_NAME_LENGTH} characters or fewer.`;
  }
  return null;
}

export function validateBirthDate(
  raw: string,
  today: CalendarDate = getTodayCalendarDate()
): string | null {
  if (!raw.trim()) return 'Please choose your birth date.';
  const parsed = parseCalendarDate(raw);
  if (!parsed) return 'Please enter a valid calendar date.';
  if (compareDates(parsed, today) > 0) {
    return 'Birth date cannot be in the future.';
  }
  return null;
}

export function validateEndDate(
  raw: string,
  birthDateIso: string,
  today: CalendarDate = getTodayCalendarDate()
): string | null {
  if (!raw.trim()) return 'Please choose an expected end date.';
  const endDate = parseCalendarDate(raw);
  if (!endDate) return 'Please enter a valid calendar date.';
  const birthDate = parseCalendarDate(birthDateIso);
  if (!birthDate) return 'Please enter a valid birth date first.';
  if (compareDates(endDate, today) <= 0) {
    return 'End date must be after today.';
  }
  const maxEnd = getMaxEndDate(birthDate);
  if (compareDates(endDate, maxEnd) > 0) {
    return `End date cannot be more than ${MAX_LIFESPAN_YEARS} years after birth (${formatDisplayDate(maxEnd)}).`;
  }
  return null;
}
