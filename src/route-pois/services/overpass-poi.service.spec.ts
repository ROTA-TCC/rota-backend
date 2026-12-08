/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call */
jest.mock('@nestjs/axios', () => ({ HttpService: class HttpService {} }));
jest.mock('@nestjs/config', () => ({ ConfigService: class ConfigService {} }));
jest.mock('@nestjs/cache-manager', () => ({ CACHE_MANAGER: 'CACHE_MANAGER' }));

import { of, throwError } from 'rxjs';

import { OverpassPoiService } from './overpass-poi.service';

const KUMI = 'https://overpass.kumi.systems/api/interpreter';
const MAIN = 'https://overpass-api.de/api/interpreter';

const ELEMENTS = [
  {
    type: 'node',
    id: 1,
    lat: -23.5618,
    lon: -46.6558,
    tags: { amenity: 'cafe', name: 'MASP Suplicy' },
  },
  {
    type: 'way',
    id: 2,
    center: { lat: -23.56085, lon: -46.65589 },
    tags: { leisure: 'park', name: 'Praça Rodrigo Lefevre' },
  },
  {
    type: 'node',
    id: 99,
    lat: -23.5618,
    lon: -46.6558,
    tags: { amenity: 'cafe', name: 'MASP Suplicy' },
  },
  {
    type: 'node',
    id: 3,
    lat: -23.59,
    lon: -46.68,
    tags: { tourism: 'viewpoint', name: 'Mirante' },
  },
];

describe('OverpassPoiService', () => {
  const buildService = () => {
    const httpService = {
      post: jest.fn(() => of({ data: { elements: ELEMENTS } })),
    } as any;
    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'ROUTE_POI_OVERPASS_URLS') return `${KUMI},${MAIN}`;
        if (key === 'ROUTE_POI_TIMEOUT_MS') return '2000';
        return undefined;
      }),
    } as any;
    const cache = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined),
    } as any;

    return {
      service: new OverpassPoiService(httpService, configService, cache),
      httpService,
      cache,
    };
  };

  it('normaliza, deduplica e ordena POIs por distância', async () => {
    const { service } = buildService();

    const pois = await service.search({
      lat: -23.5614,
      lon: -46.6559,
      radiusM: 1000,
      categories: [],
      limit: 10,
    });

    expect(pois).toHaveLength(3);
    expect(pois.map((poi) => poi.name)).toEqual([
      'MASP Suplicy',
      'Praça Rodrigo Lefevre',
      'Mirante',
    ]);
    expect(pois[0].category).toBe('cafe');
    expect(pois[0].distanceM).toBeGreaterThan(0);
    expect(pois[0].id).toBe('node/1');
    expect(pois.every((poi) => poi.source === 'overpass')).toBe(true);
  });

  it('filtra pelas categorias pedidas', async () => {
    const { service } = buildService();

    const pois = await service.search({
      lat: -23.5614,
      lon: -46.6559,
      radiusM: 1000,
      categories: ['park'],
      limit: 10,
    });

    expect(pois).toHaveLength(1);
    expect(pois[0].category).toBe('park');
  });

  it('tenta o próximo espelho quando o primeiro falha', async () => {
    const { service, httpService } = buildService();
    httpService.post.mockImplementation((url: string) =>
      url === KUMI
        ? throwError(() => new Error('502 capacity'))
        : of({ data: { elements: ELEMENTS } }),
    );

    const pois = await service.search({
      lat: -23.5614,
      lon: -46.6559,
      radiusM: 1000,
      categories: [],
      limit: 5,
    });

    expect(pois).toHaveLength(3);
    expect(httpService.post).toHaveBeenNthCalledWith(
      1,
      KUMI,
      expect.any(String),
      expect.anything(),
    );
    expect(httpService.post).toHaveBeenNthCalledWith(
      2,
      MAIN,
      expect.any(String),
      expect.anything(),
    );
  });

  it('lança erro quando todos os espelhos falham', async () => {
    const { service, httpService } = buildService();
    httpService.post.mockImplementation(() =>
      throwError(() => new Error('offline')),
    );

    await expect(
      service.search({
        lat: -23.5614,
        lon: -46.6559,
        radiusM: 1000,
        categories: [],
        limit: 5,
      }),
    ).rejects.toThrow('OpenStreetMap');
  });

  it('devolve lista vazia quando a região não tem POIs', async () => {
    const { service, httpService } = buildService();
    httpService.post.mockImplementation(() => of({ data: { elements: [] } }));

    const pois = await service.search({
      lat: -23.5614,
      lon: -46.6559,
      radiusM: 1000,
      categories: [],
      limit: 5,
    });

    expect(pois).toEqual([]);
  });
});
