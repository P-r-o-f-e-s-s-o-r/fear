import type {
  BoxNote,
  LifeMapData,
  NotesMap,
  UserProfile,
  ViewMode,
} from '../types/lifeMap';
import {
  formatDisplayDate,
  formatISODate,
  formatUnitWord,
  parseCalendarDate,
} from './lifeDates';
import { makeNoteId } from './notesStorage';

export interface PdfPageImage {
  /** JPEG binary bytes */
  bytes: Uint8Array;
  pixelWidth: number;
  pixelHeight: number;
  /** PDF page dimensions in points (72 pt = 1 inch) */
  pageWidthPt: number;
  pageHeightPt: number;
}

/** Exact ISO A4 Portrait dimensions in PDF points (210mm × 297mm). */
export const A4_WIDTH_PT = 595.28;
export const A4_HEIGHT_PT = 841.89;

const A4_PX_W = 1654; // ~200 DPI crisp print output
const A4_PX_H = 2339;

const MONO_STACK =
  "ui-monospace, 'SFMono-Regular', Menlo, Monaco, Consolas, 'Liberation Mono', monospace";
const SANS_STACK =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Pure, dependency-free PDF 1.4 writer embedding one or more JPEG poster pages.
 * Produces a spec-compliant binary PDF with valid byte offsets and xref table.
 */
export function buildPdfFromJpegPages(pages: PdfPageImage[]): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let cursor = 0;

  const pushBytes = (arr: Uint8Array) => {
    chunks.push(arr);
    cursor += arr.length;
  };
  const pushStr = (s: string) => pushBytes(encoder.encode(s));

  const offsets: number[] = [0];

  const beginObj = (id: number) => {
    offsets[id] = cursor;
    pushStr(`${id} 0 obj\n`);
  };
  const endObj = () => pushStr('\nendobj\n');

  pushStr('%PDF-1.4\n');
  pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const pageIds = pages.map((_, i) => 3 + i * 3);

  beginObj(1);
  pushStr('<< /Type /Catalog /Pages 2 0 R >>');
  endObj();

  beginObj(2);
  pushStr(
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`
  );
  endObj();

  pages.forEach((page, i) => {
    const pageId = 3 + i * 3;
    const contentId = 4 + i * 3;
    const imageId = 5 + i * 3;
    const imgName = `Im${i}`;
    const w = page.pageWidthPt.toFixed(2);
    const h = page.pageHeightPt.toFixed(2);

    const streamStr = `q\n${w} 0 0 ${h} 0 0 cm\n/${imgName} Do\nQ\n`;
    const streamBytes = encoder.encode(streamStr);

    beginObj(pageId);
    pushStr(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /${imgName} ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    endObj();

    beginObj(contentId);
    pushStr(`<< /Length ${streamBytes.length} >>\nstream\n`);
    pushBytes(streamBytes);
    pushStr('endstream');
    endObj();

    beginObj(imageId);
    pushStr(
      `<< /Type /XObject /Subtype /Image /Width ${page.pixelWidth} /Height ${page.pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.bytes.length} >>\nstream\n`
    );
    pushBytes(page.bytes);
    pushStr('\nendstream');
    endObj();
  });

  const xrefStart = cursor;
  const totalObjs = offsets.length;
  pushStr(`xref\n0 ${totalObjs}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < totalObjs; i += 1) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }

  pushStr(
    `trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`
  );

  const out = new Uint8Array(cursor);
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return out;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.rect(x, y, w, h);
  }
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  if (!text.trim()) return [];
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

interface CompactLayout {
  panelCols: number;
  yearsPerPanel: number;
  panelGap: number;
  labelW: number;
  labelGap: number;
  bracketGap: number;
  bracketW: number;
  unitHeaderH: number;
  cellW: number;
  cellH: number;
  gapX: number;
  gapY: number;
  yearGap: number;
  yearHeight: number;
  yearStride: number;
  gridW: number;
  panelW: number;
  totalPanelsW: number;
  totalPanelsH: number;
}

/**
 * Automatically pick 1–4 side-by-side panels so every view (Months, Weeks, Days)
 * fits crisply on a SINGLE exact A4 Portrait sheet with maximum readable box size.
 */
