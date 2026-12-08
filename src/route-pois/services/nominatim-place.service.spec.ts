/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument */
jest.mock('@nestjs/axios', () => ({ HttpService: class HttpService {} }));
jest.mock('@nestjs/config', () => ({ ConfigService: class ConfigService {} }));
jest.mock('@nestjs/cache-manager', () => ({ CACHE_MANAGER: 'CACHE_MANAGER' }));

import { ServiceUnavailableException } from '@nestjs/common';
import { of, throwError } from 'rxjs';

import { NominatimPlaceService } from './nominatim-place.service';

const PLACES = [
  {
    place_id: 10,
    osm_type: 'node',
    osm_id: 1,
    lat: '-23.5618',
    lon: '-46.6558',
    display_name: 'Parque Ibirapuera, São Paulo, Brasil',
    name: 'Parque Ibirapuera',
    type: 'park',
  },
  {
    // Mesmo id OSM do primeiro: deve ser descartado.
    place_id: 11,
    osm_type: 'node',
    osm_id: 1,
    lat: '-23.5618',
    lon: '-46.6558',
    display_name: 'Duplicado',
  },
  {
    // Coordenada inválida: deve ser descartado.
    place_id: 12,
    osm_type: 'way',
    osm_id: 2,
    lat: 'abc',
    lon: '-46.6',
    display_name: 'Inválido',
  },
  {
    place_id: 13,
    osm_type: 'way',
    osm_id: 3,
    lat: '-23.57',
    lon: '-46.66',
    display_name: 'Museu de Arte, São Paulo',
    type: 'museum',
  },
];

describe('NominatimPlaceService', () => {
  const buildService = (
    get = jest.fn(() => of({ data: PLACES })),
    stored = new Map<string, unknown>(),
  ) => {
    const httpService = { get } as any;
    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'ROUTE_POI_NOMINATIM_URL') return 'https://nominatim.test';
        if (key === 'ROUTE_POI_TIMEOUT_MS') return '2000';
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

    return {
      service: new NominatimPlaceService(httpService, configService, cache),
      httpService,
    };
  };

  it('normaliza, deduplica e monta a consulta com viés de proximidade', async () => {
    const { service, httpService } = buildService();

    const result = await service.search({
      query: 'ibirapuera',
      lat: -23.5,
      lon: -46.6,
      limit: 5,
    });

    expect(result.places).toEqual([
      {
        id: 'node/1',
        name: 'Parque Ibirapuera',
        address: 'Parque Ibirapuera, São Paulo, Brasil',
        point: { lat: -23.5618, lon: -46.6558 },
        category: 'park',
      },
      {
        id: 'way/3',
        name: 'Museu de Arte',
        address: 'Museu de Arte, São Paulo',
        point: { lat: -23.57, lon: -46.66 },
        category: 'museum',
      },
    ]);
    expect(result.meta).toMatchObject({
      query: 'ibirapuera',
      count: 2,
      source: 'nominatim',
      cached: false,
    });

    const [url, options] = httpService.get.mock.calls[0];
    expect(url).toBe('https://nominatim.test/search');
    expect(options.params.q).toBe('ibirapuera');
    expect(options.params.viewbox).toBeDefined();
    expect(options.params.bounded).toBe(0);
    expect(options.headers['User-Agent']).toContain('ROTA');
  });

  it('reaproveita o cache para a mesma busca', async () => {
    const { service, httpService } = buildService();

    await service.search({ query: 'ibirapuera', limit: 5 });
    const second = await service.search({ query: 'Ibirapuera', limit: 5 });

    expect(httpService.get).toHaveBeenCalledTimes(1);
    expect(second.meta.cached).toBe(true);
  });

  it('lança 503 quando o Nominatim falha', async () => {
    const { service } = buildService(
      jest.fn(() => throwError(() => new Error('offline'))),
    );

    await expect(
      service.search({ query: 'ibirapuera' }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
