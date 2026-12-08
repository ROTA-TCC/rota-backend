/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument */
jest.mock('@nestjs/axios', () => ({ HttpService: class HttpService {} }));
jest.mock('@nestjs/config', () => ({ ConfigService: class ConfigService {} }));
jest.mock('@nestjs/cache-manager', () => ({ CACHE_MANAGER: 'CACHE_MANAGER' }));

import { throwError } from 'rxjs';

import { RouteSnapService } from './route-snap.service';

describe('RouteSnapService', () => {
  const points = [
    { latitude: -23.5505, longitude: -46.6333 },
    { latitude: -23.552, longitude: -46.634 },
    { latitude: -23.5535, longitude: -46.633 },
  ];

  const buildService = (googleKey?: string) => {
    const httpService = {
      get: jest.fn(() => throwError(() => new Error('offline'))),
    } as any;
    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'GOOGLE_MAPS_SERVER_KEY') return googleKey;
        if (key === 'ROUTE_ROUTING_TIMEOUT_MS') return '2000';
        return undefined;
      }),
    } as any;
    const cache = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined),
    } as any;

    return {
      service: new RouteSnapService(httpService, configService, cache),
      httpService,
      cache,
    };
  };

  it('usa traçado livre suavizado quando nenhum provedor responde', async () => {
    const { service } = buildService();

    const result = await service.snap(points, 'foot');

    expect(result.snapped).toBe(false);
    expect(result.provider).toBe('fallback');
    expect(result.points.length).toBeGreaterThanOrEqual(2);
    expect(result.distanceMeters).toBeGreaterThan(0);
  });

  it('tenta o Google primeiro quando há chave configurada', async () => {
    const { service, httpService } = buildService('test-key');

    await service.snap(points, 'bike');

    expect(httpService.get).toHaveBeenCalledWith(
      expect.stringContaining('maps.googleapis.com'),
      expect.objectContaining({
        params: expect.objectContaining({ mode: 'bicycling', key: 'test-key' }),
      }),
    );
  });

  it('tenta map-matching no OSRM antes do roteamento por waypoints', async () => {
    const { service, httpService } = buildService();

    await service.snap(points, 'foot');

    expect(httpService.get).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('/routed-foot/match/v1/foot/'),
      expect.objectContaining({
        params: expect.objectContaining({ tidy: 'true', gaps: 'ignore' }),
      }),
    );
    expect(httpService.get).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('/routed-foot/route/v1/foot/'),
      expect.anything(),
    );
  });

  it('rejeita traçados com menos de dois pontos', async () => {
    const { service } = buildService();

    await expect(service.snap([points[0]], 'foot')).rejects.toThrow(
      'pelo menos dois pontos',
    );
  });
});
