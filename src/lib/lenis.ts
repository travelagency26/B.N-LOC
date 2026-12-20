import Lenis, { type ScrollToOptions } from 'lenis';

const LUXURY_EASING = (t: number): number => Math.min(1, 1.001 - Math.pow(2, -10 * t));

let activeLenis: Lenis | null = null;
let rafId: number | null = null;
let bodyObserver: MutationObserver | null = null;
let cleanupListeners: (() => void) | null = null;
let refCount = 0;

function isReducedMotionPreferred(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Returns true for touch-only mobile/tablet devices (phones, tablets without fine pointer/hover)
 * so they keep 100% native touch scrolling with zero artificial delay.
 */
function isTouchOnlyDevice(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  const hasCoarsePointer = window.matchMedia('(pointer: coarse)').matches;
  const hasFineHoverPointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  return hasCoarsePointer && !hasFineHoverPointer;
}

function shouldPreventNode(node: HTMLElement): boolean {
  // Always let explicit opt-outs, dialogs, dropdown menus, listboxes, and native form controls handle scrolling
  if (
    node.hasAttribute('data-lenis-prevent') ||
    node.hasAttribute('data-lenis-prevent-wheel') ||
    node.hasAttribute('data-lenis-prevent-touch')
  ) {
    return true;
  }

  const tag = node.tagName;
  if (tag === 'SELECT' || tag === 'TEXTAREA') {
    return true;
  }

  const role = node.getAttribute('role');
  if (role === 'dialog' || role === 'listbox' || role === 'menu') {
    return true;
  }

  if (node.classList.contains('bn-time-dropdown-scroll')) {
    return true;
  }

  // Keep nested scrollable containers and full-screen modal overlays native
  if (node !== document.documentElement && node !== document.body) {
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    const isScrollableY =
      (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') &&
      node.scrollHeight > node.clientHeight + 1;
    if (isScrollableY) {
      return true;
    }
    const isFullScreenOverlay =
      style.position === 'fixed' &&
      style.top === '0px' &&
      style.bottom === '0px' &&
      style.left === '0px' &&
      style.right === '0px';
    if (isFullScreenOverlay && node.getAttribute('aria-hidden') !== 'true') {
      return true;
    }
  }

  return false;
}

function isBodyScrollLocked(): boolean {
  if (typeof document === 'undefined') return false;
  const bodyOverflow = document.body.style.overflow;
  const htmlOverflow = document.documentElement.style.overflow;
  return (
    bodyOverflow === 'hidden' ||
    bodyOverflow === 'clip' ||
    htmlOverflow === 'hidden' ||
    htmlOverflow === 'clip'
  );
}

function syncLockState(): void {
  if (!activeLenis) return;
  if (isBodyScrollLocked()) {
    activeLenis.stop();
  } else {
    activeLenis.start();
  }
}

function destroyInstance(): void {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  if (bodyObserver) {
    bodyObserver.disconnect();
    bodyObserver = null;
  }
  if (activeLenis) {
    activeLenis.destroy();
    activeLenis = null;
  }
}

function createInstance(): void {
  if (activeLenis || typeof window === 'undefined') return;
  if (isReducedMotionPreferred() || isTouchOnlyDevice()) return;

  const lenis = new Lenis({
    duration: 1.15,
    easing: LUXURY_EASING,
    orientation: 'vertical',
    gestureOrientation: 'vertical',
    smoothWheel: true,
    syncTouch: false,
    wheelMultiplier: 0.95,
    autoResize: true,
    autoRaf: false,
    allowNestedScroll: true,
    stopInertiaOnNavigate: true,
    respectReducedMotion: true,
    anchors: {
      offset: -88,
    },
    prevent: shouldPreventNode,
  });

  activeLenis = lenis;
  syncLockState();

  // Pause Lenis automatically when modals/lightboxes lock body/html overflow
  if (typeof MutationObserver !== 'undefined') {
    bodyObserver = new MutationObserver(() => {
      syncLockState();
    });
    bodyObserver.observe(document.body, {
      attributes: true,
      attributeFilter: ['style', 'class'],
    });
    bodyObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style'],
    });
  }

  const onRaf = (time: number) => {
    if (!activeLenis) return;
    activeLenis.raf(time);
    rafId = requestAnimationFrame(onRaf);
  };
  rafId = requestAnimationFrame(onRaf);
}

function syncMediaEnvironment(): void {
  if (isReducedMotionPreferred() || isTouchOnlyDevice()) {
    destroyInstance();
  } else if (!activeLenis) {
    createInstance();
  }
}

/**
 * Mounts the single global Lenis instance using reference counting
 * so React StrictMode double-mounts never leak animation loops or listeners.
 */
export function mountGlobalLenis(): () => void {
  if (typeof window === 'undefined') return () => {};

  refCount += 1;

  if (refCount === 1) {
    syncMediaEnvironment();

    const reducedMotionMq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const coarseMq = window.matchMedia?.('(pointer: coarse)');
    const fineHoverMq = window.matchMedia?.('(hover: hover) and (pointer: fine)');

    const onChange = () => syncMediaEnvironment();

    reducedMotionMq?.addEventListener?.('change', onChange);
    coarseMq?.addEventListener?.('change', onChange);
    fineHoverMq?.addEventListener?.('change', onChange);

    cleanupListeners = () => {
      reducedMotionMq?.removeEventListener?.('change', onChange);
      coarseMq?.removeEventListener?.('change', onChange);
      fineHoverMq?.removeEventListener?.('change', onChange);
    };
  }

  let unmounted = false;
  return () => {
    if (unmounted) return;
    unmounted = true;
    refCount = Math.max(0, refCount - 1);
    if (refCount === 0) {
      cleanupListeners?.();
      cleanupListeners = null;
      destroyInstance();
    }
  };
}

export function getLenis(): Lenis | null {
  return activeLenis;
}

export function resizeLenis(): void {
  if (activeLenis) {
    activeLenis.resize();
  }
}

export function scrollToTop(options?: { immediate?: boolean; duration?: number }): void {
  if (typeof window === 'undefined') return;
  const reduced = isReducedMotionPreferred();
  const immediate = options?.immediate ?? reduced;

  if (activeLenis) {
    activeLenis.scrollTo(0, {
      immediate,
      force: true,
      ...(immediate ? {} : { duration: options?.duration ?? 0.9, easing: LUXURY_EASING }),
    });
    return;
  }

  window.scrollTo({
    top: 0,
    behavior: immediate ? 'auto' : 'smooth',
  });
}

export function scrollToTarget(
  target: string | HTMLElement,
  options?: ScrollToOptions
): void {
  if (typeof window === 'undefined') return;
  const reduced = isReducedMotionPreferred();
  const immediate = options?.immediate ?? reduced;

  if (activeLenis) {
    activeLenis.scrollTo(target, {
      ...options,
      offset: options?.offset ?? -88,
      immediate,
      duration: options?.duration ?? 1.0,
      easing: options?.easing ?? LUXURY_EASING,
    });
    return;
  }

  const el =
    typeof target === 'string'
      ? (document.querySelector(target) as HTMLElement | null)
      : target;
  if (!el) return;

  const offset = options?.offset ?? -88;
  const top = Math.max(0, el.getBoundingClientRect().top + window.scrollY + offset);
  window.scrollTo({
    top,
    behavior: immediate ? 'auto' : 'smooth',
  });
}
