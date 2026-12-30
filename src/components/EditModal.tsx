import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import type { NotesMap, UserProfile, ViewMode } from '../types/lifeMap';
import {
  addDays,
  formatISODate,
  getDefaultEndDate,
  getMaxEndDate,
  getTodayCalendarDate,
  MAX_NAME_LENGTH,
  parseCalendarDate,
  validateBirthDate,
  validateEndDate,
  validateName,
} from '../lib/lifeDates';
import {
  downloadBackupJson,
  type LifeMapBackup,
  MAX_BACKUP_FILE_BYTES,
  parseAndValidateBackup,
} from '../lib/backup';
import { useReducedMotion } from '../hooks/useReducedMotion';

interface EditModalProps {
  profile: UserProfile;
  notes: NotesMap;
  view: ViewMode;
  onSave: (next: UserProfile) => void;
  onImportBackup: (backup: LifeMapBackup) => void;
  onClose: () => void;
}

export function EditModal({
  profile,
  notes,
  view,
  onSave,
  onImportBackup,
  onClose,
}: EditModalProps) {
  const reducedMotion = useReducedMotion();
  const [closing, setClosing] = useState(false);
  const closeTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [name, setName] = useState(profile.name);
  const [birthDate, setBirthDate] = useState(profile.birthDate);
  const [endDate, setEndDate] = useState(profile.endDate);
  const [errors, setErrors] = useState<{
    name?: string | null;
    birthDate?: string | null;
    endDate?: string | null;
  }>({});
  const [pendingImport, setPendingImport] = useState<{
    backup: LifeMapBackup;
    notesCount: number;
  } | null>(null);
  const [backupStatus, setBackupStatus] = useState<{
    message: string;
    isError: boolean;
  } | null>(null);

  const nameRef = useRef<HTMLInputElement | null>(null);
  const today = getTodayCalendarDate();
  const todayIso = formatISODate(today);
  const minEndIso = formatISODate(addDays(today, 1));
  const parsedBirth = parseCalendarDate(birthDate);
  const maxEndIso = parsedBirth
    ? formatISODate(getMaxEndDate(parsedBirth))
    : undefined;
  const notesCount = Object.keys(notes).length;

  const requestClose = () => {
    if (reducedMotion || closing) {
      onClose();
      return;
    }
    setClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      onClose();
    }, 155);
  };

  useEffect(() => {
    nameRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (closeTimerRef.current !== null)
        window.clearTimeout(closeTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const nameErr = validateName(name);
    const birthErr = validateBirthDate(birthDate, today);
    const endErr = birthErr
      ? null
      : validateEndDate(endDate, birthDate, today);

    if (nameErr || birthErr || endErr) {
      setErrors({ name: nameErr, birthDate: birthErr, endDate: endErr });
      return;
    }

    onSave({
      name: name.trim(),
      birthDate,
      endDate,
    });
    requestClose();
  };

  const handleSetDefault80 = () => {
    const parsed = parseCalendarDate(birthDate);
    if (!parsed) return;
    setEndDate(formatISODate(getDefaultEndDate(parsed)));
    setErrors((prev) => ({ ...prev, endDate: null }));
  };

  const handleExport = () => {
    downloadBackupJson(profile, notes, view);
    setPendingImport(null);
    setBackupStatus({
      message: `Exported profile, ${notesCount} ${notesCount === 1 ? 'note' : 'notes'}, and active view.`,
      isError: false,
    });
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBackupStatus(null);
    setPendingImport(null);

    if (file.size > MAX_BACKUP_FILE_BYTES) {
      setBackupStatus({
        message: 'Backup file is too large (max 5 MB).',
        isError: true,
      });
      return;
    }

    try {
      const text = await file.text();
      const result = parseAndValidateBackup(text, today);
      if (!result.ok) {
        setBackupStatus({ message: result.error, isError: true });
        return;
      }
      setPendingImport({
        backup: result.backup,
        notesCount: result.notesCount,
      });
    } catch {
      setBackupStatus({
        message: 'Could not read the selected file.',
        isError: true,
      });
    }
  };

  const handleConfirmImport = () => {
    if (!pendingImport) return;
    const imported = pendingImport.backup;
    setPendingImport(null);
    onImportBackup(imported);
    requestClose();
  };

  return (
    <div
      className={`modal-backdrop ${closing ? 'is-closing' : ''}`}
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        className={`modal-dialog ${closing ? 'is-closing' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-modal-title"
      >
        <h2 id="edit-modal-title" className="modal-title">
          Edit details
        </h2>
        <p className="modal-desc">
          Update your name or dates. Your map recalculates immediately.
        </p>

        <form onSubmit={handleSubmit} noValidate>
          <div className="modal-field">
            <label htmlFor="edit-name" className="modal-label">
              Name
            </label>
            <input
              ref={nameRef}
              id="edit-name"
              type="text"
              className="field-input"
              value={name}
              maxLength={MAX_NAME_LENGTH}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'edit-name-err' : undefined}
              onChange={(e) => {
                setName(e.target.value);
                if (errors.name) setErrors((p) => ({ ...p, name: null }));
              }}
            />
            <div className="field-meta">
              {errors.name ? (
                <p id="edit-name-err" className="field-error" role="alert">
                  {errors.name}
                </p>
              ) : (
                <span />
              )}
              <span className="field-counter">
                {name.length}/{MAX_NAME_LENGTH}
              </span>
            </div>
          </div>

          <div className="modal-field">
            <label htmlFor="edit-birth" className="modal-label">
              Birth date
            </label>
            <input
              id="edit-birth"
              type="date"
              className="field-input field-input--date"
              value={birthDate}
              max={todayIso}
              aria-invalid={Boolean(errors.birthDate)}
              aria-describedby={errors.birthDate ? 'edit-birth-err' : undefined}
              onChange={(e) => {
                setBirthDate(e.target.value);
                if (errors.birthDate)
                  setErrors((p) => ({ ...p, birthDate: null }));
              }}
            />
            {errors.birthDate && (
              <div className="field-meta">
                <p id="edit-birth-err" className="field-error" role="alert">
                  {errors.birthDate}
                </p>
              </div>
            )}
          </div>

          <div className="modal-field">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '0.35rem',
              }}
            >
              <label
                htmlFor="edit-end"
                className="modal-label"
                style={{ marginBottom: 0 }}
              >
                Expected end date
              </label>
              <button
                type="button"
                className="btn btn-ghost"
                style={{
                  minHeight: '24px',
                  padding: '0 0.4rem',
                  fontSize: '0.72rem',
                }}
                onClick={handleSetDefault80}
                disabled={!parsedBirth}
              >
                Use +80 years
              </button>
            </div>
            <input
              id="edit-end"
              type="date"
              className="field-input field-input--date"
              value={endDate}
              min={minEndIso}
              max={maxEndIso}
              aria-invalid={Boolean(errors.endDate)}
              aria-describedby={errors.endDate ? 'edit-end-err' : undefined}
              onChange={(e) => {
                setEndDate(e.target.value);
                if (errors.endDate) setErrors((p) => ({ ...p, endDate: null }));
              }}
            />
            {errors.endDate && (
              <div className="field-meta">
                <p id="edit-end-err" className="field-error" role="alert">
                  {errors.endDate}
                </p>
              </div>
            )}
          </div>

          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={requestClose}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Save changes
            </button>
          </div>
        </form>

        <section className="backup-section" aria-label="Backup and restore">
          <div className="backup-header">
            <h3 className="backup-title">Backup &amp; Transfer</h3>
            <span className="stat-sub">
              {notesCount} {notesCount === 1 ? 'note' : 'notes'}
            </span>
          </div>
          <p className="backup-desc">
            Export your profile, all notes &amp; goals across Days, Weeks, and
            Months, and active view as a JSON file to move between devices.
          </p>

          <div className="backup-buttons">
            <button type="button" className="btn" onClick={handleExport}>
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M8 2.5v7.5m0 0L5 7m3 3l3-3M2.5 11.5v2h11v-2"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>Export data</span>
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => fileInputRef.current?.click()}
            >
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M8 10V2.5m0 0L5 5.5m3-3l3 3M2.5 11.5v2h11v-2"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>Import data</span>
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileChange}
            hidden
          />

          {pendingImport && (
            <div className="backup-confirm" role="alert">
              <p className="backup-confirm-text">
                Replace current data with{' '}
                <strong>{pendingImport.backup.profile.name}</strong>&rsquo;s
                backup ({pendingImport.notesCount}{' '}
                {pendingImport.notesCount === 1 ? 'note' : 'notes'},{' '}
                {pendingImport.backup.preferences.view} view)?
              </p>
              <div className="backup-confirm-actions">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setPendingImport(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleConfirmImport}
                >
                  Replace &amp; import
                </button>
              </div>
            </div>
          )}

          {backupStatus && (
            <p
              className={`backup-status ${backupStatus.isError ? 'backup-status--error' : ''}`}
              role={backupStatus.isError ? 'alert' : 'status'}
            >
              {backupStatus.message}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