function computeA4GridLayout(
  view: ViewMode,
  yearCount: number,
  zoneW: number,
  zoneH: number
): CompactLayout {
  const cols = view === 'months' ? 12 : view === 'weeks' ? 52 : 53;
  const rowsPerYear = view === 'days' ? 7 : 1;
  const safeYears = Math.max(1, yearCount);

  const candidatePanels =
    view === 'weeks' ? [1, 2] : view === 'months' ? [1, 2, 3] : [2, 3, 4];

  let best: CompactLayout | null = null;
  let bestScore = -1;

  for (const panelCols of candidatePanels) {
    const yearsPerPanel = Math.ceil(safeYears / panelCols);
    const panelGap = panelCols === 1 ? 0 : panelCols === 2 ? 48 : 34;
    const showBrackets = panelCols === 1;
    const labelW = panelCols === 1 ? 36 : panelCols === 2 ? 30 : 24;
    const labelGap = panelCols === 1 ? 10 : 7;
    const bracketGap = showBrackets ? 14 : 6;
    const bracketW = showBrackets ? 142 : panelCols === 2 ? 96 : 16;
    const unitHeaderH = 22;

    const panelW = (zoneW - panelGap * (panelCols - 1)) / panelCols;
    const gridAvailW = panelW - labelW - labelGap - bracketGap - bracketW;
    const gridAvailH = zoneH - unitHeaderH;
    if (gridAvailW <= 40 || gridAvailH <= 40) continue;

    // Gap ratio relative to cell size
    const gapRatioX = view === 'months' ? 0.14 : view === 'weeks' ? 0.2 : 0.2;
    const gapRatioY = view === 'days' ? 0.2 : 0;
    const yearGapRatio =
      view === 'days' ? 0.65 : view === 'months' ? 0.22 : 0.22;

    const rawCellW = gridAvailW / (cols + (cols - 1) * gapRatioX);
    const yearHeightFactor = rowsPerYear + (rowsPerYear - 1) * gapRatioY;
    const rawCellH =
      gridAvailH /
      (yearsPerPanel * yearHeightFactor + (yearsPerPanel - 1) * yearGapRatio);

    let cellW: number;
    let cellH: number;
    if (view === 'months') {
      // Slightly wider editorial rectangles look crisp on A4
      cellH = Math.min(rawCellH, rawCellW * 0.68);
      cellW = Math.min(rawCellW, cellH * 2.1);
    } else {
      const square = Math.min(rawCellW, rawCellH);
      cellW = square;
      cellH = square;
    }

    const gapX = cellW * gapRatioX;
    const gapY = view === 'days' ? cellH * gapRatioY : 0;
    const yearGap = cellH * yearGapRatio;
    const yearHeight = rowsPerYear * cellH + Math.max(0, rowsPerYear - 1) * gapY;
    const yearStride = yearHeight + yearGap;

    const gridW = cols * cellW + (cols - 1) * gapX;
    const actualPanelW = labelW + labelGap + gridW + bracketGap + bracketW;
    const totalPanelsW =
      panelCols * actualPanelW + (panelCols - 1) * panelGap;
    const totalPanelsH =
      unitHeaderH +
      yearsPerPanel * yearHeight +
      Math.max(0, yearsPerPanel - 1) * yearGap;

    // Score maximizes visual box area while keeping panels nicely balanced
    const score = cellW * cellH * (panelCols === 1 && view === 'weeks' ? 1.15 : 1);
    if (score > bestScore) {
      bestScore = score;
      best = {
        panelCols,
        yearsPerPanel,
        panelGap,
        labelW,
        labelGap,
        bracketGap,
        bracketW,
        unitHeaderH,
        cellW,
        cellH,
        gapX,
        gapY,
        yearGap,
        yearHeight,
        yearStride,
        gridW,
        panelW: actualPanelW,
        totalPanelsW,
        totalPanelsH,
      };
    }
  }

  return (
    best ?? {
      panelCols: 1,
      yearsPerPanel: safeYears,
      panelGap: 0,
      labelW: 32,
      labelGap: 8,
      bracketGap: 10,
      bracketW: 120,
      unitHeaderH: 22,
      cellW: 10,
      cellH: 10,
      gapX: 2,
      gapY: 0,
      yearGap: 2,
      yearHeight: 10,
      yearStride: 12,
      gridW: 520,
      panelW: 690,
      totalPanelsW: 690,
      totalPanelsH: 1000,
    }
  );
}

