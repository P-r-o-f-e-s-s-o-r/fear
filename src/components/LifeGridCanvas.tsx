import {
  forwardRef,
  RefObject,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { LifeBox, LifeMapData, NotesMap } from '../types/lifeMap';
import { getBoxRect, getGridMetrics, hitTestBox } from '../lib/gridLayout';
import { getNoteIdForBox } from '../lib/notesStorage';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { BoxTooltip } from './BoxTooltip';

export interface LifeGridCanvasHandle {
  jumpToToday: () => void;
  jumpToBox: (box: LifeBox) => void;
}

interface LifeGridCanvasProps {
  data: LifeMapData;
  notes: NotesMap;
  zoom: number;
  viewportRef: RefObject<HTMLDivElement | null>;
  onSelectBox: (box: LifeBox) => void;
}

interface ActiveTooltip {
  box: LifeBox;
  clientX: number;
  clientY: number;
}

const MONO_STACK =
  "ui-monospace, 'SFMono-Regular', Menlo, Monaco, Consolas, 'Liberation Mono', monospace";
const SANS_STACK =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

export const LifeGridCanvas = forwardRef<
  LifeGridCanvasHandle,
  LifeGridCanvasProps
>(function LifeGridCanvas({ data, notes, zoom, viewportRef, onSelectBox }, ref) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reducedMotion = useReducedMotion();

  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [tooltip, setTooltip] = useState<ActiveTooltip | null>(null);
  const [viewEntering, setViewEntering] = useState(false);
  const hoveredBoxRef = useRef<LifeBox | null>(null);
  const hoverAlphaRef = useRef<number>(0);
  const hoverRafRef = useRef<number>(0);
  const drawRef = useRef<(pulsePhase?: number) => void>(() => {});
  const pulseRafRef = useRef<number>(0);
  const pulsePhaseRef = useRef<number>(0.35);
  const prevViewRef = useRef(data.view);

  const metrics = useMemo(
    () => getGridMetrics(data.view, data.years.length, zoom),
    [data.view, data.years.length, zoom]
  );

  // Measure viewport reactively
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const updateSize = () => {
      const nextW = viewport.clientWidth;
      const nextH = viewport.clientHeight;
      setViewportSize((prev) =>
        prev.width === nextW && prev.height === nextH
          ? prev
          : { width: nextW, height: nextH }
      );
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [viewportRef]);

  // Clear tooltip and trigger subtle entrance animation on view switch
  useEffect(() => {
    hoveredBoxRef.current = null;
    hoverAlphaRef.current = 0;
    setTooltip(null);
    if (prevViewRef.current !== data.view && !reducedMotion) {
      prevViewRef.current = data.view;
      setViewEntering(false);
      const id = window.requestAnimationFrame(() => setViewEntering(true));
      const timer = window.setTimeout(() => setViewEntering(false), 300);
      return () => {
        window.cancelAnimationFrame(id);
        window.clearTimeout(timer);
      };
    }
    prevViewRef.current = data.view;
  }, [data.view, data.totalBoxes, reducedMotion]);

  const spacerWidth = Math.max(metrics.totalWidth, viewportSize.width);
  const spacerHeight = metrics.totalHeight;
  const centerOffsetX = Math.max(
    0,
    (viewportSize.width - metrics.totalWidth) / 2
  );

  // Core virtualized draw routine
  const draw = useCallback(
    (pulsePhase = 1) => {
      const canvas = canvasRef.current;
      const viewport = viewportRef.current;
      if (!canvas || !viewport) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const viewW = viewportSize.width || viewport.clientWidth;
      const viewH = viewportSize.height || viewport.clientHeight;
      if (viewW <= 0 || viewH <= 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetPixelW = Math.round(viewW * dpr);
      const targetPixelH = Math.round(viewH * dpr);
      if (canvas.width !== targetPixelW || canvas.height !== targetPixelH) {
        canvas.width = targetPixelW;
        canvas.height = targetPixelH;
        canvas.style.width = `${viewW}px`;
        canvas.style.height = `${viewH}px`;
      }

      const scrollLeft = viewport.scrollLeft;
      const scrollTop = viewport.scrollTop;
      const originX = centerOffsetX - scrollLeft;
      const originY = -scrollTop;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, viewW, viewH);

      // Determine visible year range for O(visible) rendering
      const firstVisibleAge = Math.max(
        0,
        Math.floor(
          (scrollTop + metrics.headerHeight - metrics.gridY) /
            metrics.yearStride
        ) - 1
      );
      const lastVisibleAge = Math.min(
        data.years.length - 1,
        Math.ceil((scrollTop + viewH - metrics.gridY) / metrics.yearStride) + 1
      );

      const cellW = metrics.cellW;
      const cellH = metrics.cellH;
      const colStride = metrics.cellW + metrics.gapX;
      const rowStride = metrics.cellH + metrics.gapY;
      const isDays = data.view === 'days';

      const firstVisibleCol = Math.max(
        0,
        Math.floor((scrollLeft - centerOffsetX - metrics.gridX) / colStride) - 1
      );
      const lastVisibleCol = Math.min(
        metrics.cols - 1,
        Math.ceil(
          (scrollLeft + viewW - centerOffsetX - metrics.gridX) / colStride
        ) + 1
      );

      // 1) Draw visible boxes (lived, future, then save current for top layer)
      let visibleCurrentRect: { x: number; y: number; w: number; h: number } | null =
        null;
      let visibleHoveredRect: { x: number; y: number; w: number; h: number } | null =
        null;
      const hovered = hoveredBoxRef.current;

      const strokeWidth = Math.max(0.75, Math.min(1.1, zoom * 0.85));
      const radius = Math.min(2, Math.max(0, Math.min(cellW, cellH) * 0.14));

      const visibleNotedRects: Array<{
        x: number;
        y: number;
        w: number;
        h: number;
        lived: boolean;
      }> = [];

      // Batch lived fills and future strokes separately for blazing canvas speed
      ctx.fillStyle = '#141414';
      ctx.beginPath();
      for (let ageIdx = firstVisibleAge; ageIdx <= lastVisibleAge; ageIdx += 1) {
        const yearRow = data.years[ageIdx];
        if (!yearRow) continue;
        const baseY = originY + metrics.gridY + ageIdx * metrics.yearStride;
        const boxes = yearRow.boxes;

        if (isDays) {
          const startIdx = Math.max(0, firstVisibleCol * 7);
          const endIdx = Math.min(boxes.length - 1, (lastVisibleCol + 1) * 7 - 1);
          for (let i = startIdx; i <= endIdx; i += 1) {
            const box = boxes[i];
            const col = Math.floor(i / 7);
            const row = i % 7;
            const bx = originX + metrics.gridX + col * colStride;
            const by = baseY + row * rowStride;
            if (notes[getNoteIdForBox(data.view, box)]) {
              visibleNotedRects.push({
                x: bx,
                y: by,
                w: cellW,
                h: cellH,
                lived: box.status === 'lived',
              });
            }
            if (box.status !== 'lived') continue;
            if (radius >= 0.9) {
              ctx.roundRect(bx, by, cellW, cellH, radius);
            } else {
              ctx.rect(bx, by, cellW, cellH);
            }
          }
        } else {
          const endIdx = Math.min(boxes.length - 1, lastVisibleCol);
          for (let i = firstVisibleCol; i <= endIdx; i += 1) {
            const box = boxes[i];
            const bx = originX + metrics.gridX + i * colStride;
            if (notes[getNoteIdForBox(data.view, box)]) {
              visibleNotedRects.push({
                x: bx,
                y: baseY,
                w: cellW,
                h: cellH,
                lived: box.status === 'lived',
              });
            }
            if (box.status !== 'lived') continue;
            if (radius >= 0.9) {
              ctx.roundRect(bx, baseY, cellW, cellH, radius);
            } else {
              ctx.rect(bx, baseY, cellW, cellH);
            }
          }
        }
      }
      ctx.fill();

      // Batch future boxes
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#c4c4c4';
      ctx.lineWidth = strokeWidth;
      ctx.beginPath();
      const halfStroke = strokeWidth / 2;
      for (let ageIdx = firstVisibleAge; ageIdx <= lastVisibleAge; ageIdx += 1) {
        const yearRow = data.years[ageIdx];
        if (!yearRow) continue;
        const baseY = originY + metrics.gridY + ageIdx * metrics.yearStride;
        const boxes = yearRow.boxes;

        if (isDays) {
          const startIdx = Math.max(0, firstVisibleCol * 7);
          const endIdx = Math.min(boxes.length - 1, (lastVisibleCol + 1) * 7 - 1);
          for (let i = startIdx; i <= endIdx; i += 1) {
            const box = boxes[i];
            if (box.status === 'current') {
              const col = Math.floor(i / 7);
              const row = i % 7;
              visibleCurrentRect = {
                x: originX + metrics.gridX + col * colStride,
                y: baseY + row * rowStride,
                w: cellW,
                h: cellH,
              };
            } else if (box.status === 'future') {
              const col = Math.floor(i / 7);
              const row = i % 7;
              const bx = originX + metrics.gridX + col * colStride + halfStroke;
              const by = baseY + row * rowStride + halfStroke;
              const bw = Math.max(0.5, cellW - strokeWidth);
              const bh = Math.max(0.5, cellH - strokeWidth);
              if (radius >= 0.9) {
                ctx.roundRect(bx, by, bw, bh, Math.max(0, radius - 0.3));
              } else {
                ctx.rect(bx, by, bw, bh);
              }
            }
            if (hovered && hovered.index === box.index) {
              const col = Math.floor(i / 7);
              const row = i % 7;
              visibleHoveredRect = {
                x: originX + metrics.gridX + col * colStride,
                y: baseY + row * rowStride,
                w: cellW,
                h: cellH,
              };
            }
          }
        } else {
          const endIdx = Math.min(boxes.length - 1, lastVisibleCol);
          for (let i = firstVisibleCol; i <= endIdx; i += 1) {
            const box = boxes[i];
            const bx = originX + metrics.gridX + i * colStride;
            if (box.status === 'current') {
              visibleCurrentRect = { x: bx, y: baseY, w: cellW, h: cellH };
            } else if (box.status === 'future') {
              const sx = bx + halfStroke;
              const sy = baseY + halfStroke;
              const bw = Math.max(0.5, cellW - strokeWidth);
              const bh = Math.max(0.5, cellH - strokeWidth);
              if (radius >= 0.9) {
                ctx.roundRect(sx, sy, bw, bh, Math.max(0, radius - 0.3));
              } else {
                ctx.rect(sx, sy, bw, bh);
              }
            }
            if (hovered && hovered.index === box.index) {
              visibleHoveredRect = { x: bx, y: baseY, w: cellW, h: cellH };
            }
          }
        }
      }
      ctx.fill();
      ctx.stroke();

      // 2) Draw current box outline + gentle monochrome pulse
      if (visibleCurrentRect) {
        const { x, y, w, h } = visibleCurrentRect;

        if (!reducedMotion) {
          const expand = 1.5 + pulsePhase * 3.5;
          const alpha = 0.34 * (1 - pulsePhase);
          ctx.strokeStyle = `rgba(15, 15, 15, ${alpha.toFixed(3)})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(
            x - expand,
            y - expand,
            w + expand * 2,
            h + expand * 2,
            Math.max(1.5, radius + 1.5)
          );
          ctx.stroke();
        }

        const innerBorder = reducedMotion
          ? Math.max(2, Math.min(2.6, zoom * 2))
          : 1.8 + (1 - pulsePhase) * 0.7;
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#0a0a0a';
        ctx.lineWidth = innerBorder;
        ctx.beginPath();
        ctx.roundRect(
          x + innerBorder / 2,
          y + innerBorder / 2,
          Math.max(1, w - innerBorder),
          Math.max(1, h - innerBorder),
          Math.max(0.5, radius)
        );
        ctx.fill();
        ctx.stroke();

        // Subtle center dot for tiny zoomed-out current boxes so it stays unmistakable
        if (Math.min(w, h) >= 5) {
          const dotR = Math.max(1.2, Math.min(w, h) * 0.16);
          ctx.fillStyle = '#0a0a0a';
          ctx.beginPath();
          ctx.arc(x + w / 2, y + h / 2, dotR, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 2.5) Crisp monochrome markers for boxes with saved notes
      if (visibleNotedRects.length > 0) {
        for (const nr of visibleNotedRects) {
          const dotR = Math.max(1.8, Math.min(nr.w, nr.h) * 0.21);
          const cx = nr.x + nr.w / 2;
          const cy = nr.y + nr.h / 2;
          if (!nr.lived) {
            ctx.strokeStyle = '#0f0f0f';
            ctx.lineWidth = Math.max(1.1, Math.min(1.6, zoom * 1.15));
            ctx.beginPath();
            ctx.roundRect(
              nr.x + 0.75,
              nr.y + 0.75,
              Math.max(1, nr.w - 1.5),
              Math.max(1, nr.h - 1.5),
              Math.max(0.5, radius)
            );
            ctx.stroke();
          }
          ctx.fillStyle = nr.lived ? '#ffffff' : '#0f0f0f';
          ctx.beginPath();
          ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 3) Subtle hover outline with smooth opacity fade
      if (visibleHoveredRect && hoverAlphaRef.current > 0.01) {
        const { x, y, w, h } = visibleHoveredRect;
        ctx.strokeStyle = `rgba(15, 15, 15, ${hoverAlphaRef.current.toFixed(3)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(
          x - 1.5,
          y - 1.5,
          w + 3,
          h + 3,
          Math.max(1.5, radius + 1.2)
        );
        ctx.stroke();
      }

      // 4) Age labels on the left
      const labelFontSize = Math.max(9, Math.min(11, Math.round(10 * zoom)));
      ctx.font = `500 ${labelFontSize}px ${MONO_STACK}`;
      ctx.fillStyle = '#6b6b6b';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';

      let ageStep = 1;
      if (data.view === 'weeks') {
        ageStep = metrics.yearStride >= 18 ? 1 : metrics.yearStride >= 12 ? 5 : 5;
      } else if (data.view === 'months') {
        ageStep = metrics.yearStride >= 16 ? 1 : 2;
      }

      const ageRightX = originX + metrics.gridX - metrics.labelGap;
      const lastAgeIdx = data.years.length - 1;

      for (let ageIdx = firstVisibleAge; ageIdx <= lastVisibleAge; ageIdx += 1) {
        const shouldDraw =
          ageIdx === 0 ||
          ageIdx % ageStep === 0 ||
          (ageIdx === lastAgeIdx &&
            (lastAgeIdx % ageStep) * metrics.yearStride >= labelFontSize + 4);
        if (!shouldDraw) continue;

        const cy =
          originY +
          metrics.gridY +
          ageIdx * metrics.yearStride +
          metrics.yearHeight / 2;
        if (cy < metrics.headerHeight - 6 || cy > viewH + 12) continue;

        ctx.fillStyle = ageIdx % 10 === 0 ? '#1f1f1f' : '#737373';
        ctx.fillText(String(data.years[ageIdx].age), ageRightX, cy);
      }

      // 5) Life stage brackets in the right margin (strictly greyscale + text)
      const bracketBaseX = originX + metrics.bracketX;
      const tickLen = 6;
      const stageFontSize = Math.max(9.5, Math.min(11, 10.5 * Math.min(zoom, 1.15)));
      ctx.font = `500 ${stageFontSize}px ${SANS_STACK}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';

      for (const stage of data.stages) {
        const y1 =
          originY + metrics.gridY + stage.startAge * metrics.yearStride;
        const y2 =
          originY +
          metrics.gridY +
          stage.endAge * metrics.yearStride +
          metrics.yearHeight;

        if (y2 < metrics.headerHeight || y1 > viewH) continue;

        ctx.strokeStyle = stage.shade;
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        ctx.moveTo(bracketBaseX, y1 + 1);
        ctx.lineTo(bracketBaseX + tickLen, y1 + 1);
        ctx.lineTo(bracketBaseX + tickLen, y2 - 1);
        ctx.lineTo(bracketBaseX, y2 - 1);
        ctx.stroke();

        // Keep label cleanly visible within viewport bounds for tall stages
        const visTop = Math.max(y1 + 8, metrics.headerHeight + 12);
        const visBot = Math.min(y2 - 8, viewH - 12);
        const midY =
          visTop <= visBot
            ? Math.min(Math.max((y1 + y2) / 2, visTop), visBot)
            : (y1 + y2) / 2;

        ctx.fillStyle = stage.textShade;
        ctx.fillText(stage.label, bracketBaseX + tickLen + 8, midY);
      }

      // 6) Solid opaque sticky unit-number header bar (zero bleed-through while scrolling)
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, viewW, metrics.headerHeight);
      ctx.strokeStyle = scrollTop > 2 ? '#dcdcdc' : '#ededed';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, metrics.headerHeight - 0.5);
      ctx.lineTo(viewW, metrics.headerHeight - 0.5);
      ctx.stroke();

      const headerFontSize = Math.max(9.5, Math.min(11, Math.round(9.5 * zoom)));
      ctx.font = `500 ${headerFontSize}px ${MONO_STACK}`;
      ctx.fillStyle = '#6b6b6b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const unitY = metrics.headerHeight / 2 + 1;

      // Subtle "AGE" caption on top-left corner
      ctx.textAlign = 'right';
      ctx.fillStyle = '#8c8c8c';
      ctx.font = `600 9px ${SANS_STACK}`;
      ctx.fillText('AGE', ageRightX, unitY);

      ctx.font = `500 ${headerFontSize}px ${MONO_STACK}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#6b6b6b';

      let lastLabelX = -9999;
      for (let col = 0; col < metrics.cols; col += 1) {
        const unitNum = col + 1;
        let show = false;
        if (data.view === 'months') {
          show = true;
        } else {
          show =
            unitNum === 1 ||
            unitNum % 5 === 0 ||
            unitNum === metrics.cols;
        }
        if (!show) continue;

        const cx = originX + metrics.gridX + col * colStride + cellW / 2;
        if (cx < -20 || cx > viewW + 20) continue;

        // Avoid collisions when zoomed very far out
        const minSpacing = unitNum === metrics.cols ? 20 : 22;
        if (cx - lastLabelX < minSpacing && unitNum !== 1) continue;
        lastLabelX = cx;

        ctx.fillText(String(unitNum), cx, unitY);
      }

      // Subtle "STAGES" caption above brackets
      ctx.textAlign = 'left';
      ctx.fillStyle = '#8c8c8c';
      ctx.font = `600 9px ${SANS_STACK}`;
      ctx.fillText('STAGES', bracketBaseX + tickLen + 8, unitY);
    },
    [data, notes, metrics, viewportSize, centerOffsetX, zoom, reducedMotion, viewportRef]
  );

  drawRef.current = draw;

  // Redraw whenever data, zoom, viewport size, or reducedMotion changes
  useEffect(() => {
    drawRef.current(reducedMotion ? 1 : pulsePhaseRef.current);
  }, [draw, reducedMotion]);

  // Redraw smoothly on scroll + dismiss tooltip when scrolling
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    let scrollRaf = 0;
    const onScroll = () => {
      hoveredBoxRef.current = null;
      setTooltip((current) => (current ? null : current));
      if (scrollRaf) return;
      scrollRaf = window.requestAnimationFrame(() => {
        scrollRaf = 0;
        drawRef.current(reducedMotion ? 1 : pulsePhaseRef.current);
      });
    };

    viewport.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      if (scrollRaf) window.cancelAnimationFrame(scrollRaf);
      viewport.removeEventListener('scroll', onScroll);
      window.removeEventListener('scroll', onScroll);
    };
  }, [viewportRef, reducedMotion]);

  // Gentle pulse animation loop ONLY when current box is visible and motion is allowed
  useEffect(() => {
    if (reducedMotion || !data.currentBox) {
      if (pulseRafRef.current) {
        window.cancelAnimationFrame(pulseRafRef.current);
        pulseRafRef.current = 0;
      }
      return;
    }

    const viewport = viewportRef.current;
    if (!viewport) return;

    let active = true;
    const step = (now: number) => {
      if (!active) return;
      const box = data.currentBox;
      if (box) {
        const rect = getBoxRect(box, metrics);
        const scrollTop = viewport.scrollTop;
        const scrollLeft = viewport.scrollLeft;
        const viewW = viewport.clientWidth;
        const viewH = viewport.clientHeight;
        const drawX = rect.x + centerOffsetX - scrollLeft;
        const drawY = rect.y - scrollTop;

        const isVisible =
          drawX + rect.w >= -10 &&
          drawX <= viewW + 10 &&
          drawY + rect.h >= metrics.headerHeight - 10 &&
          drawY <= viewH + 10;

        if (isVisible) {
          // Calm cosine breathing wave 0 -> 1 (~3.2s cycle)
          const phase = 0.5 - 0.5 * Math.cos(now / 510);
          pulsePhaseRef.current = phase;
          drawRef.current(phase);
        }
      }
      pulseRafRef.current = window.requestAnimationFrame(step);
    };

    pulseRafRef.current = window.requestAnimationFrame(step);
    return () => {
      active = false;
      if (pulseRafRef.current) {
        window.cancelAnimationFrame(pulseRafRef.current);
        pulseRafRef.current = 0;
      }
    };
  }, [reducedMotion, data.currentBox, metrics, centerOffsetX, viewportRef]);

  // Imperative Jump helpers
  const scrollToBox = useCallback(
    (box: LifeBox) => {
      const viewport = viewportRef.current;
      if (!viewport) return;

      const vpRect = viewport.getBoundingClientRect();
      if (vpRect.top < 50 || vpRect.top > window.innerHeight * 0.65) {
        viewport.scrollIntoView({
          behavior: reducedMotion ? 'auto' : 'smooth',
          block: 'start',
        });
      }

      const rect = getBoxRect(box, metrics);
      const targetTop = Math.max(
        0,
        rect.y -
          metrics.headerHeight -
          (viewport.clientHeight - metrics.headerHeight) / 2 +
          rect.h / 2
      );
      const targetLeft = Math.max(
        0,
        rect.x + centerOffsetX - viewport.clientWidth / 2 + rect.w / 2
      );

      viewport.scrollTo({
        top: targetTop,
        left: targetLeft,
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
    },
    [viewportRef, metrics, centerOffsetX, reducedMotion]
  );

  useImperativeHandle(
    ref,
    () => ({
      jumpToToday: () => {
        if (data.currentBox) scrollToBox(data.currentBox);
      },
      jumpToBox: scrollToBox,
    }),
    [data.currentBox, scrollToBox]
  );

  const resolveBoxAtClient = useCallback(
    (clientX: number, clientY: number): LifeBox | null => {
      const viewport = viewportRef.current;
      if (!viewport) return null;
      const vpRect = viewport.getBoundingClientRect();
      const localX = clientX - vpRect.left;
      const localY = clientY - vpRect.top;

      // Ignore sticky header band
      if (localY < metrics.headerHeight) return null;

      const logicalX = localX + viewport.scrollLeft - centerOffsetX;
      const logicalY = localY + viewport.scrollTop;
      return hitTestBox(data, metrics, logicalX, logicalY);
    },
    [viewportRef, data, metrics, centerOffsetX]
  );

  const animateHoverAlpha = useCallback(
    (targetAlpha: number) => {
      if (reducedMotion) {
        hoverAlphaRef.current = targetAlpha;
        drawRef.current(1);
        return;
      }
      if (hoverRafRef.current) return;
      const tick = () => {
        const diff = targetAlpha - hoverAlphaRef.current;
        hoverAlphaRef.current += diff * 0.28;
        if (Math.abs(diff) <= 0.02) {
          hoverAlphaRef.current = targetAlpha;
          hoverRafRef.current = 0;
          drawRef.current(pulsePhaseRef.current);
          return;
        }
        drawRef.current(pulsePhaseRef.current);
        hoverRafRef.current = window.requestAnimationFrame(tick);
      };
      hoverRafRef.current = window.requestAnimationFrame(tick);
    },
    [reducedMotion]
  );

  useEffect(() => {
    return () => {
      if (hoverRafRef.current) window.cancelAnimationFrame(hoverRafRef.current);
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch') return;
    const hit = resolveBoxAtClient(e.clientX, e.clientY);
    const prev = hoveredBoxRef.current;
    hoveredBoxRef.current = hit;

    if (prev?.index !== hit?.index) {
      if (hit) {
        hoverAlphaRef.current = prev ? 1 : 0.25;
        animateHoverAlpha(1);
      } else {
        hoverAlphaRef.current = 0;
        drawRef.current(reducedMotion ? 1 : pulsePhaseRef.current);
      }
    }

    setTooltip(
      hit
        ? {
            box: hit,
            clientX: e.clientX,
            clientY: e.clientY,
          }
        : null
    );
  };

  const handlePointerLeave = () => {
    if (hoveredBoxRef.current) {
      hoveredBoxRef.current = null;
      hoverAlphaRef.current = 0;
      drawRef.current(reducedMotion ? 1 : pulsePhaseRef.current);
    }
    setTooltip(null);
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const hit = resolveBoxAtClient(e.clientX, e.clientY);
    if (!hit) return;
    setTooltip(null);
    onSelectBox(hit);
  };

  return (
    <>
      <div
        ref={viewportRef}
        className="grid-viewport"
        role="region"
        aria-label={`Interactive ${data.view} life calendar grid`}
      >
        <div
          className="grid-spacer"
          style={{
            width: `${spacerWidth}px`,
            height: `${spacerHeight}px`,
          }}
        >
          <canvas
            ref={canvasRef}
            className={`grid-canvas ${viewEntering ? 'is-view-entering' : ''}`}
            onPointerMove={handlePointerMove}
            onPointerLeave={handlePointerLeave}
            onClick={handleClick}
            aria-label={`Grid showing ${data.totalBoxes.toLocaleString('en-US')} ${data.view}`}
          />
        </div>
      </div>

      {tooltip && (
        <BoxTooltip
          box={tooltip.box}
          view={data.view}
          note={notes[getNoteIdForBox(data.view, tooltip.box)] ?? null}
          clientX={tooltip.clientX}
          clientY={tooltip.clientY}
        />
      )}
    </>
  );
});
