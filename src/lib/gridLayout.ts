import type { LifeBox, LifeMapData, ViewMode } from '../types/lifeMap';

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 3.0;
export const ZOOM_STEP = 0.25;

export interface GridMetrics {
  view: ViewMode;
  zoom: number;
  cols: number;
  rowsPerYear: number;
  cellW: number;
  cellH: number;
  gapX: number;
  gapY: number;
  yearGap: number;
  /** Height of one age-year (excluding trailing yearGap) */
  yearHeight: number;
  /** Vertical stride from one age-year start to the next */
  yearStride: number;
  gridX: number;
  gridY: number;
  gridWidth: number;
  gridHeight: number;
  headerHeight: number;
  paddingLeft: number;
  labelWidth: number;
  labelGap: number;
  bracketX: number;
  bracketWidth: number;
  totalWidth: number;
  totalHeight: number;
}

interface BaseSpec {
  cols: number;
  rowsPerYear: number;
  cellW: number;
  cellH: number;
  gapX: number;
  gapY: number;
  yearGap: number;
}

const BASE_SPECS: Record<ViewMode, BaseSpec> = {
  months: {
    cols: 12,
    rowsPerYear: 1,
    cellW: 58,
    cellH: 28,
    gapX: 8,
    gapY: 7,
    yearGap: 7,
  },
  weeks: {
    cols: 52,
    rowsPerYear: 1,
    cellW: 17,
    cellH: 17,
    gapX: 3.5,
    gapY: 3.5,
    yearGap: 3.5,
  },
  days: {
    cols: 53,
    rowsPerYear: 7,
    cellW: 13.5,
    cellH: 13.5,
    gapX: 2.5,
    gapY: 2.5,
    yearGap: 16,
  },
};

const BASE_PADDING_LEFT = 16;
const BASE_PADDING_RIGHT = 16;
const BASE_PADDING_BOTTOM = 28;
const BASE_HEADER_HEIGHT = 34;
const BASE_LABEL_WIDTH = 34;
const BASE_LABEL_GAP = 10;
const BASE_BRACKET_GAP = 14;
const BASE_BRACKET_WIDTH = 132;

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

export function getGridMetrics(
  view: ViewMode,
  yearCount: number,
  zoom: number
): GridMetrics {
  const z = clampZoom(zoom);
  const spec = BASE_SPECS[view];

  const cellW = spec.cellW * z;
  const cellH = spec.cellH * z;
  const gapX = spec.gapX * z;
  const gapY = spec.gapY * z;
  const yearGap = spec.yearGap * z;

  const yearHeight =
    spec.rowsPerYear * cellH + Math.max(0, spec.rowsPerYear - 1) * gapY;
  const yearStride = yearHeight + yearGap;

  const paddingLeft = BASE_PADDING_LEFT * z;
  const paddingRight = BASE_PADDING_RIGHT * z;
  const labelWidth = Math.max(26, BASE_LABEL_WIDTH * Math.min(z, 1.35));
  const labelGap = BASE_LABEL_GAP * Math.min(z, 1.3);
  const headerHeight = Math.max(28, BASE_HEADER_HEIGHT * Math.min(z, 1.35));
  const bracketGap = BASE_BRACKET_GAP * Math.min(z, 1.3);
  const bracketWidth = Math.max(108, BASE_BRACKET_WIDTH * Math.min(z, 1.25));

  const gridX = paddingLeft + labelWidth + labelGap;
  const gridY = headerHeight + 8;
  const gridWidth = spec.cols * cellW + Math.max(0, spec.cols - 1) * gapX;
  const gridHeight =
    yearCount > 0 ? yearCount * yearHeight + (yearCount - 1) * yearGap : 0;

  const bracketX = gridX + gridWidth + bracketGap;
  const totalWidth = Math.ceil(bracketX + bracketWidth + paddingRight);
  const totalHeight = Math.ceil(gridY + gridHeight + BASE_PADDING_BOTTOM);

  return {
    view,
    zoom: z,
    cols: spec.cols,
    rowsPerYear: spec.rowsPerYear,
    cellW,
    cellH,
    gapX,
    gapY,
    yearGap,
    yearHeight,
    yearStride,
    gridX,
    gridY,
    gridWidth,
    gridHeight,
    headerHeight,
    paddingLeft,
    labelWidth,
    labelGap,
    bracketX,
    bracketWidth,
    totalWidth,
    totalHeight,
  };
}

/**
 * Compute zoom level that fits the full logical width inside containerWidth.
 */
export function computeFitToWidthZoom(
  view: ViewMode,
  containerWidth: number
): number {
  const usableWidth = Math.max(240, containerWidth - 4);
  // Solve roughly using linear search / binary search for exact match with clamped label/bracket sizes.
  let lo = MIN_ZOOM;
  let hi = MAX_ZOOM;
  for (let i = 0; i < 18; i += 1) {
    const mid = (lo + hi) / 2;
    const width = getGridMetrics(view, 1, mid).totalWidth;
    if (width <= usableWidth) lo = mid;
    else hi = mid;
  }
  // Round down slightly so there is no 1px accidental horizontal scrollbar.
  return clampZoom(Math.floor(lo * 100) / 100);
}

/**
 * Return the top-left coordinate (in logical grid space) of a given box.
 */
export function getBoxRect(
  box: LifeBox,
  metrics: GridMetrics
): { x: number; y: number; w: number; h: number } {
  const col =
    metrics.view === 'days' ? Math.floor(box.unitIndex / 7) : box.unitIndex;
  const row = metrics.view === 'days' ? box.unitIndex % 7 : 0;

  return {
    x: metrics.gridX + col * (metrics.cellW + metrics.gapX),
    y:
      metrics.gridY +
      box.age * metrics.yearStride +
      row * (metrics.cellH + metrics.gapY),
    w: metrics.cellW,
    h: metrics.cellH,
  };
}

/**
 * O(1) hit-test from logical grid coordinates (x, y) to a LifeBox.
 */
export function hitTestBox(
  data: LifeMapData,
  metrics: GridMetrics,
  logicalX: number,
  logicalY: number
): LifeBox | null {
  const relX = logicalX - metrics.gridX;
  const relY = logicalY - metrics.gridY;
  if (relX < 0 || relY < 0) return null;
  if (relX > metrics.gridWidth || relY > metrics.gridHeight) return null;

  const ageIndex = Math.floor(relY / metrics.yearStride);
  if (ageIndex < 0 || ageIndex >= data.years.length) return null;

  const inYearY = relY - ageIndex * metrics.yearStride;
  if (inYearY > metrics.yearHeight) return null; // inside inter-year gap

  const colStride = metrics.cellW + metrics.gapX;
  const col = Math.floor(relX / colStride);
  if (col < 0 || col >= metrics.cols) return null;
  if (relX - col * colStride > metrics.cellW) return null; // inside column gap

  let unitIndex: number;
  if (metrics.view === 'days') {
    const rowStride = metrics.cellH + metrics.gapY;
    const row = Math.floor(inYearY / rowStride);
    if (row < 0 || row >= 7) return null;
    if (inYearY - row * rowStride > metrics.cellH) return null; // inside row gap
    unitIndex = col * 7 + row;
  } else {
    unitIndex = col;
  }

  const yearRow = data.years[ageIndex];
  if (!yearRow || unitIndex < 0 || unitIndex >= yearRow.boxes.length) {
    return null;
  }
  return yearRow.boxes[unitIndex];
}
