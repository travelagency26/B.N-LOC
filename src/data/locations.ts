import {
  Building2,
  Hotel,
  Plane,
  PlaneLanding,
  TrainFront,
  type LucideIcon,
} from 'lucide-react';

export type LocationId = 'agency' | 'train' | 'hotel' | 'rak' | 'aga' | 'cmn';
export type LocationType = 'agency' | 'station' | 'hotel' | 'airport';

export interface LocationOption {
  id: LocationId;
  name: string;
  type: LocationType;
  icon: LucideIcon;
  price: number;
  isFree: boolean;
}

export const LOCATIONS: readonly LocationOption[] = [
  {
    id: 'agency',
    name: 'BN.LOC Agency',
    type: 'agency',
    icon: Building2,
    price: 0,
    isFree: true,
  },
  {
    id: 'train',
    name: 'Gare de Marrakech',
    type: 'station',
    icon: TrainFront,
    price: 0,
    isFree: true,
  },
  {
    id: 'hotel',
    name: 'Hotel / Riad (Marrakech)',
    type: 'hotel',
    icon: Hotel,
    price: 0,
    isFree: true,
  },
  {
    id: 'rak',
    name: 'Marrakech Menara Airport (RAK)',
    type: 'airport',
    icon: Plane,
    price: 0,
    isFree: true,
  },
  {
    id: 'aga',
    name: 'Agadir Al Massira Airport (AGA)',
    type: 'airport',
    icon: PlaneLanding,
    price: 600,
    isFree: false,
  },
  {
    id: 'cmn',
    name: 'Mohammed V Airport (CMN)',
    type: 'airport',
    icon: Plane,
    price: 700,
    isFree: false,
  },
] as const;

export const LOCATION_ICONS: Record<LocationId, LucideIcon> = {
  agency: Building2,
  train: TrainFront,
  hotel: Hotel,
  rak: Plane,
  aga: PlaneLanding,
  cmn: Plane,
};

function normalizeLocationText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function matchLocationIdOrEmpty(raw: string): LocationId | '' {
  const norm = normalizeLocationText(raw || '');
  if (!norm) return '';
  const exact = LOCATIONS.find(
    (loc) => loc.id === norm || normalizeLocationText(loc.name) === norm
  );
  if (exact) return exact.id;
  if (/hotel|riad/.test(norm)) return 'hotel';
  if (/casablanca|mohammed\s*v|\bcmn\b/.test(norm)) return 'cmn';
  if (/agadir|massira|\baga\b/.test(norm)) return 'aga';
  if (/menara|\brak\b|marrakech.*(?:aeroport|airport)|(?:aeroport|airport).*marrakech/.test(norm)) {
    return 'rak';
  }
  if (/gare|train/.test(norm)) return 'train';
  return 'agency';
}

export function matchLocationId(raw: string): LocationId {
  return matchLocationIdOrEmpty(raw) || 'agency';
}
