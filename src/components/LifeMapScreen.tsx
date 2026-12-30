import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  BoxNote,
  LifeBox,
  UserProfile,
  ViewMode,
} from '../types/lifeMap';
import {
  formatDisplayDate,
  formatISODate,
  generateLifeMap,
  getTodayCalendarDate,
  parseCalendarDate,
} from '../lib/lifeDates';
import { getNoteIdForBox } from '../lib/notesStorage';
import { downloadLifeMapPdf } from '../lib/pdfExport';
import type { LifeMapBackup } from '../lib/backup';
import { useZoomPan } from '../hooks/useZoomPan';
import { useBoxNotes } from '../hooks/useBoxNotes';
import { StatsBar } from './StatsBar';
import { Toolbar } from './Toolbar';
import { LifeGridCanvas, type LifeGridCanvasHandle } from './LifeGridCanvas';
import { EditModal } from './EditModal';
import { ResetModal } from './ResetModal';
import { NoteModal } from './NoteModal';
import { NotesDrawer } from './NotesDrawer';
import { DeveloperFooter } from './DeveloperFooter';

interface LifeMapScreenProps {
  profile: UserProfile;
  initialView?: ViewMode;
  onUpdateProfile: (next: UserProfile) => void;
  onResetProfile: () => void;
}

const VIEW_STORAGE_KEY = 'life-map:view:v1';

function loadSavedView(): ViewMode {
  try {
    const v = window.localStorage.getItem(VIEW_STORAGE_KEY);
    if (v === 'days' || v === 'weeks' || v === 'months') return v;
  } catch {
    // ignore
  }
  return 'weeks';
}

function saveViewPreference(v: ViewMode): void {
  try {
    window.localStorage.setItem(VIEW_STORAGE_KEY, v);
  } catch {
    // ignore
  }
}

const RING_RADIUS = 28;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const intFmt = new Intl.NumberFormat('en-US');