/**
 * Render the complete Life Map poster compacted cleanly onto an exact A4 Portrait page
 * (595.28 × 841.89 pt), plus optional A4 Milestones & Goals appendix page(s).
 */
export function downloadLifeMapPdf(
  profile: UserProfile,
  data: LifeMapData,
  notes: NotesMap
): void {
  const view = data.view;
  const birth = parseCalendarDate(profile.birthDate);
  const end = parseCalendarDate(profile.endDate);
  const intFmt = new Intl.NumberFormat('en-US');

  const canvas = document.createElement('canvas');
  canvas.width = A4_PX_W;
  canvas.height = A4_PX_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, A4_PX_W, A4_PX_H);

  // Clean outer editorial frame
  const framePad = 36;
  ctx.strokeStyle = '#e2e2e2';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(
    framePad,
    framePad,
    A4_PX_W - framePad * 2,
    A4_PX_H - framePad * 2
  );

  const padX = 74;
  const contentW = A4_PX_W - padX * 2;

  // --- Header Band ---
  ctx.fillStyle = '#737373';
  ctx.font = `700 13px ${SANS_STACK}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`LIFE MAP  ·  ${view.toUpperCase()} VIEW  ·  A4 SHEET`, padX, 68);

  ctx.fillStyle = '#0f0f0f';
  ctx.font = `700 44px ${SANS_STACK}`;
  ctx.fillText(`${profile.name}’s Life Map`, padX, 94);

  if (birth && end) {
    ctx.fillStyle = '#6b6b6b';
    ctx.font = `400 15px ${MONO_STACK}`;
    ctx.fillText(
      `${formatDisplayDate(birth)}  →  ${formatDisplayDate(end)} (exclusive)`,
      padX,
      150
    );
  }

  // --- Compact Stats Bento Strip ---
  const stripY = 188;
  const stripH = 74;
  ctx.fillStyle = '#fafafa';
  ctx.strokeStyle = '#dfdfdf';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  drawRoundedRect(ctx, padX, stripY, contentW, stripH, 8);
  ctx.fill();
  ctx.stroke();

  const stats = data.stats;
  const unitWord = formatUnitWord(view, 2);
  const items = [
    {
      label: 'CURRENT AGE',
      value: `${stats.currentAge.years}y ${stats.currentAge.months}m`,
      sub: `${stats.currentAge.days}d`,
    },
    {
      label: 'LIVED',
      value: intFmt.format(stats.unitsLived),
      sub: formatUnitWord(view, stats.unitsLived),
    },
    {
      label: 'REMAINING',
      value: intFmt.format(stats.unitsRemaining),
      sub: formatUnitWord(view, stats.unitsRemaining),
    },
    {
      label: 'LIFE LIVED',
      value: `${stats.percentLived.toFixed(1)}%`,
      sub: `of ${intFmt.format(stats.totalUnits)} ${unitWord}`,
    },
  ];

  const colW = contentW / 4;
  items.forEach((item, idx) => {
    const cx = padX + idx * colW;
    if (idx > 0) {
      ctx.strokeStyle = '#e5e5e5';
      ctx.beginPath();
      ctx.moveTo(cx, stripY + 12);
      ctx.lineTo(cx, stripY + stripH - 14);
      ctx.stroke();
    }
    ctx.fillStyle = '#737373';
    ctx.font = `600 11px ${SANS_STACK}`;
    ctx.fillText(item.label, cx + 18, stripY + 13);

    ctx.fillStyle = '#0f0f0f';
    ctx.font = `700 24px ${MONO_STACK}`;
    ctx.fillText(item.value, cx + 18, stripY + 32);
    const valW = ctx.measureText(item.value).width;

    ctx.fillStyle = '#737373';
    ctx.font = `400 12px ${MONO_STACK}`;
    ctx.fillText(item.sub, cx + 18 + valW + 8, stripY + 41);
  });

  // Progress bar along bottom of strip
  ctx.fillStyle = '#e8e8e8';
  ctx.fillRect(padX, stripY + stripH - 4, contentW, 4);
  ctx.fillStyle = '#0f0f0f';
  ctx.fillRect(padX, stripY + stripH - 4, (contentW * stats.percentLived) / 100, 4);

  // --- Grid Zone (fills A4 compactly & harmoniously) ---
  const zoneTop = stripY + stripH + 28;
  const zoneBottom = A4_PX_H - 134;
  const zoneH = zoneBottom - zoneTop;

  const layout = computeA4GridLayout(view, data.years.length, contentW, zoneH);
  const startX = padX + (contentW - layout.totalPanelsW) / 2;
  const startY = zoneTop + (zoneH - layout.totalPanelsH) / 2;
  const cols = view === 'months' ? 12 : view === 'weeks' ? 52 : 53;
  const radius = view === 'days' ? Math.max(0.4, layout.cellW * 0.1) : 1.8;
  const strokeW = Math.max(0.55, Math.min(1.0, layout.cellW * 0.08));

  const notedDots: Array<{ x: number; y: number; size: number; lived: boolean }> =
    [];

  // Render each panel
  for (let p = 0; p < layout.panelCols; p += 1) {
    const startAgeIdx = p * layout.yearsPerPanel;
    const endAgeIdx = Math.min(
      data.years.length - 1,
      (p + 1) * layout.yearsPerPanel - 1
    );
    if (startAgeIdx > endAgeIdx) break;

    const panelX = startX + p * (layout.panelW + layout.panelGap);
    const gridX = panelX + layout.labelW + layout.labelGap;
    const gridY = startY + layout.unitHeaderH;
    const bracketX = gridX + layout.gridW + layout.bracketGap;

    // Panel top unit numbers
    ctx.fillStyle = '#737373';
    ctx.font = `600 ${layout.panelCols >= 3 ? 8 : 9.5}px ${SANS_STACK}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText('AGE', gridX - layout.labelGap, gridY - 6);

    const unitFontSize = layout.panelCols >= 3 ? 8 : layout.panelCols === 2 ? 9 : 10.5;
    ctx.font = `500 ${unitFontSize}px ${MONO_STACK}`;
    ctx.textAlign = 'center';
    for (let c = 0; c < cols; c += 1) {
      const num = c + 1;
      const show =
        view === 'months' ||
        num === 1 ||
        (layout.panelCols >= 3 ? num % 10 === 0 : num % 5 === 0) ||
        num === cols;
      if (!show) continue;
      const cx = gridX + c * (layout.cellW + layout.gapX) + layout.cellW / 2;
      ctx.fillText(String(num), cx, gridY - 6);
    }

    if (layout.bracketW >= 80) {
      ctx.textAlign = 'left';
      ctx.font = `600 ${layout.panelCols === 1 ? 9.5 : 8}px ${SANS_STACK}`;
      ctx.fillText('STAGES', bracketX + 10, gridY - 6);
    }

    // Lived fills
    ctx.fillStyle = '#141414';
    ctx.beginPath();
    for (let a = startAgeIdx; a <= endAgeIdx; a += 1) {
      const localRow = a - startAgeIdx;
      const row = data.years[a];
      const baseY = gridY + localRow * layout.yearStride;
      for (let i = 0; i < row.boxes.length; i += 1) {
        const box = row.boxes[i];
        const col = view === 'days' ? Math.floor(i / 7) : i;
        const r = view === 'days' ? i % 7 : 0;
        const bx = gridX + col * (layout.cellW + layout.gapX);
        const by = baseY + r * (layout.cellH + layout.gapY);

        if (notes[makeNoteId(view, formatISODate(box.start))]) {
          notedDots.push({
            x: bx + layout.cellW / 2,
            y: by + layout.cellH / 2,
            size: Math.min(layout.cellW, layout.cellH),
            lived: box.status === 'lived',
          });
        }

        if (box.status === 'lived') {
          drawRoundedRect(ctx, bx, by, layout.cellW, layout.cellH, radius);
        }
      }
    }
    ctx.fill();

    // Future outlines
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#c2c2c2';
    ctx.lineWidth = strokeW;
    ctx.beginPath();
    for (let a = startAgeIdx; a <= endAgeIdx; a += 1) {
      const localRow = a - startAgeIdx;
      const row = data.years[a];
      const baseY = gridY + localRow * layout.yearStride;
      for (let i = 0; i < row.boxes.length; i += 1) {
        const box = row.boxes[i];
        if (box.status !== 'future') continue;
        const col = view === 'days' ? Math.floor(i / 7) : i;
        const r = view === 'days' ? i % 7 : 0;
        const bx = gridX + col * (layout.cellW + layout.gapX) + strokeW / 2;
        const by = baseY + r * (layout.cellH + layout.gapY) + strokeW / 2;
        drawRoundedRect(
          ctx,
          bx,
          by,
          Math.max(0.5, layout.cellW - strokeW),
          Math.max(0.5, layout.cellH - strokeW),
          radius
        );
      }
    }
    ctx.fill();
    ctx.stroke();

    // Current box if inside this panel
    if (
      data.currentBox &&
      data.currentBox.age >= startAgeIdx &&
      data.currentBox.age <= endAgeIdx
    ) {
      const box = data.currentBox;
      const localRow = box.age - startAgeIdx;
      const col = view === 'days' ? Math.floor(box.unitIndex / 7) : box.unitIndex;
      const r = view === 'days' ? box.unitIndex % 7 : 0;
      const bx = gridX + col * (layout.cellW + layout.gapX);
      const by = gridY + localRow * layout.yearStride + r * (layout.cellH + layout.gapY);
      const bw = Math.max(1.2, Math.min(2.4, layout.cellW * 0.18));
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#0a0a0a';
      ctx.lineWidth = bw;
      ctx.beginPath();
      drawRoundedRect(
        ctx,
        bx + bw / 2,
        by + bw / 2,
        Math.max(0.8, layout.cellW - bw),
        Math.max(0.8, layout.cellH - bw),
        radius
      );
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0a0a0a';
      ctx.beginPath();
      ctx.arc(
        bx + layout.cellW / 2,
        by + layout.cellH / 2,
        Math.max(1.1, Math.min(layout.cellW, layout.cellH) * 0.2),
        0,
        Math.PI * 2
      );
      ctx.fill();
    }

    // Age labels
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const ageStep =
      view === 'weeks'
        ? layout.yearStride < 14
          ? 5
          : 5
        : view === 'months'
          ? layout.yearStride >= 16
            ? 1
            : 2
          : 1;
    const ageFont = layout.panelCols >= 3 ? 8.5 : layout.panelCols === 2 ? 9.5 : 10.5;
    ctx.font = `500 ${ageFont}px ${MONO_STACK}`;
    for (let a = startAgeIdx; a <= endAgeIdx; a += 1) {
      if (a !== startAgeIdx && a % ageStep !== 0 && a !== endAgeIdx) continue;
      const localRow = a - startAgeIdx;
      const cy = gridY + localRow * layout.yearStride + layout.yearHeight / 2;
      ctx.fillStyle = a % 10 === 0 ? '#141414' : '#737373';
      ctx.fillText(String(data.years[a].age), gridX - layout.labelGap, cy);
    }

    // Life stage brackets (clipped per panel)
    const stageFont = layout.panelCols === 1 ? 11.5 : 8.5;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `500 ${stageFont}px ${SANS_STACK}`;
    for (const stage of data.stages) {
      const sStart = Math.max(stage.startAge, startAgeIdx);
      const sEnd = Math.min(stage.endAge, endAgeIdx);
      if (sStart > sEnd) continue;

      const y1 = gridY + (sStart - startAgeIdx) * layout.yearStride;
      const y2 =
        gridY + (sEnd - startAgeIdx) * layout.yearStride + layout.yearHeight;
      ctx.strokeStyle = stage.shade;
      ctx.lineWidth = layout.panelCols >= 3 ? 2 : 1.75;
      ctx.beginPath();
      ctx.moveTo(bracketX, y1 + 1);
      ctx.lineTo(bracketX + 5, y1 + 1);
      ctx.lineTo(bracketX + 5, y2 - 1);
      ctx.lineTo(bracketX, y2 - 1);
      ctx.stroke();

      if (layout.bracketW >= 80) {
        const shortLabel =
          layout.panelCols >= 2
            ? stage.label.replace('Early Years', 'Early')
            : stage.label;
        ctx.fillStyle = stage.textShade;
        ctx.fillText(shortLabel, bracketX + 10, (y1 + y2) / 2);
      }
    }
  }

  // Note markers on top of boxes
  for (const nd of notedDots) {
    ctx.fillStyle = nd.lived ? '#ffffff' : '#0f0f0f';
    ctx.beginPath();
    ctx.arc(nd.x, nd.y, Math.max(1.3, nd.size * 0.22), 0, Math.PI * 2);
    ctx.fill();
  }

  // --- Footer Band: Compact Legend + Epic Quote ---
  const footRuleY = A4_PX_H - 118;
  ctx.strokeStyle = '#e5e5e5';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, footRuleY);
  ctx.lineTo(A4_PX_W - padX, footRuleY);
  ctx.stroke();

  // Compact horizontal legend
  const legY = footRuleY + 20;
  ctx.font = `500 12px ${SANS_STACK}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const legendEntries: Array<{ type: 'lived' | 'current' | 'future' | 'note'; label: string }> = [
    { type: 'lived', label: 'Lived' },
    { type: 'current', label: 'Current' },
    { type: 'future', label: 'Future' },
    { type: 'note', label: 'Note / Goal' },
  ];
  let lx = padX;
  for (const entry of legendEntries) {
    const sw = 12;
    if (entry.type === 'lived') {
      ctx.fillStyle = '#141414';
      ctx.fillRect(lx, legY - sw / 2, sw, sw);
    } else if (entry.type === 'current') {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#0a0a0a';
      ctx.lineWidth = 2;
      ctx.fillRect(lx, legY - sw / 2, sw, sw);
      ctx.strokeRect(lx, legY - sw / 2, sw, sw);
    } else if (entry.type === 'future') {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#bdbdbd';
      ctx.lineWidth = 1.2;
      ctx.fillRect(lx, legY - sw / 2, sw, sw);
      ctx.strokeRect(lx, legY - sw / 2, sw, sw);
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#0a0a0a';
      ctx.lineWidth = 1.5;
      ctx.fillRect(lx, legY - sw / 2, sw, sw);
      ctx.strokeRect(lx, legY - sw / 2, sw, sw);
      ctx.fillStyle = '#0a0a0a';
      ctx.beginPath();
      ctx.arc(lx + sw / 2, legY, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#525252';
    ctx.fillText(entry.label, lx + sw + 8, legY);
    lx += sw + 8 + ctx.measureText(entry.label).width + 26;
  }

  // Right-aligned stage hint if multi-column Days hid bracket text
  if (layout.bracketW < 80) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#737373';
    ctx.font = `500 10.5px ${SANS_STACK}`;
    ctx.fillText('Early 0–5 · School 6–17 · College 18–21 · Career 22–59 · Ret. 60+', A4_PX_W - padX, legY);
  }

  // Epic quote
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#0f0f0f';
  ctx.font = `600 19px ${SANS_STACK}`;
  ctx.fillText('“History only remembers how it finished.”', A4_PX_W / 2, footRuleY + 46);

  const pages: PdfPageImage[] = [
    {
      bytes: dataUrlToUint8Array(canvas.toDataURL('image/jpeg', 0.93)),
      pixelWidth: A4_PX_W,
      pixelHeight: A4_PX_H,
      pageWidthPt: A4_WIDTH_PT,
      pageHeightPt: A4_HEIGHT_PT,
    },
  ];

  // Optional Page 2+: A4 Milestones & Goals appendix when notes exist
  const allNotes: BoxNote[] = Object.values(notes).sort((a, b) =>
    a.startISO.localeCompare(b.startISO)
  );
  if (allNotes.length > 0) {
    const pageW = A4_PX_W;
    const pageH = A4_PX_H;
    const margin = 96;
    const usableW = pageW - margin * 2;
    const lineH = 30;

    let noteCanvas = document.createElement('canvas');
    let nctx = noteCanvas.getContext('2d');
    if (nctx) {
      const setupPage = (pageNum: number) => {
        noteCanvas = document.createElement('canvas');
        noteCanvas.width = pageW;
        noteCanvas.height = pageH;
        const c = noteCanvas.getContext('2d')!;
        c.fillStyle = '#ffffff';
        c.fillRect(0, 0, pageW, pageH);
        c.strokeStyle = '#e2e2e2';
        c.lineWidth = 1.5;
        c.strokeRect(framePad, framePad, pageW - framePad * 2, pageH - framePad * 2);

        c.fillStyle = '#737373';
        c.font = `700 16px ${SANS_STACK}`;
        c.textAlign = 'left';
        c.textBaseline = 'top';
        c.fillText(
          pageNum === 1 ? 'MILESTONES, GOALS & MEMORIES' : 'NOTES (CONTINUED)',
          margin,
          92
        );
        c.fillStyle = '#0f0f0f';
        c.font = `700 44px ${SANS_STACK}`;
        c.fillText(`${profile.name}’s Notes`, margin, 122);
        c.strokeStyle = '#e5e5e5';
        c.beginPath();
        c.moveTo(margin, 192);
        c.lineTo(pageW - margin, 192);
        c.stroke();
        return c;
      };

      const flushPage = () => {
        pages.push({
          bytes: dataUrlToUint8Array(noteCanvas.toDataURL('image/jpeg', 0.92)),
          pixelWidth: pageW,
          pixelHeight: pageH,
          pageWidthPt: A4_WIDTH_PT,
          pageHeightPt: A4_HEIGHT_PT,
        });
      };

      let pageNum = 1;
      nctx = setupPage(pageNum);
      let y = 228;

      for (const note of allNotes) {
        nctx.font = `400 22px ${SANS_STACK}`;
        const descLines = wrapTextLines(nctx, note.text, usableW - 40);
        const cardH = 104 + descLines.length * lineH;

        if (y + cardH > pageH - 110) {
          flushPage();
          pageNum += 1;
          nctx = setupPage(pageNum);
          y = 228;
        }

        nctx.fillStyle = '#fafafa';
        nctx.strokeStyle = '#e2e2e2';
        nctx.lineWidth = 1.4;
        nctx.beginPath();
        drawRoundedRect(nctx, margin, y, usableW, cardH - 14, 10);
        nctx.fill();
        nctx.stroke();

        nctx.fillStyle = '#525252';
        nctx.font = `700 15px ${SANS_STACK}`;
        const cat = note.category.toUpperCase();
        const sDate = parseCalendarDate(note.startISO);
        const eDate = parseCalendarDate(note.endISO);
        const range =
          sDate && eDate && note.startISO !== note.endISO
            ? `${formatDisplayDate(sDate)} – ${formatDisplayDate(eDate)}`
            : sDate
              ? formatDisplayDate(sDate)
              : note.startISO;
        nctx.fillText(
          `${cat}  ·  ${note.view.toUpperCase()}  ·  AGE ${note.age}  ·  ${range}`,
          margin + 24,
          y + 22
        );

        nctx.fillStyle = '#0f0f0f';
        nctx.font = `700 28px ${SANS_STACK}`;
        nctx.fillText(note.title, margin + 24, y + 48);

        nctx.fillStyle = '#4a4a4a';
        nctx.font = `400 21px ${SANS_STACK}`;
        descLines.forEach((ln, idx) => {
          nctx!.fillText(ln, margin + 24, y + 88 + idx * lineH);
        });

        y += cardH + 16;
      }

      flushPage();
    }
  }

  const pdfBytes = buildPdfFromJpegPages(pages);
  const blob = new Blob([pdfBytes.buffer as ArrayBuffer], {
    type: 'application/pdf',
  });
  const url = URL.createObjectURL(blob);
  const safeName = profile.name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const link = document.createElement('a');
  link.href = url;
  link.download = `${safeName || 'life-map'}-${view}-a4.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
}
