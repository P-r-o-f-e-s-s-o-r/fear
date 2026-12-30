import { describe, expect, it } from 'vitest';
import {
  BACKUP_SCHEMA,
  BACKUP_VERSION,
  createBackupPayload,
  parseAndValidateBackup,
} from './backup';
import { parseCalendarDate } from './lifeDates';
import type { NotesMap, UserProfile } from '../types/lifeMap';

const TODAY = parseCalendarDate('2026-12-30')!;

const SAMPLE_PROFILE: UserProfile = {
  name: 'Maya',
  birthDate: '2000-01-01',
  endDate: '2080-01-01',
};

const SAMPLE_NOTES: NotesMap = {
  'weeks:2024-05-06': {
    id: 'weeks:2024-05-06',
    view: 'weeks',
    startISO: '2024-05-06',
    endISO: '2024-05-12',
    age: 24,
    unitIndex: 18,
    category: 'milestone',
    title: 'Graduated university',
    text: 'Four years finished.',
    updatedAt: '2026-12-30T10:00:00.000Z',
  },
  'days:2030-01-01': {
    id: 'days:2030-01-01',
    view: 'days',
    startISO: '2030-01-01',
    endISO: '2030-01-01',
    age: 30,
    unitIndex: 0,
    category: 'goal',
    title: 'Turn 30 in Kyoto',
    text: '',
    updatedAt: '2026-12-30T10:01:00.000Z',
  },
};

describe('backup export/import', () => {
  it('round-trips profile, all notes across views, and view preference', () => {
    const payload = createBackupPayload(SAMPLE_PROFILE, SAMPLE_NOTES, 'months');
    const serialized = JSON.stringify(payload);
    const result = parseAndValidateBackup(serialized, TODAY);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.notesCount).toBe(2);
    expect(result.backup.schema).toBe(BACKUP_SCHEMA);
    expect(result.backup.version).toBe(BACKUP_VERSION);
    expect(result.backup.profile).toEqual(SAMPLE_PROFILE);
    expect(result.backup.preferences.view).toBe('months');
    expect(result.backup.notes['weeks:2024-05-06'].title).toBe(
      'Graduated university'
    );
    expect(result.backup.notes['days:2030-01-01'].category).toBe('goal');
  });

  it('rejects malformed JSON and unsupported schema', () => {
    expect(parseAndValidateBackup('{not json', TODAY).ok).toBe(false);
    expect(
      parseAndValidateBackup(JSON.stringify({ schema: 'other', version: 1 }), TODAY).ok
    ).toBe(false);
  });

  it('rejects invalid profile dates', () => {
    const futureBirth = createBackupPayload(
      { ...SAMPLE_PROFILE, birthDate: '2090-01-01' },
      {},
      'weeks'
    );
    expect(parseAndValidateBackup(JSON.stringify(futureBirth), TODAY).ok).toBe(false);

    const pastEnd = createBackupPayload(
      { ...SAMPLE_PROFILE, endDate: '2026-01-01' },
      {},
      'weeks'
    );
    expect(parseAndValidateBackup(JSON.stringify(pastEnd), TODAY).ok).toBe(false);
  });

  it('rejects corrupted note entries', () => {
    const bad = {
      schema: BACKUP_SCHEMA,
      version: BACKUP_VERSION,
      exportedAt: '2026-12-30T00:00:00.000Z',
      profile: SAMPLE_PROFILE,
      notes: {
        bad: { view: 'weeks', category: 'invalid', title: 'Oops' },
      },
      preferences: { view: 'weeks' },
    };
    expect(parseAndValidateBackup(JSON.stringify(bad), TODAY).ok).toBe(false);
  });

  it('defaults view preference to weeks when omitted', () => {
    const minimal = {
      schema: BACKUP_SCHEMA,
      version: BACKUP_VERSION,
      exportedAt: '2026-12-30T00:00:00.000Z',
      profile: SAMPLE_PROFILE,
      notes: {},
    };
    const result = parseAndValidateBackup(JSON.stringify(minimal), TODAY);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.backup.preferences.view).toBe('weeks');
    expect(result.notesCount).toBe(0);
  });
});
