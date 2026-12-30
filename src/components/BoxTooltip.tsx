import type { BoxNote, LifeBox, ViewMode } from '../types/lifeMap';
import { formatBoxDateRange, formatStatusLabel } from '../lib/lifeDates';

interface BoxTooltipProps {
  box: LifeBox;
  view: ViewMode;
  note: BoxNote | null;
  clientX: number;
  clientY: number;
}

export function BoxTooltip({
  box,
  view,
  note,
  clientX,
  clientY,
}: BoxTooltipProps) {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 768;

  const estWidth = 250;
  const estHeight = note ? 156 : 108;
  const margin = 12;

  let left = clientX + 14;
  if (left + estWidth + margin > vw) {
    left = Math.max(margin, clientX - estWidth - 14);
  }

  let top = clientY + 14;
  if (top + estHeight + margin > vh) {
    top = Math.max(margin, clientY - estHeight - 14);
  }

  const unitLabel =
    view === 'days'
      ? `Day ${box.unitIndex + 1}`
      : view === 'weeks'
        ? `Week ${box.unitIndex + 1}`
        : `Month ${box.unitIndex + 1}`;

  return (
    <div
      className="box-tooltip"
      style={{ left: `${left}px`, top: `${top}px` }}
      role="tooltip"
      aria-label={`Age ${box.age}, ${unitLabel}, ${formatStatusLabel(box.status)}`}
    >
      <span className={`box-tooltip-status box-tooltip-status--${box.status}`}>
        {formatStatusLabel(box.status)}
      </span>
      <p className="box-tooltip-range">{formatBoxDateRange(box, view)}</p>
      <p className="box-tooltip-meta">
        Age {box.age} · {unitLabel}
      </p>

      {note && (
        <div className="box-tooltip-note">
          <span className="box-tooltip-note-cat">{note.category}</span>
          <p className="box-tooltip-note-title">{note.title}</p>
        </div>
      )}

      <p className="box-tooltip-hint">
        {note ? 'Click to edit note' : 'Click to add a note'}
      </p>
    </div>
  );
}
