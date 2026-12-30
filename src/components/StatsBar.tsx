import { useEffect, useState } from 'react';
import type { LifeStats } from '../types/lifeMap';
import { formatUnitWord } from '../lib/lifeDates';

interface StatsBarProps {
  name: string;
  stats: LifeStats;
  notesCount: number;
  onOpenNotes: () => void;
}

const intFmt = new Intl.NumberFormat('en-US');

export function StatsBar({
  name,
  stats,
  notesCount,
  onOpenNotes,
}: StatsBarProps) {
  const [barMounted, setBarMounted] = useState(false);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => setBarMounted(true));
    return () => window.cancelAnimationFrame(id);
  }, []);

  const unitPlural = formatUnitWord(stats.view, 2);
  const livedWord = formatUnitWord(stats.view, stats.unitsLived);
  const remainingWord = formatUnitWord(stats.view, stats.unitsRemaining);
  const ageLabel = `${stats.currentAge.years}y ${stats.currentAge.months}m`;
  const percentText = `${stats.percentLived.toFixed(1)}%`;

  const screenReaderSummary = `${name} is ${stats.currentAge.years} years, ${stats.currentAge.months} months, and ${stats.currentAge.days} days old. Viewing ${unitPlural}: ${intFmt.format(stats.unitsLived)} ${livedWord} lived, ${stats.unitsCurrent} current, and ${intFmt.format(stats.unitsRemaining)} ${remainingWord} remaining, which is ${percentText} of the mapped lifespan. ${notesCount} saved notes.`;

  return (
    <section className="stats-bar" aria-label="Life statistics">
      <p className="sr-only" aria-live="polite">
        {screenReaderSummary}
      </p>

      <div className="stats-card">
        <div className="stats-grid" aria-hidden="true">
          <div className="stat-item">
            <span className="stat-label">Current Age</span>
            <div className="stat-value-row">
              <span className="stat-value">{ageLabel}</span>
              <span className="stat-sub">
                {stats.currentAge.days}{' '}
                {stats.currentAge.days === 1 ? 'day' : 'days'}
              </span>
            </div>
          </div>

          <div className="stat-item">
            <span className="stat-label">Lived</span>
            <div className="stat-value-row">
              <span
                key={`lived-${stats.view}`}
                className="stat-value stat-value--swap"
              >
                {intFmt.format(stats.unitsLived)}
              </span>
              <span className="stat-sub">{livedWord}</span>
            </div>
          </div>

          <div className="stat-item">
            <span className="stat-label">Remaining</span>
            <div className="stat-value-row">
              <span
                key={`rem-${stats.view}`}
                className="stat-value stat-value--swap"
              >
                {intFmt.format(stats.unitsRemaining)}
              </span>
              <span className="stat-sub">{remainingWord}</span>
            </div>
          </div>

          <button
            type="button"
            className="stat-item stat-item--interactive"
            onClick={onOpenNotes}
          >
            <div className="stat-item-top">
              <span className="stat-label">Notes &amp; Goals</span>
              <span className="stat-action-hint">View</span>
            </div>
            <div className="stat-value-row">
              <span className="stat-value">{intFmt.format(notesCount)}</span>
              <span className="stat-sub">
                {notesCount === 1 ? 'note' : 'notes'} saved
              </span>
            </div>
          </button>
        </div>

        <div
          className="progress-track"
          role="progressbar"
          aria-label="Percentage of life lived"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Number(stats.percentLived.toFixed(1))}
        >
          <div
            className="progress-fill"
            style={{
              width: barMounted ? `${stats.percentLived.toFixed(2)}%` : '0%',
            }}
          />
        </div>
      </div>
    </section>
  );
}
