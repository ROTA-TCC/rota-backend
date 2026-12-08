/** Categorias de pontos de interesse suportadas pelo app e pelo Rotas IA. */
export type PoiCategory = 'cafe' | 'restaurant' | 'viewpoint' | 'park';

export const POI_CATEGORIES: readonly PoiCategory[] = [
  'cafe',
  'restaurant',
  'viewpoint',
  'park',
];

/** Origem da foto exibida no POI. */
export type PoiImageSource =
  | 'osm'
  | 'wikipedia'
  | 'wikidata'
  | 'commons'
  | 'wikipedia_nearby'
  | 'landmark_nearby';

/** Ponto de interesse normalizado, independente da fonte (OSM ou Rotas IA). */
export interface RoutePoi {
  /** Identificador estável no formato `tipo/id` do OSM (ex.: `node/123`). */
  id: string;
  name: string;
  category: string;
  point: { lat: number; lon: number };
  /** Distância em metros até o centro da busca. */
  distanceM: number;
  address: string | null;
  /** Foto real do lugar (OSM/Wikimedia), quando disponível. */
  imageUrl: string | null;
  /** De onde veio a foto (`wikipedia_nearby` = arredores, não o lugar exato). */
  imageSource: PoiImageSource | null;
  tags: Record<string, string>;
  source: 'overpass' | 'rota-ia';
}

export interface PoiSearchMeta {
  center: { lat: number; lon: number };
  radiusM: number;
  categories: string[];
  source: string;
  count: number;
  elapsedMs: number;
  warnings: string[];
  /** `true` quando a resposta veio do cache. */
  cached?: boolean;
}

export interface PoiSearchResult {
  pois: RoutePoi[];
  meta: PoiSearchMeta;
}

/** Local encontrado pela busca por nome (geocodificação do OpenStreetMap). */
export interface PlaceSearchItem {
  /** Identificador estável no formato `tipo/id` do OSM. */
  id: string;
  name: string;
  /** Endereço completo retornado pelo Nominatim. */
  address: string | null;
  point: { lat: number; lon: number };
  /** Tipo do lugar (ex.: `cafe`, `park`, `residential`). */
  category: string | null;
}

export interface PlaceSearchMeta {
  query: string;
  count: number;
  source: 'nominatim';
  /** `true` quando a resposta veio do cache. */
  cached: boolean;
  elapsedMs: number;
}

export interface PlaceSearchResult {
  places: PlaceSearchItem[];
  meta: PlaceSearchMeta;
}
