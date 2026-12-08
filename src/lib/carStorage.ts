import type { Vehicle } from '../types/rental';

export const CARS_STORAGE_KEY = 'bnloc_cars_dashboard';
export const CARS_STORAGE_EVENT = 'bnloc_cars_storage_updated';

export interface StorageResult {
  success: boolean;
  isQuotaExceeded?: boolean;
  message?: string;
}

/**
 * Resizes an image file, blob, or URL to a maximum width (default ~800px)
 * and returns it as a base64 data URL.
 */
export async function resizeImageToBase64(
  source: File | Blob | string,
  maxWidth = 800
): Promise<string> {
  if (typeof window === 'undefined') {
    return typeof source === 'string' ? source : '';
  }

  try {
    let imgSourceUrl = '';
    let shouldRevoke = false;

    if (source instanceof Blob) {
      imgSourceUrl = URL.createObjectURL(source);
      shouldRevoke = true;
    } else if (typeof source === 'string') {
      const trimmed = source.trim();
      if (!trimmed) return '';
      // If it's already a small base64 data URL, check if we need to resize
      if (trimmed.startsWith('data:image/')) {
        imgSourceUrl = trimmed;
      } else {
        // Try fetching relative or remote image to get blob
        try {
          const resp = await fetch(trimmed);
          if (resp.ok) {
            const blob = await resp.blob();
            imgSourceUrl = URL.createObjectURL(blob);
            shouldRevoke = true;
          } else {
            imgSourceUrl = trimmed;
          }
        } catch {
          imgSourceUrl = trimmed;
        }
      }
    } else {
      return '';
    }

    return await new Promise<string>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';

      const cleanUp = () => {
        if (shouldRevoke && imgSourceUrl.startsWith('blob:')) {
          try {
            URL.revokeObjectURL(imgSourceUrl);
          } catch {
            // ignore cleanup errors
          }
        }
      };

      img.onload = () => {
        try {
          const naturalWidth = img.naturalWidth || img.width;
          const naturalHeight = img.naturalHeight || img.height;

          if (naturalWidth <= 0 || naturalHeight <= 0) {
            cleanUp();
            resolve(typeof source === 'string' ? source : '');
            return;
          }

          let targetWidth = naturalWidth;
          let targetHeight = naturalHeight;

          if (naturalWidth > maxWidth) {
            targetWidth = maxWidth;
            targetHeight = Math.round((naturalHeight * maxWidth) / naturalWidth);
          }

          const canvas = document.createElement('canvas');
          canvas.width = targetWidth;
          canvas.height = targetHeight;
          const ctx = canvas.getContext('2d');

          if (!ctx) {
            cleanUp();
            resolve(typeof source === 'string' ? source : '');
            return;
          }

          // Use high quality image smoothing
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

          const base64 = canvas.toDataURL('image/jpeg', 0.85);
          cleanUp();
          resolve(base64);
        } catch {
          cleanUp();
          resolve(typeof source === 'string' ? source : '');
        }
      };

      img.onerror = () => {
        cleanUp();
        resolve(typeof source === 'string' ? source : '');
      };

      img.src = imgSourceUrl;
    });
  } catch (err) {
    return typeof source === 'string' ? source : '';
  }
}

/**
 * Normalizes a vehicle object so make/brand, notes/description, and photo/images are synchronized.
 */
export function normalizeVehicleForStorage(v: Vehicle): Vehicle {
  const brand = (v.brand || v.make || '').trim();
  const make = (v.make || v.brand || '').trim();
  const notes = (v.notes || v.description_fr || '').trim();
  const desc = (v.description_fr || v.notes || '').trim();
  const photo = (v.photo || v.images?.[0] || '').trim();

  let images = Array.isArray(v.images) ? [...v.images] : [];
  if (photo && !images.includes(photo)) {
    images = [photo, ...images];
  } else if (!photo && images.length > 0) {
    // keep images
  }

  return {
    ...v,
    brand: brand || 'Marque',
    make: make || brand || 'Marque',
    model: v.model || '',
    name: v.name || `${make} ${v.model}`.trim(),
    year: Number(v.year) || 2026,
    notes,
    description_fr: desc,
    photo: photo || images[0] || '',
    images,
  };
}

/**
 * Reads all saved cars from localStorage.
 */
export function loadCarsFromStorage(): Vehicle[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(CARS_STORAGE_KEY);
    if (!raw) return [];

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed.map((item) => normalizeVehicleForStorage(item as Vehicle));
  } catch (err) {
    console.warn('Erreur de lecture du stockage local des voitures:', err);
    return [];
  }
}

function checkIsQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: number };
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014
  );
}

/**
 * Saves a list of cars to localStorage.
 * Converts/resizes each car's photo to an ~800px wide base64 data URL.
 * Handles storage full errors with a friendly message instead of crashing.
 */
export async function saveCarsToStorage(vehicles: Vehicle[]): Promise<StorageResult> {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { success: false, message: 'Stockage local non disponible.' };
  }

  try {
    // Process photos into base64 resized images
    const preparedCars: Vehicle[] = await Promise.all(
      vehicles.map(async (car) => {
        const norm = normalizeVehicleForStorage(car);
        let photoBase64 = norm.photo || norm.images[0] || '';

        // If photo is not yet a data URL or might need resizing
        if (photoBase64 && (!photoBase64.startsWith('data:image/') || photoBase64.length > 500000)) {
          const resized = await resizeImageToBase64(photoBase64, 800);
          if (resized && resized.startsWith('data:image/')) {
            photoBase64 = resized;
          }
        }

        const images = photoBase64 ? [photoBase64, ...norm.images.filter((img) => img !== photoBase64)] : norm.images;

        return {
          ...norm,
          photo: photoBase64,
          images,
        };
      })
    );

    const json = JSON.stringify(preparedCars);
    window.localStorage.setItem(CARS_STORAGE_KEY, json);

    // Notify any listeners
    window.dispatchEvent(new Event(CARS_STORAGE_EVENT));

    return { success: true };
  } catch (err) {
    if (checkIsQuotaError(err)) {
      // Storage full! Try to preserve cars without large base64 photos so data is not lost
      try {
        const lightweight = vehicles.map((car) => {
          const norm = normalizeVehicleForStorage(car);
          return {
            ...norm,
            photo: '',
            images: [],
          };
        });
        window.localStorage.setItem(CARS_STORAGE_KEY, JSON.stringify(lightweight));
        window.dispatchEvent(new Event(CARS_STORAGE_EVENT));
      } catch {
        // If even text fails, do nothing
      }

      return {
        success: false,
        isQuotaExceeded: true,
        message:
          "L'espace de stockage local de votre navigateur est plein. Vos informations de voitures sont conservées, mais certaines photos n'ont pas pu être stockées localement.",
      };
    }

    return {
      success: false,
      message: err instanceof Error ? err.message : 'Erreur de sauvegarde locale.',
    };
  }
}

/**
 * Adds or updates a single car in localStorage.
 */
export async function saveSingleCarToStorage(
  car: Vehicle,
  newPhotoFile?: File | Blob
): Promise<StorageResult> {
  const currentCars = loadCarsFromStorage();
  let carToSave = { ...car };

  if (newPhotoFile) {
    const base64 = await resizeImageToBase64(newPhotoFile, 800);
    carToSave.photo = base64;
    carToSave.images = [base64, ...(carToSave.images || []).filter((i) => i !== base64)];
  } else if (carToSave.photo || carToSave.images?.[0]) {
    const existing = carToSave.photo || carToSave.images[0];
    const base64 = await resizeImageToBase64(existing, 800);
    carToSave.photo = base64;
    carToSave.images = [base64, ...(carToSave.images || []).filter((i) => i !== base64)];
  }

  const existingIdx = currentCars.findIndex((c) => c.id === car.id || (c.slug && c.slug === car.slug));
  let updatedList: Vehicle[];

  if (existingIdx >= 0) {
    updatedList = [...currentCars];
    updatedList[existingIdx] = normalizeVehicleForStorage({
      ...updatedList[existingIdx],
      ...carToSave,
    });
  } else {
    updatedList = [...currentCars, normalizeVehicleForStorage(carToSave)];
  }

  return saveCarsToStorage(updatedList);
}

/**
 * Removes a car from localStorage.
 */
export function removeCarFromStorage(carId: number): StorageResult {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { success: false, message: 'Stockage local non disponible.' };
  }

  try {
    const currentCars = loadCarsFromStorage();
    const filtered = currentCars.filter((c) => c.id !== carId);
    window.localStorage.setItem(CARS_STORAGE_KEY, JSON.stringify(filtered));
    window.dispatchEvent(new Event(CARS_STORAGE_EVENT));
    return { success: true };
  } catch (err) {
    if (checkIsQuotaError(err)) {
      return {
        success: false,
        isQuotaExceeded: true,
        message: "L'espace de stockage local de votre navigateur est plein.",
      };
    }
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Erreur de suppression locale.',
    };
  }
}
