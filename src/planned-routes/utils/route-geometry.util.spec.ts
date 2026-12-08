import {
  ESTIMATED_PACE_SECONDS_PER_KM,
  decodePolyline,
  dedupeByDistance,
  estimateDurationSeconds,
  haversineMeters,
  normalizePoints,
  parseLineStringGeoJson,
  resamplePoints,
  routeDistanceMeters,
  simplifyPoints,
  smoothPoints,
  toLineStringWkt,
} from './route-geometry.util';

describe('route-geometry.util', () => {
  const start = { latitude: -23.55052, longitude: -46.633308 };
  const end = { latitude: -23.55152, longitude: -46.633308 };

  it('normaliza coordenadas inválidas e duplicadas', () => {
    const normalized = normalizePoints([
      start,
      start,
      { latitude: 200, longitude: 400 },
      end,
    ]);

    expect(normalized).toEqual([start, end]);
  });

  it('calcula distância em metros', () => {
    const distance = haversineMeters(start, end);
    expect(distance).toBeGreaterThan(105);
    expect(distance).toBeLessThan(118);
  });

  it('soma a distância do traçado', () => {
    const points = [
      { latitude: 0, longitude: 0 },
      { latitude: 0, longitude: 0.001 },
      { latitude: 0, longitude: 0.002 },
    ];
    expect(routeDistanceMeters(points)).toBeGreaterThan(200);
    expect(routeDistanceMeters(points)).toBeLessThan(230);
  });

  it('simplifica pontos colineares', () => {
    const points = Array.from({ length: 6 }, (_, index) => ({
      latitude: 0,
      longitude: index * 0.0001,
    }));

    const simplified = simplifyPoints(points, 1);
    expect(simplified).toHaveLength(2);
    expect(simplified[0]).toEqual(points[0]);
    expect(simplified[1]).toEqual(points[points.length - 1]);
  });

  it('suaviza preservando as extremidades', () => {
    const points = [
      { latitude: 0, longitude: 0 },
      { latitude: 0.001, longitude: 0.001 },
      { latitude: 0.002, longitude: 0 },
    ];
    const smoothed = smoothPoints(points, 2);

    expect(smoothed.length).toBeGreaterThan(points.length);
    expect(smoothed[0]).toEqual(points[0]);
    expect(smoothed[smoothed.length - 1]).toEqual(points[points.length - 1]);
  });

  it('reduz e deduplica pontos', () => {
    const points = Array.from({ length: 30 }, (_, index) => ({
      latitude: -23.5 + index * 0.0001,
      longitude: -46.6,
    }));
    expect(resamplePoints(points, 10)).toHaveLength(10);
    expect(dedupeByDistance(points, 15).length).toBeLessThan(points.length);
  });

  it('gera WKT LineString em lng/lat', () => {
    expect(toLineStringWkt([start, end])).toBe(
      `LINESTRING(${start.longitude} ${start.latitude}, ${end.longitude} ${end.latitude})`,
    );
    expect(toLineStringWkt([start])).toBeNull();
  });

  it('lê GeoJSON LineString', () => {
    const geoJson = JSON.stringify({
      type: 'LineString',
      coordinates: [
        [start.longitude, start.latitude],
        [end.longitude, end.latitude],
      ],
    });

    expect(parseLineStringGeoJson(geoJson)).toEqual([start, end]);
    expect(parseLineStringGeoJson('inválido')).toEqual([]);
  });

  it('estima duração conforme o perfil', () => {
    expect(estimateDurationSeconds(1000, 'foot')).toBe(
      ESTIMATED_PACE_SECONDS_PER_KM.foot,
    );
    expect(estimateDurationSeconds(1000, 'bike')).toBe(
      ESTIMATED_PACE_SECONDS_PER_KM.bike,
    );
  });

  it('decodifica polyline do Google', () => {
    const decoded = decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@');

    expect(decoded).toHaveLength(3);
    expect(decoded[0].latitude).toBeCloseTo(38.5, 4);
    expect(decoded[0].longitude).toBeCloseTo(-120.2, 4);
    expect(decoded[2].latitude).toBeCloseTo(43.252, 4);
    expect(decoded[2].longitude).toBeCloseTo(-126.453, 4);
  });
});
