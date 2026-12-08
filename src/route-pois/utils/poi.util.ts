import type { PoiCategory } from '../poi.types';

const EARTH_RADIUS_METERS = 6_371_000;

/** Distância em metros entre dois pontos (fórmula de Haversine). */
export function haversineMeters(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
): number {
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const deltaLat = lat2 - lat1;
  const deltaLon = ((b.lon - a.lon) * Math.PI) / 180;
  const sinLat = Math.sin(deltaLat / 2);
  const sinLon = Math.sin(deltaLon / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;

  return 2 * EARTH_RADIUS_METERS * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/** Consultas Overpass por categoria (OSM). */
export const CATEGORY_OVERPASS_QUERIES: Record<PoiCategory, string[]> = {
  cafe: ['nwr["amenity"="cafe"]', 'nwr["amenity"="ice_cream"]'],
  restaurant: [
    'nwr["amenity"="restaurant"]',
    'nwr["amenity"="fast_food"]',
    'nwr["amenity"="food_court"]',
  ],
  viewpoint: ['nwr["tourism"="viewpoint"]'],
  park: ['nwr["leisure"="park"]', 'nwr["leisure"="garden"]'],
};

export const POI_CATEGORY_LABELS: Record<string, string> = {
  cafe: 'Café',
  restaurant: 'Restaurante',
  viewpoint: 'Mirante',
  park: 'Parque',
  other: 'Ponto de interesse',
};

/** Descobre a categoria normalizada a partir das tags do OSM. */
export function categoryFromTags(
  tags: Record<string, string>,
): PoiCategory | 'other' {
  const amenity = tags.amenity;
  if (amenity === 'cafe' || amenity === 'ice_cream') return 'cafe';
  if (
    amenity === 'restaurant' ||
    amenity === 'fast_food' ||
    amenity === 'food_court'
  ) {
    return 'restaurant';
  }
  if (tags.tourism === 'viewpoint') return 'viewpoint';
  if (tags.leisure === 'park' || tags.leisure === 'garden') return 'park';
  return 'other';
}

/** Nome legível: nome do OSM, marca/operador ou rótulo da categoria. */
export function poiNameFromTags(
  tags: Record<string, string>,
  category: string,
): string {
  const name =
    tags.name ||
    tags['name:pt'] ||
    tags.brand ||
    tags.operator ||
    tags['official_name'];

  if (name) return name;

  return POI_CATEGORY_LABELS[category] ?? POI_CATEGORY_LABELS.other;
}

/** Endereço curto montado a partir das tags do OSM. */
export function addressFromTags(tags: Record<string, string>): string | null {
  const street = tags['addr:street'];
  const number = tags['addr:housenumber'];
  const suburb = tags['addr:suburb'] || tags['addr:city'];

  if (street) {
    return [street, number].filter(Boolean).join(', ');
  }

  return suburb ?? null;
}

/**
 * Foto direta a partir das tags do OSM (sem chamadas externas).
 * Tags `wikipedia`/`wikidata` precisam da API da Wikimedia e são resolvidas
 * em `PoiPhotoService`.
 */
export function pickDirectImageUrl(
  tags: Record<string, string>,
): string | null {
  const direct = tags.image || tags['image:0'];
  if (direct && /^https?:\/\//i.test(direct)) return direct;

  const commons = tags.wikimedia_commons;
  if (commons && /^File:/i.test(commons)) {
    return commonsFilePath(commons.replace(/^File:/i, ''));
  }

  return null;
}

/** URL de um arquivo do Wikimedia Commons. */
export function commonsFilePath(fileName: string, width = 480): string {
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(
    fileName,
  )}?width=${width}`;
}

/**
 * Normaliza URLs de imagem da Wikimedia: usa o host canônico
 * `upload.wikimedia.org` (em vez do host de thumbnail) e remove parâmetros
 * `utm_*` que a API da Wikipédia anexa.
 */
export function normalizePhotoUrl(url: string): string {
  try {
    const parsed = new URL(url);

    if (parsed.hostname === 'thumb.wikimedia.org') {
      parsed.hostname = 'upload.wikimedia.org';
    }

    if (
      parsed.hostname.endsWith('wikimedia.org') ||
      parsed.hostname.endsWith('wikipedia.org')
    ) {
      for (const key of [...parsed.searchParams.keys()]) {
        if (key.startsWith('utm_')) parsed.searchParams.delete(key);
      }
    }

    return parsed.toString();
  } catch {
    return url;
  }
}

/** Remove itens duplicados por id e por nome + proximidade (~11 m). */
export function dedupePois<
  T extends { id: string; name: string; point: { lat: number; lon: number } },
>(pois: T[]): T[] {
  const seenIds = new Set<string>();
  const seenPlaces = new Set<string>();
  const result: T[] = [];

  for (const poi of pois) {
    const placeKey = `${poi.name.toLowerCase()}|${poi.point.lat.toFixed(
      4,
    )}|${poi.point.lon.toFixed(4)}`;

    if (seenIds.has(poi.id) || seenPlaces.has(placeKey)) continue;

    seenIds.add(poi.id);
    seenPlaces.add(placeKey);
    result.push(poi);
  }

  return result;
}
