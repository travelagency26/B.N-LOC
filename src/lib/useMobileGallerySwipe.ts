import { useEffect, useRef } from 'react';

export type GallerySwipeDirection = 'left' | 'right' | 'up' | 'down';

interface UseMobileGallerySwipeOptions {
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
  onSwipeUp?: () => void;
  onSwipeDown?: () => void;
  active?: boolean;
}

const HORIZONTAL_THRESHOLD_PX = 50;
const SWIPE_UP_THRESHOLD_PX = 60;
const SWIPE_DOWN_THRESHOLD_PX = 80;
const SWIPE_UP_PREVENT_DEFAULT_PX = 12;
const MOBILE_MEDIA_QUERY = '(max-width: 768px)';

export function useMobileGallerySwipe<T extends HTMLElement = HTMLDivElement>({
  onSwipeLeft,
  onSwipeRight,
  onSwipeUp,
  onSwipeDown,
  active = true,
}: UseMobileGallerySwipeOptions) {
  const containerRef = useRef<T | null>(null);
  const didSwipeRef = useRef(false);

  const handlersRef = useRef({
    onSwipeLeft,
    onSwipeRight,
    onSwipeUp,
    onSwipeDown,
  });
  handlersRef.current = {
    onSwipeLeft,
    onSwipeRight,
    onSwipeUp,
    onSwipeDown,
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !active) return;

    const mobileMq = window.matchMedia(MOBILE_MEDIA_QUERY);
    let startX = 0;
    let startY = 0;
    let activeTouchId: number | null = null;

    const dispatchDirection = (direction: GallerySwipeDirection) => {
      const h = handlersRef.current;
      if (direction === 'left') h.onSwipeLeft?.();
      else if (direction === 'right') h.onSwipeRight?.();
      else if (direction === 'up') h.onSwipeUp?.();
      else if (direction === 'down') h.onSwipeDown?.();
    };

    const onTouchStart = (e: TouchEvent) => {
      if (!mobileMq.matches || e.touches.length !== 1) {
        activeTouchId = null;
        return;
      }
      const touch = e.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      activeTouchId = touch.identifier;
      didSwipeRef.current = false;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (activeTouchId === null || !mobileMq.matches) return;
      if (e.touches.length !== 1) {
        activeTouchId = null;
        return;
      }
      const touch = Array.from(e.touches).find(
        (t) => t.identifier === activeTouchId
      );
      if (!touch) return;

      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;

      // Only call preventDefault() when a swipe-up gesture is detected
      if (
        handlersRef.current.onSwipeUp &&
        dy <= -SWIPE_UP_PREVENT_DEFAULT_PX &&
        Math.abs(dy) > Math.abs(dx) &&
        e.cancelable
      ) {
        e.preventDefault();
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (activeTouchId === null || !mobileMq.matches) return;
      const touch = Array.from(e.changedTouches).find(
        (t) => t.identifier === activeTouchId
      );
      activeTouchId = null;
      if (!touch) return;

      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);

      let detected: GallerySwipeDirection | null = null;

      if (absX >= HORIZONTAL_THRESHOLD_PX && absX > absY) {
        detected = dx < 0 ? 'left' : 'right';
      } else if (
        handlersRef.current.onSwipeUp &&
        dy <= -SWIPE_UP_THRESHOLD_PX &&
        absY > absX
      ) {
        if (e.cancelable) e.preventDefault();
        detected = 'up';
      } else if (
        handlersRef.current.onSwipeDown &&
        dy >= SWIPE_DOWN_THRESHOLD_PX &&
        absY > absX
      ) {
        detected = 'down';
      }

      if (detected) {
        didSwipeRef.current = true;
        dispatchDirection(detected);
      }
    };

    const onTouchCancel = () => {
      activeTouchId = null;
    };

    const needsNonPassiveSwipeUp = Boolean(handlersRef.current.onSwipeUp);

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, {
      passive: !needsNonPassiveSwipeUp,
    });
    el.addEventListener('touchend', onTouchEnd, {
      passive: !needsNonPassiveSwipeUp,
    });
    el.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [active]);

  return { containerRef, didSwipeRef };
}
