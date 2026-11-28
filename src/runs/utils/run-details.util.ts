export interface RunTrackpointLike {
  latitude: number;
  longitude: number;
  altitude?: number | null;
  speedMps?: number | null;
  recordedAt: Date;
}

export interface PaceInterval {
  fromMeters: number;
  toMeters: number;
  paceSecondsPerKm: number | null;
  paceFormatted: string | null;
  isFastest: boolean;
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remaining = total % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(remaining).padStart(2, '0')}`;
  }

  return `${minutes}:${String(remaining).padStart(2, '0')}`;
}

export function formatPaceSeconds(secondsPerKm: number): string {
  const minutes = Math.floor(secondsPerKm / 60);
  const seconds = Math.round(secondsPerKm % 60);
  return `${minutes}'${String(seconds).padStart(2, '0')}"/km`;
}

export function formatPace(minutesPerKm: number): string {
  return formatPaceSeconds(Math.round(minutesPerKm * 60));
}

/** WKT LineString (SRID 4326) montado a partir dos trackpoints, na ordem em que foram gravados. */
export function toLineStringWkt(
  points: ReadonlyArray<Pick<RunTrackpointLike, 'latitude' | 'longitude'>>,
): string | null {
  if (points.length < 2) return null;

  const coordinates = points
    .map((point) => `${point.longitude} ${point.latitude}`)
    .join(', ');

  return `LINESTRING(${coordinates})`;
}

function distanceBetween(
  a: Pick<RunTrackpointLike, 'latitude' | 'longitude'>,
  b: Pick<RunTrackpointLike, 'latitude' | 'longitude'>,
): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const earthRadiusMeters = 6_371_000;

  const latitudeDelta = toRadians(b.latitude - a.latitude);
  const longitudeDelta = toRadians(b.longitude - a.longitude);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(toRadians(a.latitude)) *
      Math.cos(toRadians(b.latitude)) *
      Math.sin(longitudeDelta / 2) ** 2;

  return 2 * earthRadiusMeters * Math.asin(Math.sqrt(haversine));
}

/** Divide a corrida em intervalos fixos (100 m por padrão) com o pace médio de cada um. */
export function buildPaceIntervals(
  points: ReadonlyArray<RunTrackpointLike>,
  intervalMeters = 100,
): PaceInterval[] {
  if (points.length < 2) return [];

  const pacesByBucket = new Map<number, number[]>();
  let cumulativeMeters = 0;

  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const current = points[index];
    const segmentMeters = distanceBetween(previous, current);
    const segmentSeconds =
      (current.recordedAt.getTime() - previous.recordedAt.getTime()) / 1000;

    const speedMps =
      current.speedMps ??
      previous.speedMps ??
      (segmentSeconds > 0 ? segmentMeters / segmentSeconds : null);

    if (speedMps !== null && speedMps > 0 && segmentMeters > 0) {
      const bucket = Math.floor(cumulativeMeters / intervalMeters);
      const paces = pacesByBucket.get(bucket) ?? [];
      paces.push(Math.round(1000 / speedMps));
      pacesByBucket.set(bucket, paces);
    }

    cumulativeMeters += segmentMeters;
  }

  const buckets = [...pacesByBucket.entries()].sort(([a], [b]) => a - b);
  const averages = buckets.map(([, paces]) =>
    Math.round(paces.reduce((sum, pace) => sum + pace, 0) / paces.length),
  );
  const fastest = averages.length > 0 ? Math.min(...averages) : null;

  return buckets.map(([bucket], index) => {
    const paceSecondsPerKm = averages[index];
    return {
      fromMeters: bucket * intervalMeters,
      toMeters: (bucket + 1) * intervalMeters,
      paceSecondsPerKm,
      paceFormatted: formatPaceSeconds(paceSecondsPerKm),
      isFastest: fastest !== null && paceSecondsPerKm === fastest,
    };
  });
}

/** Ganhos de elevação positivos entre trackpoints consecutivos, quando disponíveis. */
export function elevationGainFromTrackpoints(
  points: ReadonlyArray<RunTrackpointLike>,
): number | null {
  let gain = 0;
  let hasAltitude = false;

  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1].altitude;
    const current = points[index].altitude;
    if (previous == null || current == null) continue;

    hasAltitude = true;
    if (current > previous) gain += current - previous;
  }

  return hasAltitude ? Math.round(gain) : null;
}
