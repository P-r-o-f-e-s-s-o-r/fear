import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from '../hooks/useReducedMotion';

interface ResetModalProps {
  onConfirm: () => void;
  onCancel: () => void;
}

export function ResetModal({ onConfirm, onCancel }: ResetModalProps) {
  const reducedMotion = useReducedMotion();
  const [closing, setClosing] = useState(false);
  const timerRef = useRef<number | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  const runClose = (action: () => void) => {
    if (reducedMotion || closing) {
      action();
      return;
    }
    setClosing(true);
    timerRef.current = window.setTimeout(action, 155);
  };

  useEffect(() => {
    cancelRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') runClose(onCancel);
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
      className={`modal-backdrop ${closing ? 'is-closing' : ''}`}
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) runClose(onCancel);
      }}
    >
      <div
        className={`modal-dialog ${closing ? 'is-closing' : ''}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="reset-modal-title"
        aria-describedby="reset-modal-desc"
      >
        <h2 id="reset-modal-title" className="modal-title">
          Reset Life Map?
        </h2>
        <p id="reset-modal-desc" className="modal-desc">
          This will clear your saved name and dates from this browser and return
          you to the first screen.
        </p>

        <div className="modal-actions">
          <button
            ref={cancelRef}
            type="button"
            className="btn"
            onClick={() => runClose(onCancel)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => runClose(onConfirm)}
          >
            Yes, clear data
          </button>
        </div>
      </div>
    </div>
  );
}
