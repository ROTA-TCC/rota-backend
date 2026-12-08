export type RouteProfile = 'foot' | 'bike';

export interface LatLng {
  latitude: number;
  longitude: number;
}

const EARTH_RADIUS_METERS = 6_371_000;

/** Segundos por km usados para estimar a duração planejada. */
export const ESTIMATED_PACE_SECONDS_PER_KM: Record<RouteProfile, number> = {
  foot: 360, // 6'00"/km
  bike: 240, // 15 km/h
};

export const isValidCoordinate = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

export const isValidLatLng = (
  point: Partial<LatLng> | null | undefined,
): boolean =>
  !!point &&
  isValidCoordinate(point.latitude) &&
  isValidCoordinate(point.longitude) &&
  point.latitude >= -90 &&
  point.latitude <= 90 &&
  point.longitude >= -180 &&
  point.longitude <= 180;

/** Remove coordenadas inválidas e pontos repetidos em sequência. */
export function normalizePoints(
  points: ReadonlyArray<Partial<LatLng>>,
): LatLng[] {
  const normalized: LatLng[] = [];

  for (const point of points) {
    if (!isValidLatLng(point)) continue;
    const current = {
      latitude: point.latitude as number,
      longitude: point.longitude as number,
    };
    const previous = normalized[normalized.length - 1];
    if (
      previous &&
      previous.latitude === current.latitude &&
      previous.longitude === current.longitude
    ) {
      continue;
    }
    normalized.push(current);
  }

  return normalized;
}

export function haversineMeters(a: LatLng, b: LatLng): number {
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const deltaLat = lat2 - lat1;
  const deltaLng = ((b.longitude - a.longitude) * Math.PI) / 180;

  const sinLat = Math.sin(deltaLat / 2);
  const sinLng = Math.sin(deltaLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;

  return 2 * EARTH_RADIUS_METERS * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function routeDistanceMeters(points: ReadonlyArray<LatLng>): number {
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    total += haversineMeters(points[index - 1], points[index]);
  }
  return total;
}

/**
 * Projeta lat/lng para metros em um plano local. É preciso o suficiente para
 * simplificação de traçados de poucos quilômetros.
 */
function toLocalMeters(points: ReadonlyArray<LatLng>) {
  const origin = points[0] ?? { latitude: 0, longitude: 0 };
  const latScale = 111_320;
  const lngScale = 111_320 * Math.cos((origin.latitude * Math.PI) / 180);

  return points.map((point) => ({
    x: (point.longitude - origin.longitude) * lngScale,
    y: (point.latitude - origin.latitude) * latScale,
  }));
}

function pointToSegmentDistanceMeters(
  point: { x: number; y: number },
  start: { x: number; y: number },
  end: { x: number; y: number },
): number {
  const deltaX = end.x - start.x;
  const deltaY = end.y - start.y;
  const lengthSquared = deltaX * deltaX + deltaY * deltaY;

  if (lengthSquared === 0) {
    return Math.hypot(point.x - start.x, point.y - start.y);
  }

  const t = Math.max(
    0,
    Math.min(
      1,
      ((point.x - start.x) * deltaX + (point.y - start.y) * deltaY) /
        lengthSquared,
    ),
  );

  return Math.hypot(
    point.x - (start.x + t * deltaX),
    point.y - (start.y + t * deltaY),
  );
}

/** Ramer–Douglas–Peucker iterativo sobre pontos geográficos. */
export function simplifyPoints(
  points: ReadonlyArray<LatLng>,
  toleranceMeters = 8,
): LatLng[] {
  if (points.length <= 2) return [...points];

  const projected = toLocalMeters(points);
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;

  const stack: Array<[number, number]> = [[0, points.length - 1]];

  while (stack.length > 0) {
    const [startIndex, endIndex] = stack.pop() as [number, number];
    let farthestIndex = -1;
    let farthestDistance = 0;

    for (let index = startIndex + 1; index < endIndex; index += 1) {
      const distance = pointToSegmentDistanceMeters(
        projected[index],
        projected[startIndex],
        projected[endIndex],
      );
      if (distance > farthestDistance) {
        farthestDistance = distance;
        farthestIndex = index;
      }
    }

    if (farthestIndex !== -1 && farthestDistance > toleranceMeters) {
      keep[farthestIndex] = 1;
      stack.push([startIndex, farthestIndex]);
      stack.push([farthestIndex, endIndex]);
    }
  }

  return points.filter((_, index) => keep[index] === 1);
}

/** Suavização de Chaikin, mantendo os extremos intactos. */
export function smoothPoints(
  points: ReadonlyArray<LatLng>,
  iterations = 2,
): LatLng[] {
  if (points.length <= 2 || iterations <= 0) return [...points];

  let current = [...points];

  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const next: LatLng[] = [current[0]];

    for (let index = 0; index < current.length - 1; index += 1) {
      const a = current[index];
      const b = current[index + 1];
      next.push(
        {
          latitude: a.latitude * 0.75 + b.latitude * 0.25,
          longitude: a.longitude * 0.75 + b.longitude * 0.25,
        },
        {
          latitude: a.latitude * 0.25 + b.latitude * 0.75,
          longitude: a.longitude * 0.25 + b.longitude * 0.75,
        },
      );
    }

    next.push(current[current.length - 1]);
    current = next;
  }

  return current;
}

