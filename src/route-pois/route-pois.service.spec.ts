/* eslint-disable @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access */
jest.mock('@nestjs/axios', () => ({ HttpService: class HttpService {} }));
jest.mock('@nestjs/config', () => ({ ConfigService: class ConfigService {} }));
jest.mock('@nestjs/cache-manager', () => ({ CACHE_MANAGER: 'CACHE_MANAGER' }));

import { throwError } from 'rxjs';

import { RoutePoisService } from './route-pois.service';
import type { RoutePoi } from './poi.types';

const POI: RoutePoi = {
  id: 'node/1',
  name: 'Café Central',
  category: 'cafe',
  point: { lat: -23.5505, lon: -46.6333 },
  distanceM: 10,
  address: null,
  imageUrl: null,
  imageSource: null,
  tags: {},
  source: 'overpass',
};

describe('RoutePoisService - cache de POIs', () => {
  const buildService = () => {
    const stored = new Map<string, unknown>();
    const httpService = {
      get: jest.fn(() => throwError(() => new Error('ia offline'))),
      post: jest.fn(() => throwError(() => new Error('ia offline'))),
    } as any;
    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'ROTA_IA_BASE_URL') return 'http://127.0.0.1:9';
        if (key === 'ROTA_IA_TIMEOUT_MS') return '100';
        if (key === 'ROUTE_POI_AI_TIMEOUT_MS') return '100';
        return undefined;
      }),
    } as any;
    const cache = {
      get: jest.fn((key: string) => Promise.resolve(stored.get(key) ?? null)),
      set: jest.fn((key: string, value: unknown) => {
        stored.set(key, value);
        return Promise.resolve();
      }),
    } as any;
    const overpass = {
      search: jest.fn(() => Promise.resolve([POI])),
    } as any;
    const photo = {
      resolve: jest.fn(() => Promise.resolve(null)),
      resolveNearby: jest.fn(() => Promise.resolve(null)),
    } as any;
    const nominatim = {
      search: jest.fn(() =>
        Promise.resolve({
          places: [],
          meta: {
            query: '',
            count: 0,
            source: 'nominatim',
            cached: false,
            elapsedMs: 0,
          },
        }),
      ),
    } as any;

    return {
      service: new RoutePoisService(
        httpService,
        configService,
        cache,
        overpass,
        nominatim,
        photo,
      ),
      overpass,
      cache,
    };
  };

  it('não repete a busca para parâmetros idênticos', async () => {
    const { service, overpass } = buildService();
    const params = { lat: -23.5505, lon: -46.6333, radius_m: 1000, limit: 10 };

    const first = await service.findNearby(params);
    const second = await service.findNearby(params);

    expect(first.meta.cached).toBe(false);
    expect(second.meta.cached).toBe(true);
    expect(second.pois).toEqual(first.pois);
    expect(overpass.search).toHaveBeenCalledTimes(1);
  });

  it('une requisições concorrentes iguais (single-flight)', async () => {
    const { service, overpass } = buildService();
    const params = { lat: -23.5605, lon: -46.6433, radius_m: 1000, limit: 10 };

    await Promise.all([
      service.findNearby(params as any),
      service.findNearby(params as any),
      service.findNearby(params as any),
    ]);

    expect(overpass.search).toHaveBeenCalledTimes(1);
  });

  it('busca de novo quando o raio muda', async () => {
    const { service, overpass } = buildService();

    await service.findNearby({
      lat: -23.55,
      lon: -46.64,
      radius_m: 500,
    });
    await service.findNearby({
      lat: -23.55,
      lon: -46.64,
      radius_m: 1500,
    });

    expect(overpass.search).toHaveBeenCalledTimes(2);
  });
});
