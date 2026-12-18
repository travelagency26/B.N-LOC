import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { Language } from '../../types/rental';
import { SafeImage } from './SafeImage';
import { useMobileGallerySwipe } from '../../lib/useMobileGallerySwipe';
import { useGalleryZoom } from '../../lib/useGalleryZoom';

interface ImageLightboxProps {
  images: string[];
  initialIndex?: number;
  title: string;
  subtitle?: string;
  priceLabel?: string;
  lang: Language;
  onIndexChange?: (index: number) => void;
  onClose: () => void;
}

export function ImageLightbox({
  images,
  initialIndex = 0,
  title,
  subtitle,
  priceLabel,
  lang,
  onIndexChange,
  onClose,
}: ImageLightboxProps) {
  const safeImages = images.length > 0 ? images : [''];
  const clampedInitial = Math.max(0, Math.min(initialIndex, safeImages.length - 1));
  const [index, setIndex] = useState(clampedInitial);

  const hasMultiple = safeImages.length > 1;
  const activeSrc = safeImages[index] || '';

  const closeLabel =
    lang === 'en' ? 'Close full screen' : lang === 'ar' ? 'إغلاق ملء الشاشة' : 'Fermer le plein écran';
  const prevLabel =
    lang === 'en' ? 'Previous photo' : lang === 'ar' ? 'الصورة السابقة' : 'Photo précédente';
  const nextLabel =
    lang === 'en' ? 'Next photo' : lang === 'ar' ? 'الصورة التالية' : 'Photo suivante';

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (hasMultiple && e.key === 'ArrowLeft') {
        e.preventDefault();
        setIndex((i) => (i - 1 + safeImages.length) % safeImages.length);
      } else if (hasMultiple && e.key === 'ArrowRight') {
        e.preventDefault();
        setIndex((i) => (i + 1) % safeImages.length);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [hasMultiple, onClose, safeImages.length]);

  const {
    zoomTargetRef,
    isZoomed,
    resetZoom,
    didGestureRef,
  } = useGalleryZoom({
    enableWheelZoom: true,
  });

  useEffect(() => {
    onIndexChange?.(index);
    resetZoom();
  }, [index, onIndexChange, resetZoom]);

  const goPrev = () => setIndex((i) => (i - 1 + safeImages.length) % safeImages.length);
  const goNext = () => setIndex((i) => (i + 1) % safeImages.length);

  const { containerRef: stageRef, didSwipeRef } = useMobileGallerySwipe({
    active: !isZoomed,
    onSwipeLeft: hasMultiple ? goNext : undefined,
    onSwipeRight: hasMultiple ? goPrev : undefined,
    onSwipeDown: onClose,
  });

  const content = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid="image-lightbox"
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      onClick={() => {
        if (didSwipeRef.current || didGestureRef.current) {
          didSwipeRef.current = false;
          didGestureRef.current = false;
          return;
        }
        onClose();
      }}
      className="fixed inset-0 z-[100] bg-black/90 backdrop-blur-[12px] flex flex-col justify-between select-none"
    >
      {/* Top Floating Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative z-20 flex items-center justify-between gap-4 px-4 sm:px-6 py-3.5 bg-gradient-to-b from-black/80 via-black/40 to-transparent"
      >
        <div className="min-w-0">
          <h2 className="text-white font-bold text-sm sm:text-base leading-tight truncate">
            {title}
          </h2>
          {(subtitle || priceLabel) && (
            <div className="flex items-center gap-2 text-xs text-white/75 mt-0.5 truncate">
              {subtitle && <span className="truncate">{subtitle}</span>}
              {subtitle && priceLabel && <span aria-hidden="true">·</span>}
              {priceLabel && (
                <span className="font-bold text-[#D9B44A] tabular-nums shrink-0">
                  {priceLabel}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {hasMultiple && (
            <span
              dir="ltr"
              className="px-2.5 py-1 rounded-full bg-white/10 backdrop-blur-[12px] border border-white/15 text-white/90 text-xs font-semibold tabular-nums"
            >
              {index + 1} / {safeImages.length}
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-[12px] border border-white/15 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Full-Screen Image Stage */}
      <div
        ref={stageRef}
        className={`bn-gallery-lightbox-stage relative z-10 overflow-hidden flex-1 min-h-0 w-full flex items-center justify-center px-2 sm:px-6 py-2 ${
          isZoomed ? 'bn-gallery-zoom--active' : ''
        }`}
      >
        <div
          ref={zoomTargetRef}
          onClick={(e) => {
            didSwipeRef.current = false;
            didGestureRef.current = false;
            e.stopPropagation();
          }}
          className={`bn-gallery-zoom-target relative w-full h-full flex items-center justify-center ${
            isZoomed ? 'bn-gallery-zoom--active cursor-grab active:cursor-grabbing' : ''
          }`}
        >
          <SafeImage
            key={activeSrc}
            src={activeSrc}
            alt={title}
            className="bn-gallery-zoom-img w-full h-full max-w-[96vw] max-h-[84vh] object-contain rounded-lg select-none"
          />
        </div>

        {hasMultiple && (
          <>
            <button
              type="button"
              aria-label={prevLabel}
              onClick={(e) => {
                e.stopPropagation();
                goPrev();
              }}
              className="bn-gallery-arrow absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/60 hover:bg-black/80 backdrop-blur-[12px] border border-white/15 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
            <button
              type="button"
              aria-label={nextLabel}
              onClick={(e) => {
                e.stopPropagation();
                goNext();
              }}
              className="bn-gallery-arrow absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/60 hover:bg-black/80 backdrop-blur-[12px] border border-white/15 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          </>
        )}
      </div>

      {/* Bottom Thumbnail Strip (when multiple photos exist) */}
      {hasMultiple ? (
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative z-20 px-4 py-3 bg-gradient-to-t from-black/80 via-black/40 to-transparent flex justify-center"
        >
          <div className="flex items-center gap-2 overflow-x-auto max-w-full pb-0.5">
            {safeImages.map((src, idx) => (
              <button
                key={`${src}-${idx}`}
                type="button"
                aria-label={`${title} ${idx + 1}`}
                onClick={() => setIndex(idx)}
                className={`w-16 h-11 rounded-lg overflow-hidden border-2 shrink-0 transition-all cursor-pointer ${
                  idx === index
                    ? 'border-[#D9B44A] opacity-100 scale-105'
                    : 'border-white/20 opacity-60 hover:opacity-100'
                }`}
              >
                <SafeImage
                  key={`thumb-${src}-${idx}`}
                  src={src}
                  alt={`${title} ${idx + 1}`}
                  className="w-full h-full object-cover"
                />
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="h-4" aria-hidden="true" />
      )}
    </div>
  );

  if (typeof document === 'undefined') {
    return content;
  }

  return createPortal(content, document.body);
}