/** Reduz o número de pontos preservando o formato geral do traçado. */
export function resamplePoints(
  points: ReadonlyArray<LatLng>,
  maxPoints: number,
): LatLng[] {
  if (maxPoints <= 1) return points.length > 0 ? [points[0]] : [];
  if (points.length <= maxPoints) return [...points];

  const result: LatLng[] = [];
  const step = (points.length - 1) / (maxPoints - 1);

  for (let index = 0; index < maxPoints; index += 1) {
    result.push(points[Math.round(index * step)]);
  }

  return result;
}

/** WKT LineString no SRID 4326 (longitude latitude). */
export function toLineStringWkt(points: ReadonlyArray<LatLng>): string | null {
  if (points.length < 2) return null;
  const coordinates = points
    .map((point) => `${point.longitude} ${point.latitude}`)
    .join(', ');
  return `LINESTRING(${coordinates})`;
}

/** Converte o GeoJSON devolvido por ST_AsGeoJSON em pontos lat/lng. */
export function parseLineStringGeoJson(
  geoJson: string | null | undefined,
): LatLng[] {
  if (!geoJson) return [];

  try {
    const parsed = JSON.parse(geoJson) as {
      type?: string;
      coordinates?: unknown;
    };
    if (parsed?.type !== 'LineString' || !Array.isArray(parsed.coordinates)) {
      return [];
    }

    return normalizePoints(
      (parsed.coordinates as unknown[])
        .filter(
          (coordinate): coordinate is [number, number] =>
            Array.isArray(coordinate) &&
            isValidCoordinate(coordinate[0]) &&
            isValidCoordinate(coordinate[1]),
        )
        .map(([longitude, latitude]) => ({ latitude, longitude })),
    );
  } catch {
    return [];
  }
}

export function estimateDurationSeconds(
  distanceMeters: number,
  profile: RouteProfile,
): number {
  const pace = ESTIMATED_PACE_SECONDS_PER_KM[profile];
  return Math.max(1, Math.round((distanceMeters / 1000) * pace));
}

/**
 * Decodifica o polyline compacto do Google Directions (precisão 5).
 */
export function decodePolyline(encoded: string): LatLng[] {
  const points: LatLng[] = [];
  let index = 0;
  let latitude = 0;
  let longitude = 0;

  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let byte = 0;

    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);

    latitude += result & 1 ? ~(result >> 1) : result >> 1;

    result = 0;
    shift = 0;

    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);

    longitude += result & 1 ? ~(result >> 1) : result >> 1;

    points.push({ latitude: latitude / 1e5, longitude: longitude / 1e5 });
  }

  return points;
}

/** Remove pontos muito próximos entre si (mínimo em metros). */
export function dedupeByDistance(
  points: ReadonlyArray<LatLng>,
  minDistanceMeters = 0.5,
): LatLng[] {
  const result: LatLng[] = [];

  for (const point of points) {
    const previous = result[result.length - 1];
    if (!previous || haversineMeters(previous, point) >= minDistanceMeters) {
      result.push(point);
    }
  }

  return result;
}
