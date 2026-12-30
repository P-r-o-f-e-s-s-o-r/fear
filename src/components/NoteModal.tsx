import { FormEvent, useEffect, useRef, useState } from 'react';
import type {
  BoxNote,
  LifeBox,
  NoteCategory,
  ViewMode,
} from '../types/lifeMap';
import { formatBoxDateRange, formatStatusLabel } from '../lib/lifeDates';
import {
  MAX_NOTE_TEXT_LENGTH,
  MAX_NOTE_TITLE_LENGTH,
} from '../lib/notesStorage';
import { useReducedMotion } from '../hooks/useReducedMotion';

interface NoteModalProps {
  box: LifeBox;
  view: ViewMode;
  existingNote: BoxNote | null;
  onSave: (payload: {
    title: string;
    text: string;
    category: NoteCategory;
  }) => void;
  onDelete?: () => void;
  onClose: () => void;
}

const CATEGORIES: ReadonlyArray<{ id: NoteCategory; label: string }> = [
  { id: 'milestone', label: 'Milestone' },
  { id: 'goal', label: 'Goal' },
  { id: 'memory', label: 'Memory' },
];

export function NoteModal({
  box,
  view,
  existingNote,
  onSave,
  onDelete,
  onClose,
}: NoteModalProps) {
  const reducedMotion = useReducedMotion();
  const [closing, setClosing] = useState(false);
  const timerRef = useRef<number | null>(null);
  const titleRef = useRef<HTMLInputElement | null>(null);

  const [category, setCategory] = useState<NoteCategory>(
    existingNote?.category ?? (box.status === 'future' ? 'goal' : 'milestone')
  );
  const [title, setTitle] = useState(existingNote?.title ?? '');
  const [text, setText] = useState(existingNote?.text ?? '');
  const [error, setError] = useState<string | null>(null);

  const runClose = (action: () => void) => {
    if (reducedMotion || closing) {
      action();
      return;
    }
    setClosing(true);
    timerRef.current = window.setTimeout(action, 155);
  };

  useEffect(() => {
    titleRef.current?.focus();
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

  const unitLabel =
    view === 'days'
      ? `Day ${box.unitIndex + 1}`
      : view === 'weeks'
        ? `Week ${box.unitIndex + 1}`
        : `Month ${box.unitIndex + 1}`;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please add a short title for this note.');
      titleRef.current?.focus();
      return;
    }
    runClose(() => {
      onSave({
        title: title.trim(),
        text: text.trim(),
        category,
      });
    });
  };

  return (
    <div
      className={`modal-backdrop ${closing ? 'is-closing' : ''}`}
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) runClose(onClose);
      }}
    >
      <div
        className={`modal-dialog ${closing ? 'is-closing' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="note-modal-title"
      >
        <h2 id="note-modal-title" className="modal-title">
          {existingNote ? 'Edit note' : 'Add a note'}
        </h2>

        <div className="note-box-meta">
          <span
            className={`box-tooltip-status box-tooltip-status--${box.status}`}
            style={{ marginBottom: 0 }}
          >
            {formatStatusLabel(box.status)}
          </span>
          <span>{formatBoxDateRange(box, view)}</span>
          <span>· Age {box.age} · {unitLabel}</span>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className="modal-field">
            <span className="modal-label">Type</span>
            <div className="category-pills" role="group" aria-label="Note type">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={`category-pill ${
                    category === cat.id ? 'is-active' : ''
                  }`}
                  aria-pressed={category === cat.id}
                  onClick={() => setCategory(cat.id)}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          <div className="modal-field">
            <label htmlFor="note-title" className="modal-label">
              Title
            </label>
            <input
              ref={titleRef}
              id="note-title"
              type="text"
              className="field-input"
              maxLength={MAX_NOTE_TITLE_LENGTH}
              value={title}
              placeholder={
                category === 'goal'
                  ? 'e.g. Launch my first product'
                  : category === 'memory'
                    ? 'e.g. Trip to the mountains'
                    : 'e.g. Graduated from university'
              }
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'note-title-err' : undefined}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError(null);
              }}
            />
            <div className="field-meta">
              {error ? (
                <p id="note-title-err" className="field-error" role="alert">
                  {error}
                </p>
              ) : (
                <span />
              )}
              <span className="field-counter">
                {title.length}/{MAX_NOTE_TITLE_LENGTH}
              </span>
            </div>
          </div>

          <div className="modal-field">
            <label htmlFor="note-text" className="modal-label">
              Details <span style={{ color: 'var(--color-text-muted)', fontWeight: 400 }}>(optional)</span>
            </label>
            <textarea
              id="note-text"
              className="modal-textarea"
              maxLength={MAX_NOTE_TEXT_LENGTH}
              value={text}
              placeholder="Why does this moment or goal matter?"
              onChange={(e) => setText(e.target.value)}
            />
            <div className="field-meta">
              <span />
              <span className="field-counter">
                {text.length}/{MAX_NOTE_TEXT_LENGTH}
              </span>
            </div>
          </div>

          <div
            className={`modal-actions ${
              existingNote && onDelete ? 'modal-actions--split' : ''
            }`}
          >
            {existingNote && onDelete && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => runClose(onDelete)}
              >
                Delete
              </button>
            )}
            <div className="modal-actions-right">
              <button
                type="button"
                className="btn"
                onClick={() => runClose(onClose)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Save note
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
