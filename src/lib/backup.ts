import type {
  BoxNote,
  CalendarDate,
  NoteCategory,
  NotesMap,
  UserProfile,
  ViewMode,
} from '../types/lifeMap';
import {
  formatISODate,
  getTodayCalendarDate,
  parseCalendarDate,
  validateBirthDate,
  validateEndDate,
  validateName,
} from './lifeDates';
import {
  makeNoteId,
  MAX_NOTE_TEXT_LENGTH,
  MAX_NOTE_TITLE_LENGTH,
} from './notesStorage';

export const BACKUP_SCHEMA = 'life-map-backup' as const;
export const BACKUP_VERSION = 1 as const;
export const MAX_BACKUP_FILE_BYTES = 5 * 1024 * 1024; // 5 MB safety limit

export interface LifeMapBackup {
  schema: typeof BACKUP_SCHEMA;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  profile: UserProfile;
  notes: NotesMap;
  preferences: {
    view: ViewMode;
  };
}

export type BackupParseResult =
  | { ok: true; backup: LifeMapBackup; notesCount: number }
  | { ok: false; error: string };

function isViewMode(v: unknown): v is ViewMode {
  return v === 'days' || v === 'weeks' || v === 'months';
}

function isNoteCategory(v: unknown): v is NoteCategory {
  return v === 'milestone' || v === 'goal' || v === 'memory';
}

export function createBackupPayload(
  profile: UserProfile,
  notes: NotesMap,
  view: ViewMode = 'weeks'
): LifeMapBackup {
  return {
    schema: BACKUP_SCHEMA,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    profile: {
      name: profile.name.trim(),
      birthDate: profile.birthDate,
      endDate: profile.endDate,
    },
    notes: { ...notes },
    preferences: { view },
  };
}

export function parseAndValidateBackup(
  rawJson: string,
  today: CalendarDate = getTodayCalendarDate()
): BackupParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      ok: false,
      error: 'This file is not valid JSON. Please choose a Life Map backup file.',
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Backup file format is not recognized.' };
  }

  const obj = parsed as Partial<LifeMapBackup>;
  if (obj.schema !== BACKUP_SCHEMA || obj.version !== BACKUP_VERSION) {
    return {
      ok: false,
      error: 'This file is not a supported Life Map backup (expected v1).',
    };
  }

  // Validate profile
  const p = obj.profile;
  if (
    !p ||
    typeof p !== 'object' ||
    typeof p.name !== 'string' ||
    typeof p.birthDate !== 'string' ||
    typeof p.endDate !== 'string'
  ) {
    return { ok: false, error: 'Backup is missing valid profile details.' };
  }

  const cleanName = p.name.trim();
  const nameErr = validateName(cleanName);
  if (nameErr) return { ok: false, error: `Profile name invalid: ${nameErr}` };

  const birthErr = validateBirthDate(p.birthDate, today);
  if (birthErr) {
    return { ok: false, error: `Profile birth date invalid: ${birthErr}` };
  }

  const endErr = validateEndDate(p.endDate, p.birthDate, today);
  if (endErr) {
    return { ok: false, error: `Profile end date invalid: ${endErr}` };
  }

  // Validate notes (accept empty object; validate every entry strictly)
  const rawNotes = obj.notes;
  if (
    rawNotes !== undefined &&
    (!rawNotes || typeof rawNotes !== 'object' || Array.isArray(rawNotes))
  ) {
    return { ok: false, error: 'Backup notes section is corrupted.' };
  }

  const cleanNotes: NotesMap = {};
  if (rawNotes) {
    for (const value of Object.values(rawNotes as Record<string, unknown>)) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return { ok: false, error: 'One or more notes in the backup are invalid.' };
      }
      const n = value as Partial<BoxNote>;
      if (
        !isViewMode(n.view) ||
        !isNoteCategory(n.category) ||
        typeof n.startISO !== 'string' ||
        typeof n.endISO !== 'string' ||
        typeof n.title !== 'string' ||
        !parseCalendarDate(n.startISO) ||
        !parseCalendarDate(n.endISO) ||
        typeof n.age !== 'number' ||
        !Number.isInteger(n.age) ||
        n.age < 0 ||
        typeof n.unitIndex !== 'number' ||
        !Number.isInteger(n.unitIndex) ||
        n.unitIndex < 0
      ) {
        return {
          ok: false,
          error: 'One or more notes in the backup contain invalid fields.',
        };
      }

      const trimmedTitle = n.title.trim().slice(0, MAX_NOTE_TITLE_LENGTH);
      if (!trimmedTitle) continue;

      const id = makeNoteId(n.view, n.startISO);
      cleanNotes[id] = {
        id,
        view: n.view,
        startISO: n.startISO,
        endISO: n.endISO,
        age: n.age,
        unitIndex: n.unitIndex,
        category: n.category,
        title: trimmedTitle,
        text:
          typeof n.text === 'string'
            ? n.text.trim().slice(0, MAX_NOTE_TEXT_LENGTH)
            : '',
        updatedAt:
          typeof n.updatedAt === 'string'
            ? n.updatedAt
            : new Date().toISOString(),
      };
    }
  }

  const prefView =
    obj.preferences && isViewMode(obj.preferences.view)
      ? obj.preferences.view
      : 'weeks';

  return {
    ok: true,
    notesCount: Object.keys(cleanNotes).length,
    backup: {
      schema: BACKUP_SCHEMA,
      version: BACKUP_VERSION,
      exportedAt:
        typeof obj.exportedAt === 'string'
          ? obj.exportedAt
          : new Date().toISOString(),
      profile: {
        name: cleanName,
        birthDate: p.birthDate,
        endDate: p.endDate,
      },
      notes: cleanNotes,
      preferences: {
        view: prefView,
      },
    },
  };
}

export function downloadBackupJson(
  profile: UserProfile,
  notes: NotesMap,
  view: ViewMode
): void {
  const payload = createBackupPayload(profile, notes, view);
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const safeName = profile.name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const dateStamp = formatISODate(getTodayCalendarDate());

  const link = document.createElement('a');
  link.href = url;
  link.download = `${safeName || 'life-map'}-backup-${dateStamp}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
}
