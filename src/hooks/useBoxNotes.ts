import { useCallback, useState } from 'react';
import type {
  BoxNote,
  LifeBox,
  NoteCategory,
  NotesMap,
  ViewMode,
} from '../types/lifeMap';
import { formatISODate } from '../lib/lifeDates';
import {
  clearNotes,
  getNoteIdForBox,
  loadNotes,
  MAX_NOTE_TEXT_LENGTH,
  MAX_NOTE_TITLE_LENGTH,
  saveNotes,
} from '../lib/notesStorage';

export function useBoxNotes() {
  const [notes, setNotes] = useState<NotesMap>(() => loadNotes());

  const upsertNote = useCallback(
    (
      view: ViewMode,
      box: LifeBox,
      payload: { title: string; text: string; category: NoteCategory }
    ) => {
      const id = getNoteIdForBox(view, box);
      const nextNote: BoxNote = {
        id,
        view,
        startISO: formatISODate(box.start),
        endISO: formatISODate(box.endInclusive),
        age: box.age,
        unitIndex: box.unitIndex,
        category: payload.category,
        title: payload.title.trim().slice(0, MAX_NOTE_TITLE_LENGTH),
        text: payload.text.trim().slice(0, MAX_NOTE_TEXT_LENGTH),
        updatedAt: new Date().toISOString(),
      };
      setNotes((prev) => {
        const updated = { ...prev, [id]: nextNote };
        saveNotes(updated);
        return updated;
      });
    },
    []
  );

  const deleteNote = useCallback((id: string) => {
    setNotes((prev) => {
      if (!prev[id]) return prev;
      const updated = { ...prev };
      delete updated[id];
      saveNotes(updated);
      return updated;
    });
  }, []);

  const replaceNotes = useCallback((next: NotesMap) => {
    const copy = { ...next };
    saveNotes(copy);
    setNotes(copy);
  }, []);

  const resetNotes = useCallback(() => {
    clearNotes();
    setNotes({});
  }, []);

  return { notes, upsertNote, deleteNote, replaceNotes, resetNotes };
}
