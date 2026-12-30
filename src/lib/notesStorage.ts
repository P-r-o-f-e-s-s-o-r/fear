import type { BoxNote, LifeBox, NotesMap, ViewMode } from '../types/lifeMap';
import { formatISODate } from './lifeDates';

const NOTES_STORAGE_KEY = 'life-map:notes:v1';

export const MAX_NOTE_TITLE_LENGTH = 60;
export const MAX_NOTE_TEXT_LENGTH = 500;

export function makeNoteId(view: ViewMode, startISO: string): string {
  return `${view}:${startISO}`;
}

export function getNoteIdForBox(view: ViewMode, box: LifeBox): string {
  return makeNoteId(view, formatISODate(box.start));
}

export function loadNotes(): NotesMap {
  try {
    const raw = window.localStorage.getItem(NOTES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const clean: NotesMap = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue;
      const n = value as Partial<BoxNote>;
      if (
        typeof n.title === 'string' &&
        typeof n.startISO === 'string' &&
        typeof n.endISO === 'string' &&
        (n.view === 'days' || n.view === 'weeks' || n.view === 'months') &&
        (n.category === 'milestone' ||
          n.category === 'goal' ||
          n.category === 'memory') &&
        typeof n.age === 'number' &&
        typeof n.unitIndex === 'number'
      ) {
        clean[key] = {
          id: typeof n.id === 'string' ? n.id : key,
          view: n.view,
          startISO: n.startISO,
          endISO: n.endISO,
          age: n.age,
          unitIndex: n.unitIndex,
          category: n.category,
          title: n.title.slice(0, MAX_NOTE_TITLE_LENGTH),
          text: typeof n.text === 'string' ? n.text.slice(0, MAX_NOTE_TEXT_LENGTH) : '',
          updatedAt: typeof n.updatedAt === 'string' ? n.updatedAt : '',
        };
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveNotes(notes: NotesMap): void {
  try {
    window.localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(notes));
  } catch {
    // Ignore storage quota or privacy-mode failures cleanly.
  }
}

export function clearNotes(): void {
  try {
    window.localStorage.removeItem(NOTES_STORAGE_KEY);
  } catch {
    // Ignore storage failures cleanly.
  }
}
