import { useCallback, useEffect, useRef, useState } from 'react';

export interface GalleryZoomState {
  scale: number;
  x: number;
  y: number;
}

interface UseGalleryZoomOptions {
  enableWheelZoom?: boolean;
  onSingleTapMobile?: () => void;
}

const MIN_SCALE = 1;
const MAX_SCALE = 3;
const DOUBLE_TAP_SCALE = 2;
const ZOOM_EPSILON = 0.02;
const DOUBLE_TAP_MS = 280;
const DOUBLE_TAP_MAX_DIST_PX = 32;
const SINGLE_TAP_DELAY_MS = 240;
const MOBILE_MEDIA_QUERY = '(max-width: 768px)';

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function getTouchDistance(t1: Touch, t2: Touch) {
  return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
}

function getTouchMidpoint(t1: Touch, t2: Touch) {
  return {
    x: (t1.clientX + t2.clientX) / 2,
    y: (t1.clientY + t2.clientY) / 2,
  };
}

function clampOffsets(
  nextX: number,
  nextY: number,
  scale: number,
  rect: DOMRect
): { x: number; y: number } {
  if (scale <= MIN_SCALE + ZOOM_EPSILON) {
    return { x: 0, y: 0 };
  }
  const maxX = Math.max(0, (rect.width * (scale - 1)) / 2);
  const maxY = Math.max(0, (rect.height * (scale - 1)) / 2);
  return {
    x: clamp(nextX, -maxX, maxX),
    y: clamp(nextY, -maxY, maxY),
  };
}

