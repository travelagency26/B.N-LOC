export type AccommodationCategory = 'Hotels & Resorts' | 'Riads';

export interface HotelRiadEntry {
  id?: number;
  name: string;
  category: AccommodationCategory;
  area: string;
}

const RAW_HOTELS_AND_RESORTS: readonly string[] = [
  '2Ciels Boutique Hôtel',
  'AG Hotel & Spa',
  'Amanjena Marrakech',
  'Appart Hotel Amina Resort',
  'Aqua Mirage Club Marrakech',
  'Barceló Palmeraie Oasis Resort',
  'Be Live Collection Marrakech',
  'Dellarosa Boutique Hotel',
  'Diwane Hotel & Spa Marrakech',
  'Es Saadi Marrakech Resort',
  'Fairmont Royal Palm Marrakech',
  'Four Seasons Resort Marrakech',
  'Grand Plaza Marrakech',
  'Hotel du Golf By Pickalbatros',
  'Hotel du Golf Rotana',
  'Hotel Jadali & Spa',
  'Hotel Racine Marrakech',
  'Iberostar Club Palmeraie Marrakech',
  'Jaal Riad Resort',
  'Kech Boutique Hotel & Spa',
  'Kenzi Club Agdal Medina',
  'Kenzi Menara Palace',
  'Kenzi Rose Garden',
  'La Mamounia',
  'La Maison des Oliviers',
  'Labranda Targa Club Aquapark',
  'Longue Vie Hotels',
  'Mandarin Oriental Marrakech',
  'Marrakech Ryads Parc & Spa',
  'Medina Gardens Marrakech Adults Only',
  'Mövenpick Hotel Mansour Eddahbi Marrakech',
  'Nobu Hotel Marrakech',
  'Palais Namaskar',
  'Park Hyatt Marrakech',
  'Pickalbatros Aqua Fun Club Resort',
  'Pickalbatros Sungo Club',
  'Pickalbatros Hôtel du Golf – Adults Friendly',
  'Rawabi Hotel & Spa Marrakech',
  'RIU Tikida Palmeraie',
  'Savoy Le Grand Hotel Marrakech',
  'Selman Marrakech',
  'Sirayane Boutique Hotel & Spa',
  'Sofitel Marrakech Palais Impérial & Spa',
  'Sol Oasis Marrakech',
  'Taj Atlas Wellness Boutique',
  'The Oberoi Marrakech',
  'Valeria Dar Atlas Resort',
  'Valeria Madina Club Resort',
  'ZALAGH Kasbah Hotel & Spa',
  'Hôtel El Andalous Lounge & Spa',
  'Adam Park Marrakech Hotel & Spa',
  'Grand Mogador Menara & Spa',
  'Grand Mogador Agdal',
  "Le Méridien N'Fis",
  'Atlas Asni',
  'Hotel Oudaya & Spa',
  'Hôtel Almas',
  "Hotel Lawrence d'Arabie",
  'Hotel Farah Marrakech',
  'Imperial Holiday Hôtel & Spa',
  'Hotel Marrakech Le Semiramis',
  'Wazo Hotel',
  'Ibis Marrakech Palmeraie',
  'Kennedy Hospitality Resort',
  'Pestana CR7 Marrakech',
];

const RAW_RIADS: readonly string[] = [
  'Angsana Riads Collection',
  'El Fenn',
  'Maison Daouia',
  'Nelia Marrakech',
  'Riad Adore',
  'Riad Africa',
  'Riad Al Jazira',
  'Riad Al Ksar & Spa',
  'Riad Altair',
  'Riad Anabel',
  'Riad Armelle',
  'Riad BE Marrakech',
  'Riad Catalina',
  'Riad Chayma',
  'Riad Dar Al Assad',
  'Riad Dar Anika',
  'Riad Dar Bounouar',
  'Riad Dar One',
  'Riad Dar Saad',
  'Riad Dar Zaman',
  'Riad El Grably',
  'Riad Explore',
  'Riad Idra',
  'Riad Karmela',
  'Riad Karmela Princesse',
  'Riad Kheirredine',
  'Riad Kniza',
  'Riad Les Bougainvilliers',
  'Riad Les Hibiscus',
  'Riad Les Jardins de la Medina',
  'Riad Le Clos des Arts',
  "Riad L'Orangeraie",
  "Riad Noir d'Ivoire",
  'Riad O',
  'Riad Palais El Miria',
  'Riad Palais Sebban',
  'Riad Shaden',
  'Riad Yasmine',
  'Riad Zayane',
  'Riad Et Spa Misria Les Orangers',
  'Riad Les Yeux Bleus',
  'Riad Dar Kheir',
  'Riad Koutoubia Garden',
];

export function normalizeAccommodationText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’'`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function buildDeduplicatedDatabase(): readonly HotelRiadEntry[] {
  const seen = new Set<string>();
  const entries: HotelRiadEntry[] = [];

  for (const name of RAW_HOTELS_AND_RESORTS) {
    const key = normalizeAccommodationText(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    entries.push({
      name,
      category: 'Hotels & Resorts',
      area: 'Marrakech',
    });
  }

  for (const name of RAW_RIADS) {
    const key = normalizeAccommodationText(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    entries.push({
      name,
      category: 'Riads',
      area: 'Medina, Marrakech',
    });
  }

  return entries;
}

export const HOTELS_AND_RIADS: readonly HotelRiadEntry[] = buildDeduplicatedDatabase();

export function searchHotelsAndRiads(
  query: string,
  maxPerCategory = 6
): { hotels: HotelRiadEntry[]; riads: HotelRiadEntry[] } {
  const norm = normalizeAccommodationText(query);
  if (!norm) {
    return { hotels: [], riads: [] };
  }

  const tokens = norm.split(' ').filter(Boolean);
  const matches = HOTELS_AND_RIADS.filter((entry) => {
    const hay = normalizeAccommodationText(entry.name);
    return tokens.every((tok) => hay.includes(tok));
  });

  const rank = (a: HotelRiadEntry, b: HotelRiadEntry) => {
    const aNorm = normalizeAccommodationText(a.name);
    const bNorm = normalizeAccommodationText(b.name);
    const aStarts = aNorm.startsWith(norm) ? 0 : 1;
    const bStarts = bNorm.startsWith(norm) ? 0 : 1;
    if (aStarts !== bStarts) return aStarts - bStarts;
    return a.name.localeCompare(b.name);
  };

  const hotels = matches
    .filter((m) => m.category === 'Hotels & Resorts')
    .sort(rank)
    .slice(0, maxPerCategory);
  const riads = matches
    .filter((m) => m.category === 'Riads')
    .sort(rank)
    .slice(0, maxPerCategory);

  return { hotels, riads };
}
