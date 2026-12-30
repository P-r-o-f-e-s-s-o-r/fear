/**
 * Pure calendar date with no time-of-day or timezone component.
 * month is 1-indexed (1–12), day is 1-indexed (1–31).
 */
export interface CalendarDate {
  year: number;
  month: number;
  day: number;
}

export type ViewMode = 'days' | 'weeks' | 'months';

export type BoxStatus = 'lived' | 'current' | 'future';

export type NoteCategory = 'milestone' | 'goal' | 'memory';

export interface BoxNote {
  /** Storage key: `${view}:${startISO}` */
  id: string;
  view: ViewMode;
  /** ISO calendar string YYYY-MM-DD (box start date) */
  startISO: string;
  /** Inclusive end ISO string YYYY-MM-DD (for range display) */
  endISO: string;
  age: number;
  unitIndex: number;
  category: NoteCategory;
  title: string;
  text: string;
  updatedAt: string;
}

export type NotesMap = Record<string, BoxNote>;

export interface UserProfile {
  name: string;
  /** ISO calendar string YYYY-MM-DD */
  birthDate: string;
  /** ISO calendar string YYYY-MM-DD (exclusive end of life map) */
  endDate: string;
}

export interface LifeBox {
  /** Zero-based index across the entire map */
  index: number;
  /** Zero-based age year (0 = birth year) */
  age: number;
  /** Zero-based index within the age year (0..365 for days, 0..51 for weeks, 0..11 for months) */
  unitIndex: number;
  /** Inclusive start date of this box */
  start: CalendarDate;
  /** Exclusive upper bound of this box (already clamped to map endDate) */
  endExclusive: CalendarDate;
  /** Inclusive display end date (endExclusive - 1 day) */
  endInclusive: CalendarDate;
  status: BoxStatus;
}

export interface YearRow {
  age: number;
  start: CalendarDate;
  endExclusive: CalendarDate;
  boxes: LifeBox[];
}

export interface LifeStage {
  id: 'early' | 'school' | 'college' | 'career' | 'retirement';
  label: string;
  startAge: number;
  /** Inclusive end age on the map (clamped to max age shown) */
  endAge: number;
  /** Monochrome shade token for bracket distinction (never colour) */
  shade: string;
  textShade: string;
}

export interface AgeBreakdown {
  years: number;
  months: number;
  days: number;
}

export interface LifeStats {
  currentAge: AgeBreakdown;
  unitsLived: number;
  unitsCurrent: number;
  unitsRemaining: number;
  totalUnits: number;
  /** 0–100 based on exact elapsed calendar days / total calendar days */
  percentLived: number;
  daysLived: number;
  daysRemaining: number;
  totalDays: number;
  view: ViewMode;
}

export interface LifeMapData {
  view: ViewMode;
  years: YearRow[];
  totalBoxes: number;
  currentBox: LifeBox | null;
  stages: LifeStage[];
  stats: LifeStats;
  /** Maximum age index rendered (years[years.length - 1]?.age ?? 0) */
  maxAge: number;
}