export function useGalleryZoom<T extends HTMLElement = HTMLDivElement>({
  enableWheelZoom = false,
  onSingleTapMobile,
}: UseGalleryZoomOptions = {}) {
  const zoomTargetRef = useRef<T | null>(null);
  const [zoom, setZoom] = useState<GalleryZoomState>({ scale: 1, x: 0, y: 0 });
  const zoomRef = useRef<GalleryZoomState>(zoom);
  zoomRef.current = zoom;

  const didGestureRef = useRef(false);
  const singleTapTimerRef = useRef<number | null>(null);
  const onSingleTapRef = useRef(onSingleTapMobile);
  onSingleTapRef.current = onSingleTapMobile;

  const applyZoom = useCallback((next: GalleryZoomState) => {
    const normalized: GalleryZoomState =
      next.scale <= MIN_SCALE + ZOOM_EPSILON
        ? { scale: 1, x: 0, y: 0 }
        : {
            scale: clamp(next.scale, MIN_SCALE, MAX_SCALE),
            x: next.x,
            y: next.y,
          };
    const el = zoomTargetRef.current;
    if (el) {
      el.style.setProperty('--bn-zoom-x', `${normalized.x}px`);
      el.style.setProperty('--bn-zoom-y', `${normalized.y}px`);
      el.style.setProperty('--bn-zoom-scale', `${normalized.scale}`);
    }
    zoomRef.current = normalized;
    setZoom(normalized);
  }, []);

  const resetZoom = useCallback(() => {
    if (singleTapTimerRef.current !== null) {
      window.clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = null;
    }
    applyZoom({ scale: 1, x: 0, y: 0 });
  }, [applyZoom]);

  const toggleDoubleTapZoom = useCallback(
    (clientX: number, clientY: number) => {
      const el = zoomTargetRef.current;
      if (!el) return;
      if (zoomRef.current.scale > MIN_SCALE + ZOOM_EPSILON) {
        applyZoom({ scale: 1, x: 0, y: 0 });
        return;
      }
      const rect = el.getBoundingClientRect();
      const offsetX = rect.left + rect.width / 2 - clientX;
      const offsetY = rect.top + rect.height / 2 - clientY;
      const clamped = clampOffsets(
        offsetX * (DOUBLE_TAP_SCALE - 1),
        offsetY * (DOUBLE_TAP_SCALE - 1),
        DOUBLE_TAP_SCALE,
        rect
      );
      applyZoom({ scale: DOUBLE_TAP_SCALE, x: clamped.x, y: clamped.y });
    },
    [applyZoom]
  );

  useEffect(() => {
    const el = zoomTargetRef.current;
    if (!el) return;

    const mobileMq = window.matchMedia(MOBILE_MEDIA_QUERY);

    let mode: 'idle' | 'pinch' | 'pan' = 'idle';
    let pinchStartDist = 0;
    let pinchStartScale = 1;
    let pinchStartOffset = { x: 0, y: 0 };
    let pinchStartMid = { x: 0, y: 0 };

    let panStartTouch = { x: 0, y: 0 };
    let panStartOffset = { x: 0, y: 0 };

    let tapCandidate: {
      x: number;
      y: number;
      scrollX: number;
      scrollY: number;
      time: number;
      moved: boolean;
    } | null = null;
    let lastTap = { time: 0, x: 0, y: 0 };

    const onWindowScroll = () => {
      if (tapCandidate) {
        tapCandidate.moved = true;
      }
      if (singleTapTimerRef.current !== null) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (!mobileMq.matches) return;
      didGestureRef.current = false;

      if (e.touches.length === 2) {
        if (singleTapTimerRef.current !== null) {
          window.clearTimeout(singleTapTimerRef.current);
          singleTapTimerRef.current = null;
        }
        mode = 'pinch';
        tapCandidate = null;
        pinchStartDist = getTouchDistance(e.touches[0], e.touches[1]);
        pinchStartScale = zoomRef.current.scale;
        pinchStartOffset = { x: zoomRef.current.x, y: zoomRef.current.y };
        pinchStartMid = getTouchMidpoint(e.touches[0], e.touches[1]);
        didGestureRef.current = true;
        return;
      }

      if (e.touches.length === 1) {
        const touch = e.touches[0];
        tapCandidate = {
          x: touch.clientX,
          y: touch.clientY,
          scrollX: window.scrollX,
          scrollY: window.scrollY,
          time: Date.now(),
          moved: false,
        };
        if (zoomRef.current.scale > MIN_SCALE + ZOOM_EPSILON) {
          mode = 'pan';
          panStartTouch = { x: touch.clientX, y: touch.clientY };
          panStartOffset = { x: zoomRef.current.x, y: zoomRef.current.y };
        } else {
          mode = 'idle';
        }
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!mobileMq.matches) return;

      if (mode === 'pinch' && e.touches.length === 2) {
        if (e.cancelable) e.preventDefault();
        const dist = getTouchDistance(e.touches[0], e.touches[1]);
        if (pinchStartDist <= 0) return;

        const nextScale = clamp(
          pinchStartScale * (dist / pinchStartDist),
          MIN_SCALE,
          MAX_SCALE
        );
        const mid = getTouchMidpoint(e.touches[0], e.touches[1]);
        const rect = el.getBoundingClientRect();
        const clamped = clampOffsets(
          pinchStartOffset.x + (mid.x - pinchStartMid.x),
          pinchStartOffset.y + (mid.y - pinchStartMid.y),
          nextScale,
          rect
        );
        didGestureRef.current = true;
        applyZoom({ scale: nextScale, x: clamped.x, y: clamped.y });
        return;
      }

      if (
        mode === 'pan' &&
        e.touches.length === 1 &&
        zoomRef.current.scale > MIN_SCALE + ZOOM_EPSILON
      ) {
        if (e.cancelable) e.preventDefault();
        const touch = e.touches[0];
        const dx = touch.clientX - panStartTouch.x;
        const dy = touch.clientY - panStartTouch.y;
        if (tapCandidate && Math.hypot(dx, dy) > 6) {
          tapCandidate.moved = true;
          didGestureRef.current = true;
        }
        const rect = el.getBoundingClientRect();
        const clamped = clampOffsets(
          panStartOffset.x + dx,
          panStartOffset.y + dy,
          zoomRef.current.scale,
          rect
        );
        applyZoom({
          scale: zoomRef.current.scale,
          x: clamped.x,
          y: clamped.y,
        });
        return;
      }

      if (tapCandidate && e.touches.length === 1) {
        const touch = e.touches[0];
        if (
          Math.hypot(touch.clientX - tapCandidate.x, touch.clientY - tapCandidate.y) > 8 ||
          Math.abs(window.scrollY - tapCandidate.scrollY) > 2 ||
          Math.abs(window.scrollX - tapCandidate.scrollX) > 2
        ) {
          tapCandidate.moved = true;
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!mobileMq.matches) return;

      if (mode === 'pinch') {
        if (e.touches.length < 2) {
          mode = 'idle';
          if (zoomRef.current.scale <= MIN_SCALE + ZOOM_EPSILON) {
            applyZoom({ scale: 1, x: 0, y: 0 });
          }
        }
        tapCandidate = null;
        return;
      }

      if (mode === 'pan') {
        mode = 'idle';
      }

      const scrolledSinceStart =
        tapCandidate !== null &&
        (Math.abs(window.scrollY - tapCandidate.scrollY) > 2 ||
          Math.abs(window.scrollX - tapCandidate.scrollX) > 2);
      const changedTouch = e.changedTouches[0];
      const movedOnEnd =
        tapCandidate !== null &&
        changedTouch !== undefined &&
        Math.hypot(changedTouch.clientX - tapCandidate.x, changedTouch.clientY - tapCandidate.y) > 8;
      const isQuickTap =
        tapCandidate !== null && Date.now() - tapCandidate.time <= 300;

      if (
        e.touches.length === 0 &&
        tapCandidate &&
        !tapCandidate.moved &&
        !scrolledSinceStart &&
        !movedOnEnd &&
        isQuickTap
      ) {
        const now = Date.now();
        const isDoubleTap =
          now - lastTap.time <= DOUBLE_TAP_MS &&
          Math.hypot(tapCandidate.x - lastTap.x, tapCandidate.y - lastTap.y) <=
            DOUBLE_TAP_MAX_DIST_PX;

        if (isDoubleTap) {
          if (singleTapTimerRef.current !== null) {
            window.clearTimeout(singleTapTimerRef.current);
            singleTapTimerRef.current = null;
          }
          lastTap = { time: 0, x: 0, y: 0 };
          didGestureRef.current = true;
          toggleDoubleTapZoom(tapCandidate.x, tapCandidate.y);
        } else {
          lastTap = { time: now, x: tapCandidate.x, y: tapCandidate.y };
          if (
            onSingleTapRef.current &&
            zoomRef.current.scale <= MIN_SCALE + ZOOM_EPSILON
          ) {
            if (singleTapTimerRef.current !== null) {
              window.clearTimeout(singleTapTimerRef.current);
            }
            singleTapTimerRef.current = window.setTimeout(() => {
              singleTapTimerRef.current = null;
              onSingleTapRef.current?.();
            }, SINGLE_TAP_DELAY_MS);
          }
        }
      }

      tapCandidate = null;
    };

    const onTouchCancel = () => {
      mode = 'idle';
      tapCandidate = null;
      if (singleTapTimerRef.current !== null) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
    };

    // Desktop mouse wheel zoom + pan + double-click (only when enableWheelZoom is active on >= 769px)
    let isMouseDragging = false;
    let mouseDragStart = { x: 0, y: 0 };
    let mouseOffsetStart = { x: 0, y: 0 };

    const onWheel = (e: WheelEvent) => {
      if (!enableWheelZoom || mobileMq.matches) return;
      if (e.cancelable) e.preventDefault();

      const current = zoomRef.current;
      const zoomFactor = Math.exp(-e.deltaY * 0.0022);
      const nextScale = clamp(current.scale * zoomFactor, MIN_SCALE, MAX_SCALE);

      if (nextScale <= MIN_SCALE + ZOOM_EPSILON) {
        applyZoom({ scale: 1, x: 0, y: 0 });
        return;
      }

      const rect = el.getBoundingClientRect();
      const cursorFromCenterX = e.clientX - (rect.left + rect.width / 2);
      const cursorFromCenterY = e.clientY - (rect.top + rect.height / 2);
      const ratio = nextScale / current.scale;

      const rawX = cursorFromCenterX - (cursorFromCenterX - current.x) * ratio;
      const rawY = cursorFromCenterY - (cursorFromCenterY - current.y) * ratio;
      const clamped = clampOffsets(rawX, rawY, nextScale, rect);

      applyZoom({ scale: nextScale, x: clamped.x, y: clamped.y });
    };

    const onMouseDown = (e: MouseEvent) => {
      if (!enableWheelZoom || mobileMq.matches || e.button !== 0) return;
      if (zoomRef.current.scale <= MIN_SCALE + ZOOM_EPSILON) return;
      isMouseDragging = true;
      didGestureRef.current = false;
      mouseDragStart = { x: e.clientX, y: e.clientY };
      mouseOffsetStart = { x: zoomRef.current.x, y: zoomRef.current.y };
      e.preventDefault();
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!isMouseDragging) return;
      const dx = e.clientX - mouseDragStart.x;
      const dy = e.clientY - mouseDragStart.y;
      if (Math.hypot(dx, dy) > 4) {
        didGestureRef.current = true;
      }
      const rect = el.getBoundingClientRect();
      const clamped = clampOffsets(
        mouseOffsetStart.x + dx,
        mouseOffsetStart.y + dy,
        zoomRef.current.scale,
        rect
      );
      applyZoom({ scale: zoomRef.current.scale, x: clamped.x, y: clamped.y });
    };

    const onMouseUp = () => {
      isMouseDragging = false;
    };

    const onDoubleClick = (e: MouseEvent) => {
      if (!enableWheelZoom || mobileMq.matches) return;
      e.stopPropagation();
      toggleDoubleTapZoom(e.clientX, e.clientY);
    };

    // Only touchmove and wheel call preventDefault(), so only those use passive: false
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchCancel, { passive: true });
    window.addEventListener('scroll', onWindowScroll, { passive: true });

    if (enableWheelZoom) {
      el.addEventListener('wheel', onWheel, { passive: false });
      el.addEventListener('mousedown', onMouseDown);
      el.addEventListener('dblclick', onDoubleClick);
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    }

    return () => {
      if (singleTapTimerRef.current !== null) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchCancel);
      window.removeEventListener('scroll', onWindowScroll);
      if (enableWheelZoom) {
        el.removeEventListener('wheel', onWheel);
        el.removeEventListener('mousedown', onMouseDown);
        el.removeEventListener('dblclick', onDoubleClick);
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
      }
    };
  }, [applyZoom, enableWheelZoom, toggleDoubleTapZoom]);

  const isZoomed = zoom.scale > MIN_SCALE + ZOOM_EPSILON;

  return {
    zoomTargetRef,
    zoom,
    isZoomed,
    resetZoom,
    didGestureRef,
  };
}
