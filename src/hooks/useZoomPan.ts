import {
  RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { ViewMode } from '../types/lifeMap';
import {
  clampZoom,
  computeFitToWidthZoom,
  getGridMetrics,
  ZOOM_STEP,
} from '../lib/gridLayout';
import { useReducedMotion } from './useReducedMotion';

interface AnchorState {
  /** Logical coordinate ratio inside the grid area [0..1+] */
  relX: number;
  relY: number;
  /** Offset from viewport left/top edge */
  viewX: number;
  viewY: number;
}

interface UseZoomPanOptions {
  viewportRef: RefObject<HTMLDivElement | null>;
  view: ViewMode;
  yearCount: number;
}

const BUTTON_ZOOM_DURATION_MS = 240;

function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3;
}

export function useZoomPan({ viewportRef, view, yearCount }: UseZoomPanOptions) {
  const reducedMotion = useReducedMotion();
  const [zoom, setZoomState] = useState<number>(1);
  const zoomRef = useRef<number>(1);
  zoomRef.current = zoom;

  const anchorRef = useRef<AnchorState | null>(null);
  const hasAutoFittedRef = useRef(false);
  const animRafRef = useRef<number>(0);

  const cancelAnimation = useCallback(() => {
    if (animRafRef.current) {
      window.cancelAnimationFrame(animRafRef.current);
      animRafRef.current = 0;
    }
  }, []);

  useEffect(() => cancelAnimation, [cancelAnimation]);

  const applyZoomAnchored = useCallback(
    (nextRaw: number, clientX?: number, clientY?: number) => {
      const viewport = viewportRef.current;
      const nextZoom = clampZoom(Math.round(nextRaw * 1000) / 1000);
      const prevZoom = zoomRef.current;
      if (!viewport || Math.abs(nextZoom - prevZoom) < 0.0005) return;

      const rect = viewport.getBoundingClientRect();
      const viewX =
        clientX !== undefined ? clientX - rect.left : viewport.clientWidth / 2;
      const viewY =
        clientY !== undefined ? clientY - rect.top : viewport.clientHeight / 2;

      const prevMetrics = getGridMetrics(view, yearCount, prevZoom);
      const logicalX = viewport.scrollLeft + viewX;
      const logicalY = viewport.scrollTop + viewY;

      anchorRef.current = {
        relX:
          prevMetrics.gridWidth > 0
            ? (logicalX - prevMetrics.gridX) / prevMetrics.gridWidth
            : 0,
        relY:
          prevMetrics.gridHeight > 0
            ? (logicalY - prevMetrics.gridY) / prevMetrics.gridHeight
            : 0,
        viewX,
        viewY,
      };

      setZoomState(nextZoom);
    },
    [viewportRef, view, yearCount]
  );

  const animateZoomTo = useCallback(
    (targetRaw: number, resetHorizontalScroll = false) => {
      const viewport = viewportRef.current;
      if (!viewport) return;
      cancelAnimation();

      const targetZoom = clampZoom(Math.round(targetRaw * 100) / 100);
      const startZoom = zoomRef.current;
      if (Math.abs(targetZoom - startZoom) < 0.001) {
        if (resetHorizontalScroll) viewport.scrollLeft = 0;
        return;
      }

      if (reducedMotion) {
        if (resetHorizontalScroll) {
          anchorRef.current = null;
          setZoomState(targetZoom);
          viewport.scrollLeft = 0;
        } else {
          applyZoomAnchored(targetZoom);
        }
        return;
      }

      const viewX = viewport.clientWidth / 2;
      const viewY = viewport.clientHeight / 2;
      const startMetrics = getGridMetrics(view, yearCount, startZoom);
      const anchor: AnchorState = {
        relX:
          startMetrics.gridWidth > 0
            ? (viewport.scrollLeft + viewX - startMetrics.gridX) /
              startMetrics.gridWidth
            : 0,
        relY:
          startMetrics.gridHeight > 0
            ? (viewport.scrollTop + viewY - startMetrics.gridY) /
              startMetrics.gridHeight
            : 0,
        viewX,
        viewY,
      };

      const startTime = performance.now();
      const startScrollLeft = viewport.scrollLeft;

      const step = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / BUTTON_ZOOM_DURATION_MS);
        const eased = easeOutCubic(progress);
        const nextZoom = startZoom + (targetZoom - startZoom) * eased;

        if (resetHorizontalScroll) {
          anchorRef.current = null;
          viewport.scrollLeft = startScrollLeft * (1 - eased);
          setZoomState(progress >= 1 ? targetZoom : nextZoom);
        } else {
          anchorRef.current = anchor;
          setZoomState(progress >= 1 ? targetZoom : nextZoom);
        }

        if (progress < 1) {
          animRafRef.current = window.requestAnimationFrame(step);
        } else {
          animRafRef.current = 0;
          if (resetHorizontalScroll) viewport.scrollLeft = 0;
        }
      };

      animRafRef.current = window.requestAnimationFrame(step);
    },
    [viewportRef, view, yearCount, reducedMotion, cancelAnimation, applyZoomAnchored]
  );

  // Restore scroll position so the anchored point stays fixed right after layout updates.
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const viewport = viewportRef.current;
    if (!anchor || !viewport) return;
    anchorRef.current = null;

    const nextMetrics = getGridMetrics(view, yearCount, zoom);
    const nextLogicalX = nextMetrics.gridX + anchor.relX * nextMetrics.gridWidth;
    const nextLogicalY = nextMetrics.gridY + anchor.relY * nextMetrics.gridHeight;

    viewport.scrollLeft = Math.max(0, nextLogicalX - anchor.viewX);
    viewport.scrollTop = Math.max(0, nextLogicalY - anchor.viewY);
  }, [zoom, view, yearCount, viewportRef]);

  const zoomIn = useCallback(() => {
    animateZoomTo(zoomRef.current + ZOOM_STEP);
  }, [animateZoomTo]);

  const zoomOut = useCallback(() => {
    animateZoomTo(zoomRef.current - ZOOM_STEP);
  }, [animateZoomTo]);

  const fitToWidth = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const fitted = computeFitToWidthZoom(view, viewport.clientWidth);
    animateZoomTo(fitted, true);
  }, [viewportRef, view, animateZoomTo]);

  // Fit automatically on first mount if the container is narrower than default 100% width.
  useLayoutEffect(() => {
    if (hasAutoFittedRef.current) return;
    const viewport = viewportRef.current;
    if (!viewport || viewport.clientWidth === 0) return;
    hasAutoFittedRef.current = true;
    const defaultWidth = getGridMetrics(view, yearCount, 1).totalWidth;
    if (viewport.clientWidth < defaultWidth) {
      setZoomState(computeFitToWidthZoom(view, viewport.clientWidth));
    }
  }, [viewportRef, view, yearCount]);

  // Ctrl/Cmd + wheel zoom anchored to cursor position (instant, zero lag)
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      cancelAnimation();
      const factor = Math.exp(-event.deltaY * 0.0022);
      applyZoomAnchored(
        zoomRef.current * factor,
        event.clientX,
        event.clientY
      );
    };

    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', onWheel);
  }, [viewportRef, applyZoomAnchored, cancelAnimation]);

  // Two-finger pinch zoom on touch devices anchored to midpoint (instant, zero lag)
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    let pinchStartDist = 0;
    let pinchStartZoom = 1;

    const distance = (a: Touch, b: Touch) =>
      Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        cancelAnimation();
        pinchStartDist = distance(e.touches[0], e.touches[1]);
        pinchStartZoom = zoomRef.current;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 2 || pinchStartDist <= 0) return;
      e.preventDefault();
      const currentDist = distance(e.touches[0], e.touches[1]);
      const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      const nextZoom = pinchStartZoom * (currentDist / pinchStartDist);
      applyZoomAnchored(nextZoom, midX, midY);
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinchStartDist = 0;
      }
    };

    viewport.addEventListener('touchstart', onTouchStart, { passive: true });
    viewport.addEventListener('touchmove', onTouchMove, { passive: false });
    viewport.addEventListener('touchend', onTouchEnd, { passive: true });
    viewport.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      viewport.removeEventListener('touchstart', onTouchStart);
      viewport.removeEventListener('touchmove', onTouchMove);
      viewport.removeEventListener('touchend', onTouchEnd);
      viewport.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [viewportRef, applyZoomAnchored, cancelAnimation]);

  return {
    zoom,
    zoomIn,
    zoomOut,
    fitToWidth,
  };
}
