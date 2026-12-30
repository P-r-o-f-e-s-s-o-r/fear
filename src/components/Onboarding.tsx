import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import type { UserProfile } from '../types/lifeMap';
import {
  formatISODate,
  getDefaultEndDate,
  getMaxEndDate,
  getTodayCalendarDate,
  MAX_NAME_LENGTH,
  parseCalendarDate,
  validateBirthDate,
  validateEndDate,
  validateName,
  addDays,
} from '../lib/lifeDates';
import {
  type LifeMapBackup,
  MAX_BACKUP_FILE_BYTES,
  parseAndValidateBackup,
} from '../lib/backup';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { DeveloperFooter } from './DeveloperFooter';

interface OnboardingProps {
  onComplete: (profile: UserProfile) => void;
  onImportBackup: (backup: LifeMapBackup) => void;
}

type Step = 0 | 1 | 2;

export function Onboarding({ onComplete, onImportBackup }: OnboardingProps) {
  const reducedMotion = useReducedMotion();
  const [step, setStep] = useState<Step>(0);
  const [exiting, setExiting] = useState(false);

  const [name, setName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [endDateTouched, setEndDateTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const timerRef = useRef<number | null>(null);

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    if (file.size > MAX_BACKUP_FILE_BYTES) {
      setImportError('Backup file is too large (max 5 MB).');
      return;
    }
    try {
      const text = await file.text();
      const result = parseAndValidateBackup(text, getTodayCalendarDate());
      if (!result.ok) {
        setImportError(result.error);
        return;
      }
      onImportBackup(result.backup);
    } catch {
      setImportError('Could not read the selected file.');
    }
  };

  const today = getTodayCalendarDate();
  const todayIso = formatISODate(today);
  const minEndIso = formatISODate(addDays(today, 1));
  const parsedBirth = parseCalendarDate(birthDate);
  const maxEndIso = parsedBirth
    ? formatISODate(getMaxEndDate(parsedBirth))
    : undefined;

  useEffect(() => {
    inputRef.current?.focus();
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [step]);

  const goToStep = (next: Step) => {
    setError(null);
    if (reducedMotion) {
      setStep(next);
      return;
    }
    setExiting(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setStep(next);
      setExiting(false);
    }, 220);
  };

  const handleBirthChange = (value: string) => {
    setBirthDate(value);
    if (error) setError(null);

    const parsed = parseCalendarDate(value);
    if (parsed && !endDateTouched) {
      setEndDate(formatISODate(getDefaultEndDate(parsed)));
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();

    if (step === 0) {
      const message = validateName(name);
      if (message) {
        setError(message);
        inputRef.current?.focus();
        return;
      }
      goToStep(1);
      return;
    }

    if (step === 1) {
      const message = validateBirthDate(birthDate, today);
      if (message) {
        setError(message);
        inputRef.current?.focus();
        return;
      }
      const parsed = parseCalendarDate(birthDate);
      if (parsed && (!endDate || !endDateTouched)) {
        setEndDate(formatISODate(getDefaultEndDate(parsed)));
      }
      goToStep(2);
      return;
    }

    const message = validateEndDate(endDate, birthDate, today);
    if (message) {
      setError(message);
      inputRef.current?.focus();
      return;
    }

    onComplete({
      name: name.trim(),
      birthDate,
      endDate,
    });
  };

  return (
    <main className="onboarding">
      <div className="onboarding-card">
        <div className="onboarding-brand">
          <span className="onboarding-wordmark">Life Map</span>
          <div className="onboarding-progress" aria-label={`Step ${step + 1} of 3`}>
            <span className="onboarding-step-label">{step + 1} / 3</span>
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className={`onboarding-dot ${
                  i === step ? 'is-active' : i < step ? 'is-done' : ''
                }`}
              />
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className="onboarding-stage">
            <div
              key={step}
              className={`onboarding-step ${
                exiting ? 'is-exiting' : 'is-entering'
              }`}
            >
              {step === 0 && (
                <>
                  <label htmlFor="onboard-name" className="onboarding-question">
                    What is your name?
                  </label>
                  <p className="onboarding-hint">
                    Used only as the title of your map, saved on this device.
                  </p>
                  <input
                    ref={inputRef}
                    id="onboard-name"
                    type="text"
                    className="field-input"
                    value={name}
                    maxLength={MAX_NAME_LENGTH}
                    placeholder="e.g. Maya"
                    autoComplete="given-name"
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? 'onboard-error' : undefined}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (error) setError(null);
                    }}
                  />
                  <div className="field-meta">
                    {error ? (
                      <p id="onboard-error" className="field-error" role="alert">
                        {error}
                      </p>
                    ) : (
                      <span />
                    )}
                    <span className="field-counter">
                      {name.length}/{MAX_NAME_LENGTH}
                    </span>
                  </div>
                </>
              )}

              {step === 1 && (
                <>
                  <label htmlFor="onboard-birth" className="onboarding-question">
                    When were you born?
                  </label>
                  <p className="onboarding-hint">
                    Every year row on your map begins on your birthday.
                  </p>
                  <input
                    ref={inputRef}
                    id="onboard-birth"
                    type="date"
                    className="field-input field-input--date"
                    value={birthDate}
                    max={todayIso}
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? 'onboard-error' : undefined}
                    onChange={(e) => handleBirthChange(e.target.value)}
                  />
                  <div className="field-meta">
                    {error && (
                      <p id="onboard-error" className="field-error" role="alert">
                        {error}
                      </p>
                    )}
                  </div>
                </>
              )}

              {step === 2 && (
                <>
                  <label htmlFor="onboard-end" className="onboarding-question">
                    When do you expect to leave this world?
                  </label>
                  <p className="onboarding-hint">
                    Prefilled to 80 years from birth. Edit freely (up to 120 years).
                  </p>
                  <input
                    ref={inputRef}
                    id="onboard-end"
                    type="date"
                    className="field-input field-input--date"
                    value={endDate}
                    min={minEndIso}
                    max={maxEndIso}
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? 'onboard-error' : undefined}
                    onChange={(e) => {
                      setEndDateTouched(true);
                      setEndDate(e.target.value);
                      if (error) setError(null);
                    }}
                  />
                  <div className="field-meta">
                    {error && (
                      <p id="onboard-error" className="field-error" role="alert">
                        {error}
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>

            <div className="onboarding-actions">
              {step > 0 && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => goToStep((step - 1) as Step)}
                >
                  Back
                </button>
              )}
              <button type="submit" className="btn btn-primary">
                {step === 2 ? 'Show my life' : 'Continue'}
              </button>
            </div>
          </div>
        </form>

        <p className="onboarding-note">
          Private by design. Nothing leaves your browser.
        </p>

        <div className="onboarding-import">
          <button
            type="button"
            className="onboarding-import-btn"
            onClick={() => fileInputRef.current?.click()}
          >
            Have a backup? Import data
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            hidden
          />
          {importError && (
            <p className="onboarding-import-error" role="alert">
              {importError}
            </p>
          )}
        </div>

        <DeveloperFooter compact />
      </div>
    </main>
  );
}