export function LifeMapScreen({
  profile,
  initialView,
  onUpdateProfile,
  onResetProfile,
}: LifeMapScreenProps) {
  const [view, setView] = useState<ViewMode>(() => initialView ?? loadSavedView());
  const [editOpen, setEditOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [activeBox, setActiveBox] = useState<LifeBox | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [ringReady, setRingReady] = useState(false);
  const [pendingJumpNote, setPendingJumpNote] = useState<BoxNote | null>(null);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<LifeGridCanvasHandle | null>(null);

  const { notes, upsertNote, deleteNote, replaceNotes, resetNotes } =
    useBoxNotes();
  const notesCount = useMemo(() => Object.keys(notes).length, [notes]);

  const today = useMemo(() => getTodayCalendarDate(), []);

  const birthDate = useMemo(
    () => parseCalendarDate(profile.birthDate)!,
    [profile.birthDate]
  );
  const endDate = useMemo(
    () => parseCalendarDate(profile.endDate)!,
    [profile.endDate]
  );

  const mapData = useMemo(
    () => generateLifeMap(birthDate, endDate, view, today),
    [birthDate, endDate, view, today]
  );

  const { zoom, zoomIn, zoomOut, fitToWidth } = useZoomPan({
    viewportRef,
    view,
    yearCount: mapData.years.length,
  });

  useEffect(() => {
    const id = window.requestAnimationFrame(() => setRingReady(true));
    return () => window.cancelAnimationFrame(id);
  }, []);

  // After switching view from NotesDrawer, jump directly to that note's box
  useEffect(() => {
    if (!pendingJumpNote || pendingJumpNote.view !== view) return;
    let found: LifeBox | null = null;
    for (const yr of mapData.years) {
      for (const b of yr.boxes) {
        if (formatISODate(b.start) === pendingJumpNote.startISO) {
          found = b;
          break;
        }
      }
      if (found) break;
    }
    setPendingJumpNote(null);
    if (found) {
      const target = found;
      window.requestAnimationFrame(() => {
        gridRef.current?.jumpToBox(target);
        setActiveBox(target);
      });
    }
  }, [pendingJumpNote, view, mapData]);

  const handleViewChange = (next: ViewMode) => {
    setView(next);
    saveViewPreference(next);
    if (viewportRef.current) {
      viewportRef.current.scrollLeft = 0;
    }
  };

  const handleImportBackup = (backup: LifeMapBackup) => {
    onUpdateProfile(backup.profile);
    replaceNotes(backup.notes);
    setView(backup.preferences.view);
    saveViewPreference(backup.preferences.view);
    if (viewportRef.current) {
      viewportRef.current.scrollLeft = 0;
      viewportRef.current.scrollTop = 0;
    }
  };

  const handleDownloadPdf = () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    // Defer one frame so button updates to "Saving…" before canvas rasterization
    window.requestAnimationFrame(() => {
      try {
        downloadLifeMapPdf(profile, mapData, notes);
      } finally {
        window.setTimeout(() => setExportingPdf(false), 350);
      }
    });
  };

  const handleSelectNoteFromDrawer = (note: BoxNote) => {
    if (note.view !== view) {
      setView(note.view);
      setPendingJumpNote(note);
      return;
    }
    let found: LifeBox | null = null;
    for (const yr of mapData.years) {
      for (const b of yr.boxes) {
        if (formatISODate(b.start) === note.startISO) {
          found = b;
          break;
        }
      }
      if (found) break;
    }
    if (found) {
      gridRef.current?.jumpToBox(found);
      setActiveBox(found);
    }
  };

  const ringOffset = ringReady
    ? RING_CIRCUMFERENCE * (1 - mapData.stats.percentLived / 100)
    : RING_CIRCUMFERENCE;

  const activeNote = activeBox
    ? notes[getNoteIdForBox(view, activeBox)] ?? null
    : null;

  return (
    <div className="lifemap-page">
      <header className="lifemap-header">
        <div className="header-row">
          <div className="header-main">
            <div className="header-badges">
              <span className="header-pill">Life Map</span>
              <span className="header-dates">
                {formatDisplayDate(birthDate)} &rarr; {formatDisplayDate(endDate)}
              </span>
            </div>
            <h1 className="lifemap-title">{profile.name}&rsquo;s Life Map</h1>
            <p className="lifemap-epigraph">
              &ldquo;History only remembers how it finished.&rdquo;
            </p>
          </div>

          <div className="header-ring-card" aria-hidden="true">
            <div className="progress-ring">
              <svg viewBox="0 0 68 68">
                <circle className="progress-ring-track" cx="34" cy="34" r={RING_RADIUS} />
                <circle
                  className="progress-ring-fill"
                  cx="34"
                  cy="34"
                  r={RING_RADIUS}
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={ringOffset}
                />
              </svg>
              <span className="progress-ring-center">
                {mapData.stats.percentLived.toFixed(1)}%
              </span>
            </div>
            <div className="header-ring-meta">
              <span className="header-ring-label">Life Elapsed</span>
              <span className="header-ring-value">
                {intFmt.format(mapData.stats.daysLived)} days
              </span>
              <span className="header-ring-sub">
                {intFmt.format(mapData.stats.daysRemaining)} left
              </span>
            </div>
          </div>
        </div>
      </header>

      <StatsBar
        name={profile.name}
        stats={mapData.stats}
        notesCount={notesCount}
        onOpenNotes={() => setNotesOpen(true)}
      />

      <Toolbar
        view={view}
        onViewChange={handleViewChange}
        zoom={zoom}
        onZoomIn={zoomIn}
        onZoomOut={zoomOut}
        onFitToWidth={fitToWidth}
        onJumpToToday={() => gridRef.current?.jumpToToday()}
        canJumpToToday={Boolean(mapData.currentBox)}
        notesCount={notesCount}
        onOpenNotes={() => setNotesOpen(true)}
        onDownloadPdf={handleDownloadPdf}
        exportingPdf={exportingPdf}
        onEdit={() => setEditOpen(true)}
        onReset={() => setResetOpen(true)}
      />

      <main className="grid-section">
        <div className="grid-legend">
          <div className="legend-items" aria-label="Grid legend">
            <span className="legend-item">
              <span className="legend-swatch legend-swatch--lived" aria-hidden="true" />
              Lived
            </span>
            <span className="legend-item">
              <span className="legend-swatch legend-swatch--current" aria-hidden="true" />
              Current
            </span>
            <span className="legend-item">
              <span className="legend-swatch legend-swatch--future" aria-hidden="true" />
              Future
            </span>
            <span className="legend-item">
              <span className="legend-swatch legend-swatch--note" aria-hidden="true" />
              Note / Goal
            </span>
          </div>
          <span className="grid-tip">
            Click any box to add a note · Ctrl/Cmd + scroll or pinch to zoom
          </span>
        </div>

        <LifeGridCanvas
          ref={gridRef}
          data={mapData}
          notes={notes}
          zoom={zoom}
          viewportRef={viewportRef}
          onSelectBox={(box) => setActiveBox(box)}
        />
      </main>

      <footer className="lifemap-footer">
        <blockquote className="lifemap-quote-block">
          <span className="lifemap-quote-mark" aria-hidden="true">
            &ldquo;
          </span>
          <p className="lifemap-quote">
            History only remembers how it finished.
          </p>
          <p className="lifemap-quote-sub">
            Each box is a piece of time you only receive once. Choose carefully
            what you place in the empty ones.
          </p>
        </blockquote>

        <DeveloperFooter />
      </footer>

      {activeBox && (
        <NoteModal
          box={activeBox}
          view={view}
          existingNote={activeNote}
          onSave={(payload) => {
            upsertNote(view, activeBox, payload);
            setActiveBox(null);
          }}
          onDelete={
            activeNote
              ? () => {
                  deleteNote(activeNote.id);
                  setActiveBox(null);
                }
              : undefined
          }
          onClose={() => setActiveBox(null)}
        />
      )}

      {notesOpen && (
        <NotesDrawer
          notes={notes}
          onSelectNote={handleSelectNoteFromDrawer}
          onClose={() => setNotesOpen(false)}
        />
      )}

      {editOpen && (
        <EditModal
          profile={profile}
          notes={notes}
          view={view}
          onSave={onUpdateProfile}
          onImportBackup={handleImportBackup}
          onClose={() => setEditOpen(false)}
        />
      )}

      {resetOpen && (
        <ResetModal
          onConfirm={() => {
            setResetOpen(false);
            resetNotes();
            try {
              window.localStorage.removeItem(VIEW_STORAGE_KEY);
            } catch {
              // ignore
            }
            onResetProfile();
          }}
          onCancel={() => setResetOpen(false)}
        />
      )}
    </div>
  );
}
