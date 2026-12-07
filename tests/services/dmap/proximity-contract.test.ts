/**
 * @fileoverview Superfund proximity planning, input and coverage contracts at the fetch boundary.
 * @module tests/services/dmap/proximity-contract.test
 */

import type { AppConfig } from '@cyanheads/mcp-ts-core/config';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import type { StorageService } from '@cyanheads/mcp-ts-core/storage';
import { createMockContext, runToolContract } from '@cyanheads/mcp-ts-core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { superfundSearchSitesTool as tool } from '@/mcp-server/tools/definitions/superfund-search-sites.tool.js';
import { DmapService, initDmapService } from '@/services/dmap/dmap-service.js';
import { textOf } from '../../helpers.js';

const coverage =
  'Proximity searches match only sites with usable coordinates. Administrative searches can also find sites without coordinates.';
describe('Superfund proximity contracts', () => {
  it('puts schema coordinate rejection on both surfaces without starting I/O', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    const timer = vi.spyOn(globalThis, 'setTimeout');
    const result = await runToolContract(tool, { state: 'WA', longitude: 181 });
    expect(result.structuredContent).toMatchObject({
      error: { code: JsonRpcErrorCode.InvalidParams },
    });
    expect(textOf(result.content)).toContain('longitude');
    expect(fetch).not.toHaveBeenCalled();
    expect(timer).not.toHaveBeenCalled();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });
  it.each([
    { latitude: 0 },
    { longitude: 0 },
    { radius_miles: 1 },
    { latitude: 0, radius_miles: 1 },
    { longitude: 0, radius_miles: 1 },
  ])('rejects incomplete proximity before administrative fallback: %j', async (partial) => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json([]));
    const timer = vi.spyOn(globalThis, 'setTimeout');
    initDmapService({} as AppConfig, {} as StorageService);
    for (const admin of [{}, { state: 'WA' }]) {
      const result = await runToolContract(tool, { ...partial, ...admin });
      expect(result.structuredContent).toMatchObject({
        error: {
          code: JsonRpcErrorCode.ValidationError,
          data: {
            reason: 'incomplete_proximity',
            recovery: { hint: expect.stringContaining('latitude') },
          },
        },
      });
      expect(textOf(result.content)).toContain('incomplete_proximity');
      expect(textOf(result.content)).toContain('radius_miles');
    }
    expect(fetch).not.toHaveBeenCalled();
    expect(timer).not.toHaveBeenCalled();
  });
  it.each([
    { rows: [] },
    {
      rows: [
        {
          site_id: 'NEAR',
          name: 'Near',
          primary_latitude_decimal_val: '39.5',
          primary_longitude_decimal_val: '-98.35',
        },
      ],
    },
  ])('discloses coordinate coverage on both surfaces: %j', async ({ rows }) => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(rows));
    initDmapService({} as AppConfig, {} as StorageService);
    const result = await runToolContract(tool, {
      latitude: 39.5,
      longitude: -98.35,
      radius_miles: 1,
      limit: 1,
    });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ notice: expect.stringContaining(coverage) });
    expect(textOf(result.content)).toContain(coverage);
  });
  it('uses bounded latitude partitions for broad searches and awaits all work', async () => {
    let active = 0;
    let peak = 0;
    const urls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      urls.push(String(input));
      active++;
      peak = Math.max(peak, active);
      await Promise.resolve();
      active--;
      return Response.json([]);
    });
    const service = new DmapService({} as AppConfig, {} as StorageService);
    expect(
      await service.searchSuperfund(
        { latitude: 39.5, longitude: -98.35, radiusMiles: 500 },
        createMockContext(),
      ),
    ).toEqual({ items: [], totalCount: 0 });
    expect(urls).toHaveLength(15);
    expect(urls.every((url) => !url.includes('/primary_longitude_decimal_val/'))).toBe(true);
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThanOrEqual(8);
    expect(active).toBe(0);
  });
  it.each([
    [400, JsonRpcErrorCode.InternalError],
    [429, JsonRpcErrorCode.Timeout],
    [503, JsonRpcErrorCode.Timeout],
    ['malformed', JsonRpcErrorCode.SerializationError],
  ] as const)('settles sibling requests after fatal upstream %s', async (status, code) => {
    vi.useFakeTimers();
    let attempts = 0,
      active = 0,
      aborted = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      attempts++;
      if (attempts === 1)
        return status === 'malformed' ? new Response('{') : new Response('failure', { status });
      active++;
      try {
        await new Promise<void>((_resolve, reject) =>
          init!.signal!.addEventListener(
            'abort',
            () => {
              aborted++;
              reject(init!.signal!.reason);
            },
            { once: true },
          ),
        );
      } finally {
        active--;
      }
      return Response.json([]);
    });
    initDmapService({} as AppConfig, {} as StorageService);
    const pending = runToolContract(tool, {
      latitude: 39.5,
      longitude: -98.35,
      radius_miles: 500,
    });
    await vi.advanceTimersByTimeAsync(55_000);
    const result = await pending;
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({ error: { code } });
    expect(result.structuredContent).not.toHaveProperty('sites');
    expect(textOf(result.content)).toContain('Error');
    expect(active).toBe(0);
    expect(aborted).toBeGreaterThan(0);
    expect(attempts).toBeLessThanOrEqual(11);
  });
  it('exhausts broad pages before ranking, including an empty page past the end', async () => {
    const urls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      urls.push(url);
      if (!url.includes('/beginsWith/39/')) return Response.json([]);
      if (url.includes('/1:2000/'))
        return Response.json(
          Array.from({ length: 2000 }, (_, i) => ({
            site_id: `F${i}`,
            name: 'Far',
            primary_latitude_decimal_val: '39',
            primary_longitude_decimal_val: '0',
          })),
        );
      if (url.includes('/2001:4000/'))
        return Response.json(
          Array.from({ length: 2000 }, (_, i) => ({
            site_id: `N${i}`,
            name: 'Near',
            primary_latitude_decimal_val: '39.5',
            primary_longitude_decimal_val: '-98.35',
          })),
        );
      return Response.json([]);
    });
    initDmapService({} as AppConfig, {} as StorageService);
    const result = await runToolContract(tool, {
      latitude: 39.5,
      longitude: -98.35,
      radius_miles: 150,
      limit: 1,
    });
    expect(result.isError).toBeFalsy();
    const page =
      'Showing site 1 of 2,000 matching Superfund sites within the radius, nearest first.';
    expect(result.structuredContent).toMatchObject({
      sites: [{ siteId: 'N0' }],
      totalCount: 2000,
      nextOffset: 1,
      notice: expect.stringContaining(page),
    });
    expect(textOf(result.content)).toContain(page);
    expect(textOf(result.content)).toContain('**Total Found:** 2000 | **Returned:** 1');
    expect(textOf(result.content)).toContain(coverage);
    expect(
      urls.filter((url) => url.includes('/beginsWith/39/')).map((url) => url.split('/').at(-2)),
    ).toEqual(['1:2000', '2001:4000', '4001:6000']);
  });
  it('cancels every started broad partition without scheduling another one', async () => {
    const controller = new AbortController();
    let active = 0;
    let starts = 0;
    let aborted = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      starts++;
      active++;
      const pending = new Promise<Response>((_resolve, reject) =>
        init!.signal!.addEventListener(
          'abort',
          () => {
            aborted++;
            active--;
            reject(init!.signal!.reason);
          },
          { once: true },
        ),
      );
      if (starts === 8) controller.abort();
      return pending;
    });
    initDmapService({} as AppConfig, {} as StorageService);
    const result = await runToolContract(
      tool,
      { latitude: 39.5, longitude: -98.35, radius_miles: 500 },
      { context: { signal: controller.signal } },
    );
    expect(result.structuredContent).toMatchObject({
      error: { code: JsonRpcErrorCode.RequestCancelled },
    });
    expect(result.structuredContent).not.toHaveProperty('sites');
    expect(textOf(result.content)).toMatch(/abort/i);
    expect(starts).toBe(8);
    expect(aborted).toBe(8);
    expect(active).toBe(0);
  });

  it('reads non-broad multi-partition proximity circles with at most 3 concurrent workers', async () => {
    let active = 0;
    let peak = 0;
    const urls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      urls.push(String(input));
      active++;
      peak = Math.max(peak, active);
      await Promise.resolve();
      active--;
      return Response.json([]);
    });
    const service = new DmapService({} as AppConfig, {} as StorageService);
    expect(
      await service.searchSuperfund(
        { latitude: 46.5, longitude: -119.4, radiusMiles: 50 },
        createMockContext(),
      ),
    ).toEqual({ items: [], totalCount: 0 });
    expect(urls).toHaveLength(9);
    expect(urls.every((url) => url.includes('/primary_longitude_decimal_val/'))).toBe(true);
    expect(urls.every((url) => url.endsWith('/1:500/json'))).toBe(true);
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThanOrEqual(3);
    expect(active).toBe(0);
  });

  it('ranks multi-partition non-broad sites deterministically despite out-of-order completion and multi-page cells', async () => {
    const page1Far = Array.from({ length: 500 }, (_, i) => ({
      site_id: `FAR${String(i).padStart(4, '0')}`,
      name: `Far ${i}`,
      primary_latitude_decimal_val: '46.9',
      primary_longitude_decimal_val: '-119.9',
    }));
    const urls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      urls.push(url);
      // Partition 46/-119 settles after two microtasks and spans two 500-row pages.
      if (url.includes('/beginsWith/46/and/primary_longitude_decimal_val/beginsWith/-119/')) {
        await Promise.resolve();
        await Promise.resolve();
        if (url.endsWith('/1:500/json')) return Response.json(page1Far);
        if (url.endsWith('/501:1000/json')) {
          return Response.json([
            {
              site_id: 'SITE_A',
              name: 'Closest A',
              primary_latitude_decimal_val: '46.5',
              primary_longitude_decimal_val: '-119.4',
            },
            {
              site_id: 'TIE_B',
              name: 'Tie B',
              primary_latitude_decimal_val: '46.55',
              primary_longitude_decimal_val: '-119.4',
            },
            {
              site_id: 'TIE_A',
              name: 'Tie A',
              primary_latitude_decimal_val: '46.55',
              primary_longitude_decimal_val: '-119.4',
            },
          ]);
        }
        return Response.json([]);
      }
      // Partition 47/-119 settles immediately with a duplicate of SITE_A, an in-radius site, and an out-of-radius site.
      if (url.includes('/beginsWith/47/and/primary_longitude_decimal_val/beginsWith/-119/')) {
        return Response.json([
          {
            site_id: 'SITE_A',
            name: 'Closest A',
            primary_latitude_decimal_val: '46.5',
            primary_longitude_decimal_val: '-119.4',
          },
          {
            site_id: 'SITE_C',
            name: 'North Site',
            primary_latitude_decimal_val: '47.0',
            primary_longitude_decimal_val: '-119.4',
          },
          {
            site_id: 'OUT_OF_RADIUS',
            name: 'Too Far',
            primary_latitude_decimal_val: '47.9',
            primary_longitude_decimal_val: '-119.9',
          },
          {
            site_id: 'NO_COORDS',
            name: 'No Coords',
          },
        ]);
      }
      return Response.json([]);
    });

    initDmapService({} as AppConfig, {} as StorageService);
    const result = await runToolContract(tool, {
      latitude: 46.5,
      longitude: -119.4,
      radius_miles: 50,
      offset: 1,
      limit: 3,
    });
    expect(result.isError).toBeFalsy();
    const expectedPageNotice =
      'Showing sites 2–4 of 504 matching Superfund sites within the radius, nearest first.';
    expect(result.structuredContent).toMatchObject({
      sites: [{ siteId: 'TIE_A' }, { siteId: 'TIE_B' }, { siteId: 'SITE_C' }],
      totalCount: 504,
      nextOffset: 4,
      notice: expect.stringContaining(expectedPageNotice),
    });
    expect(textOf(result.content)).toContain(expectedPageNotice);
    expect(textOf(result.content)).toContain('TIE_A');
    expect(textOf(result.content)).toContain('TIE_B');
    expect(textOf(result.content)).toContain('SITE_C');
    expect(textOf(result.content)).toContain(coverage);
    expect(urls).toHaveLength(10);

    const pastEnd = await runToolContract(tool, {
      latitude: 46.5,
      longitude: -119.4,
      radius_miles: 50,
      offset: 600,
      limit: 10,
    });
    expect(pastEnd.isError).toBeFalsy();
    expect(pastEnd.structuredContent).toMatchObject({
      sites: [],
      totalCount: 504,
      notice: coverage,
    });
    expect(pastEnd.structuredContent).not.toHaveProperty('nextOffset');
  });

  it.each([
    [400, JsonRpcErrorCode.InternalError, undefined],
    [429, JsonRpcErrorCode.RateLimited, undefined],
    [503, JsonRpcErrorCode.ServiceUnavailable, undefined],
    ['deadline', JsonRpcErrorCode.Timeout, 'retry_deadline_exceeded'],
    ['malformed', JsonRpcErrorCode.SerializationError, undefined],
    ['repeated', JsonRpcErrorCode.ServiceUnavailable, undefined],
  ] as const)(
    'settles non-broad sibling workers after fatal upstream %s without partial sites',
    async (failure, code, reason) => {
      vi.useFakeTimers();
      const repeatedPage = Array.from({ length: 500 }, (_, i) => ({
        site_id: `R${i}`,
        name: `Repeated ${i}`,
        primary_latitude_decimal_val: '46.5',
        primary_longitude_decimal_val: '-119.4',
      }));
      let firstPartitionUrl: string | undefined;
      let firstPartitionAttempts = 0;
      let starts = 0;
      let active = 0;
      let aborted = 0;
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const url = String(input);
        const partitionKey = url.split('/sort/')[0];
        if (firstPartitionUrl === undefined) firstPartitionUrl = partitionKey;
        starts++;
        if (partitionKey === firstPartitionUrl) {
          firstPartitionAttempts++;
          if (failure === 'repeated') return Response.json(repeatedPage);
          if (failure === 'malformed') return new Response('{');
          if (failure !== 'deadline') return new Response('failure', { status: failure });
          if (firstPartitionAttempts === 1) return new Response('failure', { status: 503 });
        }
        active++;
        try {
          await new Promise<void>((_resolve, reject) =>
            init!.signal!.addEventListener(
              'abort',
              () => {
                aborted++;
                reject(init!.signal!.reason);
              },
              { once: true },
            ),
          );
        } finally {
          active--;
        }
        return Response.json([]);
      });

      initDmapService({} as AppConfig, {} as StorageService);
      const pending = runToolContract(tool, {
        latitude: 46.5,
        longitude: -119.4,
        radius_miles: 50,
      });
      await vi.advanceTimersByTimeAsync(55_000);
      const result = await pending;
      expect(result.isError).toBe(true);
      expect(result.structuredContent).toMatchObject({
        error: {
          code,
          ...(reason && { data: { reason } }),
        },
      });
      expect(result.structuredContent).not.toHaveProperty('sites');
      expect(textOf(result.content)).toContain('Error');
      expect(active).toBe(0);
      expect(aborted).toBe(failure === 'deadline' ? 3 : 2);
      // 3 initial workers (plus page 2 for repeated, or retries on partition 1); never more partitions.
      expect(starts).toBeLessThanOrEqual(
        failure === 429 || failure === 503 || failure === 'deadline' ? 8 : 4,
      );
    },
  );

  it('cancels all 3 in-flight non-broad workers without scheduling more partitions', async () => {
    const controller = new AbortController();
    let active = 0;
    let starts = 0;
    let aborted = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      starts++;
      active++;
      if (starts === 1) queueMicrotask(() => controller.abort());
      return new Promise<Response>((_resolve, reject) =>
        init!.signal!.addEventListener(
          'abort',
          () => {
            aborted++;
            active--;
            reject(init!.signal!.reason);
          },
          { once: true },
        ),
      );
    });
    initDmapService({} as AppConfig, {} as StorageService);
    const result = await runToolContract(
      tool,
      { latitude: 46.5, longitude: -119.4, radius_miles: 50 },
      { context: { signal: controller.signal } },
    );
    expect(result.structuredContent).toMatchObject({
      error: { code: JsonRpcErrorCode.RequestCancelled },
    });
    expect(result.structuredContent).not.toHaveProperty('sites');
    expect(textOf(result.content)).toMatch(/abort/i);
    expect(starts).toBe(3);
    expect(aborted).toBe(3);
    expect(active).toBe(0);
  });
});
