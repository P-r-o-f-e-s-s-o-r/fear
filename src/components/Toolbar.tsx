import type { ViewMode } from '../types/lifeMap';
import { MAX_ZOOM, MIN_ZOOM } from '../lib/gridLayout';

interface ToolbarProps {
  view: ViewMode;
  onViewChange: (view: ViewMode) => void;
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitToWidth: () => void;
  onJumpToToday: () => void;
  canJumpToToday: boolean;
  notesCount: number;
  onOpenNotes: () => void;
  onDownloadPdf: () => void;
  exportingPdf: boolean;
  onEdit: () => void;
  onReset: () => void;
}

const VIEWS: ReadonlyArray<{ id: ViewMode; label: string }> = [
  { id: 'days', label: 'Days' },
  { id: 'weeks', label: 'Weeks' },
  { id: 'months', label: 'Months' },
];

export function Toolbar({
  view,
  onViewChange,
  zoom,
  onZoomIn,
  onZoomOut,
  onFitToWidth,
  onJumpToToday,
  canJumpToToday,
  notesCount,
  onOpenNotes,
  onDownloadPdf,
  exportingPdf,
  onEdit,
  onReset,
}: ToolbarProps) {
  const zoomPercent = Math.round(zoom * 100);
  const activeIndex = Math.max(
    0,
    VIEWS.findIndex((item) => item.id === view)
  );

  return (
    <div className="toolbar-wrap">
      <div className="toolbar" role="toolbar" aria-label="Life Map controls">
        <div className="toolbar-group toolbar-group--views">
          <div className="segmented" role="group" aria-label="Time scale view">
            <span
              className="segmented-thumb"
              aria-hidden="true"
              style={{ transform: `translateX(${activeIndex * 100}%)` }}
            />
            {VIEWS.map((item) => {
              const active = item.id === view;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`segmented-btn ${active ? 'is-active' : ''}`}
                  aria-pressed={active}
                  onClick={() => onViewChange(item.id)}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="toolbar-group toolbar-group--nav">
          <div className="zoom-control" role="group" aria-label="Zoom controls">
            <button
              type="button"
              className="zoom-btn"
              onClick={onZoomOut}
              disabled={zoom <= MIN_ZOOM + 0.001}
              aria-label="Zoom out"
              title="Zoom out"
            >
              −
            </button>
            <span className="zoom-readout" aria-live="polite">
              {zoomPercent}%
            </span>
            <button
              type="button"
              className="zoom-btn"
              onClick={onZoomIn}
              disabled={zoom >= MAX_ZOOM - 0.001}
              aria-label="Zoom in"
              title="Zoom in"
            >
              +
            </button>
          </div>

          <button type="button" className="btn toolbar-fit-btn" onClick={onFitToWidth}>
            <span className="label-desktop">Fit to width</span>
            <span className="label-mobile">Fit</span>
          </button>

          <button
            type="button"
            className="btn toolbar-today-btn"
            onClick={onJumpToToday}
            disabled={!canJumpToToday}
            title="Scroll to today"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <circle cx="8" cy="8" r="5" stroke="currentColor" strokeWidth="1.5" />
              <circle cx="8" cy="8" r="1.5" fill="currentColor" />
            </svg>
            <span>Today</span>
          </button>
        </div>

        <div className="toolbar-group toolbar-actions-group">
          <button
            type="button"
            className="btn"
            onClick={onOpenNotes}
            title="View all saved milestones & goals"
          >
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M3 2.5h10v11H3v-11zM5.5 6h5M5.5 8.5h5M5.5 11h3"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            </svg>
            <span>Notes</span>
            {notesCount > 0 && <span className="btn-count">{notesCount}</span>}
          </button>

          <button
            type="button"
            className="btn btn-primary"
            onClick={onDownloadPdf}
            disabled={exportingPdf}
            title="Download this Life Map sheet as PDF"
          >
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M8 2.5v7.5m0 0L5 7m3 3l3-3M2.5 11.5v2h11v-2"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>{exportingPdf ? 'Saving…' : 'PDF'}</span>
          </button>

          <span className="toolbar-divider" aria-hidden="true" />

          <button type="button" className="btn" onClick={onEdit}>
            Edit
          </button>
          <button type="button" className="btn toolbar-reset-btn" onClick={onReset}>
            Reset
          </button>
        </div>
      </div>
    </div>
  );
}
