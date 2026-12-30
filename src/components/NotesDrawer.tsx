import { useEffect, useMemo, useRef, useState } from 'react';
import type { BoxNote, NotesMap } from '../types/lifeMap';
import { formatDisplayDate, parseCalendarDate } from '../lib/lifeDates';
import { useReducedMotion } from '../hooks/useReducedMotion';

interface NotesDrawerProps {
  notes: NotesMap;
  onSelectNote: (note: BoxNote) => void;
  onClose: () => void;
}

export function NotesDrawer({
  notes,
  onSelectNote,
  onClose,
}: NotesDrawerProps) {
  const reducedMotion = useReducedMotion();
  const [closing, setClosing] = useState(false);
  const timerRef = useRef<number | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  const sortedNotes = useMemo(
    () =>
      Object.values(notes).sort((a, b) => a.startISO.localeCompare(b.startISO)),
    [notes]
  );

  const runClose = (action: () => void) => {
    if (reducedMotion || closing) {
      action();
      return;
    }
    setClosing(true);
    timerRef.current = window.setTimeout(action, 175);
  };

  useEffect(() => {
    closeBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') runClose(onClose);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className={`drawer-backdrop ${closing ? 'is-closing' : ''}`}
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) runClose(onClose);
      }}
    >
      <aside
        className={`drawer-panel ${closing ? 'is-closing' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="notes-drawer-title"
      >
        <div className="drawer-header">
          <div>
            <h2 id="notes-drawer-title" className="drawer-title">
              Milestones &amp; Goals
            </h2>
            <p className="stat-sub" style={{ margin: '0.15rem 0 0' }}>
              {sortedNotes.length} {sortedNotes.length === 1 ? 'note' : 'notes'} saved
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="btn btn-ghost"
            onClick={() => runClose(onClose)}
            aria-label="Close notes list"
          >
            Close
          </button>
        </div>

        <div className="drawer-body">
          {sortedNotes.length === 0 ? (
            <p className="drawer-empty">
              No notes yet. Click any box on your map to mark a milestone, goal,
              or memory.
            </p>
          ) : (
            sortedNotes.map((note, idx) => {
              const sDate = parseCalendarDate(note.startISO);
              const eDate = parseCalendarDate(note.endISO);
              const range =
                sDate && eDate && note.startISO !== note.endISO
                  ? `${formatDisplayDate(sDate)} – ${formatDisplayDate(eDate)}`
                  : sDate
                    ? formatDisplayDate(sDate)
                    : note.startISO;

              return (
                <button
                  key={note.id}
                  type="button"
                  className="note-list-card"
                  style={{ animationDelay: `${Math.min(idx, 8) * 35}ms` }}
                  onClick={() => runClose(() => onSelectNote(note))}
                >
                  <div className="note-list-meta">
                    <span className="note-list-cat">{note.category}</span>
                    <span>{note.view}</span>
                    <span>· Age {note.age}</span>
                  </div>
                  <p className="note-list-title">{note.title}</p>
                  <p className="stat-sub" style={{ margin: '0.2rem 0 0' }}>
                    {range}
                  </p>
                  {note.text && <p className="note-list-text">{note.text}</p>}
                </button>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
