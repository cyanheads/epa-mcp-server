/**
 * @fileoverview Tests for DmapService TRI and drinking-water retrieval, including per-medium
 * breakdowns and bounded regional-search pagination. `fetch` is stubbed — routed by table path, or
 * answered by an in-memory DMAP evaluator that applies filters, joins, and row ranges — so the
 * built URLs are observable.
 * @module tests/services/dmap/dmap-service.test
 */

import type { AppConfig } from '@cyanheads/mcp-ts-core/config';
import { JsonRpcErrorCode, validationError } from '@cyanheads/mcp-ts-core/errors';
import type { StorageService } from '@cyanheads/mcp-ts-core/storage';
import { createMockContext, getEnrichment, runToolContract } from '@cyanheads/mcp-ts-core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { superfundSearchSitesTool } from '@/mcp-server/tools/definitions/superfund-search-sites.tool.js';
import { triGetFacilityReleasesTool } from '@/mcp-server/tools/definitions/tri-get-facility-releases.tool.js';
import { triSearchReleasesTool } from '@/mcp-server/tools/definitions/tri-search-releases.tool.js';
import { waterSearchSystemsTool } from '@/mcp-server/tools/definitions/water-search-systems.tool.js';
import {
  type CurrentViolatorLookup,
  DmapService,
  extractPlaceProbe,
  foldDmapText,
  initDmapService,
  placeNameKey,
  placeVariantQualifier,
} from '@/services/dmap/dmap-service.js';
import { initEchoService, type SdwViolatorScope } from '@/services/echo/echo-service.js';
import { answerAfter, expectLinearCpu, hang, textOf } from '../../helpers.js';
import newarkCoordinates from './fixtures/newark-superfund-coordinates.json' with { type: 'json' };
import seattleCoordinates from './fixtures/seattle-superfund-coordinates.json' with {
  type: 'json',
};

/**
 * Route fetch by URL substring, answering each request with `body(route, url)` as JSON. A request
 * no route matches rejects with a non-retryable error, so an unexpected URL fails the test instead
 * of silently reading as an empty table.
 */
function stubRoutes<Route extends { match: string }>(
  routes: Route[],
  body: (route: Route, url: string) => unknown,
): string[] {
  const urls: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const url = String(input);
    urls.push(url);
    const route = routes.find((r) => url.includes(r.match));
    if (!route) {
      return Promise.reject(validationError(`Unmocked DMAP fetch: ${url}`, { retryable: false }));
    }
    return Promise.resolve(new Response(JSON.stringify(body(route, url)), { status: 200 }));
  });
  return urls;
}

/** Stub fetch with each route's `rows` as its whole response. */
const stubDmapFetch = (routes: Array<{ match: string; rows: unknown[] }>): string[] =>
  stubRoutes(routes, (route) => route.rows);

/**
 * Serve a table the way DMAP pages it: the trailing `first:last` range is 1-based and inclusive,
 * and a `first` of 0 reads as row 1 (live, 2026-10-08: `tri.tri_facility` WA `0:4` → 4 rows,
 * `1:5` → 5 rows; `sems.envirofacts_site` WA `0:2` → 2 rows, `1:3` → 3 rows).
 */
function dmapPage(url: string, table: unknown[]): unknown[] {
  const range = /\/(\d+):(\d+)\/json$/.exec(url);
  if (!range) throw new Error(`No first:last range in ${url}`);
  const first = Math.max(Number(range[1]), 1);
  return table.slice(first - 1, Number(range[2]));
}

/** Stub fetch with one paged table per URL substring; unmatched URLs reject. */
const stubPagedDmapFetch = (routes: Array<{ match: string; table: unknown[] }>): string[] =>
  stubRoutes(routes, (route, url) => dmapPage(url, route.table));

function makeService(): DmapService {
  // Constructor ignores config/storage and reads only getServerConfig().dmapBaseUrl (defaulted).
  return new DmapService({} as AppConfig, {} as StorageService);
}

type DmapRow = Record<string, unknown>;
type DmapFilter = { column: string; operator: string; value: string };

/**
 * A filter value DMAP's path parser cannot read (live, 2026-10-16): a character outside letters,
 * digits, space, `,` `-` `_` `?` `@` is HTTP 500 "The query could not be parsed" (apostrophes,
 * brackets, parentheses, periods, slashes, non-ASCII letters); `%` is an nginx HTTP 403.
 */
class DmapParseError extends Error {
  constructor(
    readonly status: 403 | 500,
    readonly character: string,
  ) {
    super(`The query could not be parsed. No terminal matches '${character}'`);
  }
}

function checkDmapValue(value: string): void {
  for (const character of value) {
    if (character === '%') throw new DmapParseError(403, character);
    if (!/[A-Za-z0-9 ,\-_?@]/.test(character)) throw new DmapParseError(500, character);
  }
}

/**
 * Apply one DMAP filter the way the live service does (2026-10-16). Text comparisons are
 * case-insensitive. A comma ends an `equals` or `contains` value — DMAP ignores the rest, so
 * `contains/1,3-Butadiene` matches any name containing "1" — and in `contains`, `_` and `?` match
 * any one character (`Michler_s` matches "Michler's ketone").
 */
function dmapRowMatches(row: DmapRow, filter: DmapFilter): boolean {
  const cell = String(row[filter.column] ?? '').toLowerCase();
  const value = filter.value.toLowerCase();
  const head = value.split(',')[0]!;
  if (filter.operator === 'equals') return cell === head;
  if (filter.operator === 'notEquals') return cell !== head;
  if (filter.operator === 'beginsWith') return cell.startsWith(head);
  if (filter.operator === 'contains') {
    const pattern = Array.from(head, (c) =>
      c === '_' || c === '?' ? '.' : c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    ).join('');
    return new RegExp(pattern, 'su').test(cell);
  }
  if (filter.operator === 'in') return value.split(',').includes(cell);
  throw new Error(`Fake DMAP has no operator ${filter.operator}`);
}

/** Read `col/op/val[/and/col/op/val…]` from `segments` at `start`, stopping at a non-`and` word. */
function readDmapFilters(segments: string[], start: number): [DmapFilter[], number] {
  const filters: DmapFilter[] = [];
  let i = start;
  while (
    i + 2 < segments.length &&
    !/^\d+:\d+$/.test(segments[i]!) &&
    segments[i] !== 'join' &&
    segments[i] !== 'sort'
  ) {
    checkDmapValue(segments[i + 2]!);
    filters.push({ column: segments[i]!, operator: segments[i + 1]!, value: segments[i + 2]! });
    i += 3;
    if (segments[i] !== 'and') break;
    i += 1;
  }
  return [filters, i];
}

/** Order two DMAP cells: numerically when both are numbers, otherwise as text. */
function compareDmapCells(a: unknown, b: unknown): number {
  const numeric = (v: unknown) =>
    typeof v === 'number' || (typeof v === 'string' && /^\d+(\.\d+)?$/.test(v));
  if (numeric(a) && numeric(b)) return Number(a) - Number(b);
  const [x, y] = [String(a ?? ''), String(b ?? '')];
  return x < y ? -1 : x > y ? 1 : 0;
}

/**
 * Evaluate a DMAP URL against in-memory tables, the way the live service does (2026-10-08,
 * sort 2026-10-16):
 * `{table}/{filters}[/join/{table}/{left}/equals/{right}[/and/{filter}…]][/sort/{key},…]/{first}:{last}/json`.
 * Filters before the join bind to the first table and a filter on a column it lacks is an error;
 * `and` filters after the join comparison bind to the joined table; joined rows come out in
 * first-table order, each carrying both tables' columns. A sort key is
 * `{schema}.{table}.{column}:{asc|desc}`; an unqualified column resolves against the first table
 * (live: `reporting_year:desc` on the facility join is HTTP 500 "The order field
 * tri.tri_facility.reporting_year does not exist."). The range is 1-based and inclusive.
 * DMAP decodes the path before splitting it and drops empty segments, so an encoded slash at
 * either end of a value reads as no slash at all (live, 2026-10-16: `equals/98108THBNG7500E%2F`,
 * `equals/%2F98108THBNG7500E`, and `contains/Seattle%2F` answer as the bare value does).
 */
function evaluateDmapUrl(url: string, tables: Record<string, DmapRow[]>): DmapRow[] {
  const path = url.replace(/^https:\/\/data\.epa\.gov\/dmapservice\//, '').replace(/\/json$/, '');
  const segments = decodeURIComponent(path)
    .split('/')
    .filter((segment) => segment !== '');
  const tableRows = (name: string): DmapRow[] => {
    const rows = tables[name];
    if (!rows) throw new Error(`Fake DMAP has no table ${name}`);
    return rows;
  };
  const checkColumns = (name: string, filters: DmapFilter[]) => {
    for (const { column } of filters) {
      const rows = tableRows(name);
      if (rows.length > 0 && !rows.some((row) => column in row)) {
        throw new Error(`The column, ${name}.${column} does not exist`);
      }
    }
  };

  const baseName = segments[0]!;
  const [baseFilters, afterBase] = readDmapFilters(segments, 1);
  checkColumns(baseName, baseFilters);
  let rows = tableRows(baseName).filter((row) => baseFilters.every((f) => dmapRowMatches(row, f)));
  let i = afterBase;
  let joinName: string | undefined;

  if (segments[i] === 'join') {
    joinName = segments[i + 1]!;
    const [leftColumn, , rightColumn] = segments.slice(i + 2, i + 5);
    i += 5;
    let joinFilters: DmapFilter[] = [];
    if (segments[i] === 'and') [joinFilters, i] = readDmapFilters(segments, i + 1);
    checkColumns(joinName, joinFilters);
    const joinRows = tableRows(joinName).filter((row) =>
      joinFilters.every((f) => dmapRowMatches(row, f)),
    );
    rows = rows.flatMap((base) =>
      joinRows
        .filter((joined) => joined[rightColumn!] === base[leftColumn!])
        .map((joined) => ({ ...joined, ...base })),
    );
  }

  if (segments[i] === 'sort') {
    const keys = segments[i + 1]!.split(',').map((key) => {
      const [field = '', direction] = key.split(':');
      const dot = field.lastIndexOf('.');
      const table = dot === -1 ? baseName : field.slice(0, dot);
      const column = field.slice(dot + 1);
      const tableRowsForKey = table === baseName || table === joinName ? tableRows(table) : [];
      if (
        (table !== baseName && table !== joinName) ||
        (tableRowsForKey.length > 0 && !tableRowsForKey.some((row) => column in row))
      ) {
        throw new Error(`The order field ${table}.${column} does not exist.`);
      }
      if (direction !== 'asc' && direction !== 'desc') {
        throw new Error(`Unknown sort direction ${direction}`);
      }
      return { column, sign: direction === 'desc' ? -1 : 1 };
    });
    rows = rows.toSorted((a, b) => {
      for (const { column, sign } of keys) {
        const order = compareDmapCells(a[column], b[column]);
        if (order !== 0) return sign * order;
      }
      return 0;
    });
    i += 2;
  }

  const range = /^(\d+):(\d+)$/.exec(segments[i] ?? '');
  if (!range) throw new Error(`No first:last range in ${url}`);
  return rows.slice(Math.max(Number(range[1]), 1) - 1, Number(range[2]));
}

/** The HTTP/1.1 request line a GET of `url` sends: method, path and query, protocol. */
function requestLine(url: string): string {
  const { pathname, search } = new URL(url);
  return `GET ${pathname}${search} HTTP/1.1`;
}

/**
 * DMAP's front end refuses a request line past 4,094 bytes with this HTTP 400 page. It counts 11
 * bytes fewer than the client sends (live, 2026-10-16: a 4,105-byte client line is answered, a
 * 4,106-byte one is "Request Line is too large (4095 &gt; 4094)").
 */
const DMAP_UNCOUNTED_BYTES = 11;

function requestLineTooLarge(length: number): Response {
  return new Response(
    `<html>\n  <head>\n    <title>Bad Request</title>\n  </head>\n  <body>\n    <h1><p>Bad Request</p></h1>\n    Request Line is too large (${length} &gt; 4094)\n  </body>\n</html>\n`,
    { status: 400, statusText: 'Bad Request' },
  );
}

/**
 * Stub fetch with a fake DMAP over `tables`, recording every URL. A request line past 4,094 bytes
 * gets DMAP's HTTP 400. `beforeResponse` runs before each response and can hold or fail it (the
 * abort tests park a request there), or answer it with a Response of its own.
 */
function stubFakeDmap(
  tables: Record<string, DmapRow[]>,
  beforeResponse?: (url: string, signal: AbortSignal | undefined) => Promise<unknown>,
): string[] {
  const urls: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    urls.push(url);
    const counted = Buffer.byteLength(requestLine(url)) - DMAP_UNCOUNTED_BYTES;
    if (counted > 4094) return requestLineTooLarge(counted);
    const held = await beforeResponse?.(url, init?.signal ?? undefined);
    if (held instanceof Response) return held;
    let rows: DmapRow[];
    try {
      rows = evaluateDmapUrl(url, tables);
    } catch (error) {
      if (error instanceof DmapParseError) {
        return error.status === 403
          ? new Response('<html><head><title>403 Forbidden</title></head></html>', {
              status: 403,
              statusText: 'Forbidden',
            })
          : new Response(JSON.stringify({ error: error.message }), {
              status: 500,
              statusText: 'INTERNAL SERVER ERROR',
            });
      }
      throw validationError(`Fake DMAP rejected ${url}: ${(error as Error).message}`, {
        retryable: false,
      });
    }
    return new Response(JSON.stringify(rows), { status: 200 });
  });
  return urls;
}

/** Park a request until its signal aborts, aborting `controller` once the request is in flight. */
function abortWhileInFlight(controller: AbortController) {
  return (_url: string, signal: AbortSignal | undefined) =>
    new Promise<void>((_, reject) => {
      if (!signal) throw new Error('Request carried no abort signal');
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      controller.abort();
    });
}

describe('DmapService Superfund proximity candidates', () => {
  afterEach(() => vi.restoreAllMocks());

  /** Full latitude-band coordinate captures from EPA DMAP, 2026-10-24; names omitted. */
  it.each([
    ['Newark', newarkCoordinates, 40.7357, -74.1724, 203, '0202764', 3],
    ['Seattle', seattleCoordinates, 47.6, -122.3, 15, '1003072', 1],
  ] as const)(
    'preserves the complete %s reference matches with fewer candidates',
    async (_city, coordinates, latitude, longitude, total, nearest, requests) => {
      const rows = coordinates.map(
        ([site_id, primary_latitude_decimal_val, primary_longitude_decimal_val]) => ({
          site_id,
          name: site_id,
          primary_latitude_decimal_val,
          primary_longitude_decimal_val,
        }),
      );
      const urls = stubFakeDmap({ 'sems.envirofacts_site': rows });
      initDmapService({} as AppConfig, {} as StorageService);
      const call = await runToolContract(superfundSearchSitesTool, {
        latitude,
        longitude,
        radius_miles: 5,
        limit: 200,
      });
      expect(call.isError).toBeFalsy();
      const structured = call.structuredContent as {
        sites: { siteId: string }[];
        totalCount?: number;
        notice?: string;
      };
      expect(structured.sites).toHaveLength(Math.min(total, 200));
      expect(structured.totalCount).toBe(total);
      expect(structured.sites[0]?.siteId).toBe(nearest);
      expect(urls).toHaveLength(requests);
      const text = textOf(call.content);
      expect(text).toContain(nearest);
      if (total > 200) {
        expect(structured.notice).toContain('Showing sites 1–200 of 203');
        expect(text).toContain(structured.notice);
      } else
        expect(structured.notice).toContain(
          'Proximity searches match only sites with usable coordinates.',
        );
    },
  );

  it('continues past a full page with no exact-radius matches and an empty later partition', async () => {
    const rows = Array.from({ length: 501 }, (_, i) => ({
      site_id: String(i).padStart(7, '0'),
      name: `SITE ${i}`,
      primary_latitude_decimal_val: i === 500 ? '9.99' : '90',
      primary_longitude_decimal_val: '0',
    }));
    const urls = stubFakeDmap({ 'sems.envirofacts_site': rows });
    const result = await makeService().searchSuperfund(
      { latitude: 9.99, longitude: 0, radiusMiles: 5 },
      createMockContext(),
    );
    expect(result.items.map((site) => site.siteId)).toEqual(['0000500']);
    expect(urls.some((url) => url.includes('/501:1000/json'))).toBe(true);
    expect(urls.some((url) => url.includes('/beginsWith/10/'))).toBe(true);
  });

  it('covers both literal zero signs in latitude and longitude', async () => {
    const rows = ['0', '-0', '0.01', '-0.01'].flatMap((lat, i) =>
      ['0', '-0', '0.01', '-0.01'].map((lon, j) => ({
        site_id: `${i}${j}`,
        name: `${i}${j}`,
        primary_latitude_decimal_val: lat,
        primary_longitude_decimal_val: lon,
      })),
    );
    stubFakeDmap({ 'sems.envirofacts_site': rows });
    const result = await makeService().searchSuperfund(
      { latitude: 0, longitude: 0, radiusMiles: 5 },
      createMockContext(),
    );
    expect(result.items.map((site) => site.siteId).sort()).toEqual([
      '00',
      '01',
      '02',
      '03',
      '10',
      '11',
      '12',
      '13',
      '20',
      '21',
      '22',
      '23',
      '30',
      '31',
      '32',
      '33',
    ]);
  });

  it('exhausts stable pages and orders a later nearer site before applying limit', async () => {
    const rows = Array.from({ length: 501 }, (_, i) => ({
      site_id: String(i + 1).padStart(7, '0'),
      name: `SITE ${i}`,
      primary_latitude_decimal_val: i === 500 ? '40.7357' : '40.79',
      primary_longitude_decimal_val: '-74.1724',
    }));
    const urls = stubFakeDmap({ 'sems.envirofacts_site': rows });
    const result = await makeService().searchSuperfund(
      { latitude: 40.7357, longitude: -74.1724, radiusMiles: 5, limit: 1 },
      createMockContext(),
    );
    expect(result.items.map((site) => site.siteId)).toEqual(['0000501']);
    expect(urls).toHaveLength(2);
    expect(urls[0]).toContain('/primary_longitude_decimal_val/beginsWith/-74/');
    expect(urls[0]).toContain('/sort/sems.envirofacts_site.site_id:asc/1:500/json');
    expect(urls[1]).toContain('/501:1000/json');
  });

  it('rejects repeated pages instead of claiming complete results', async () => {
    const page = Array.from({ length: 500 }, (_, i) => ({
      site_id: String(i),
      name: `SITE ${i}`,
      primary_latitude_decimal_val: '40.7357',
      primary_longitude_decimal_val: '-74.1724',
    }));
    const urls = stubDmapFetch([{ match: '/sems.envirofacts_site/', rows: page }]);
    await expect(
      makeService().searchSuperfund(
        { latitude: 40.7357, longitude: -74.1724, radiusMiles: 5 },
        createMockContext(),
      ),
    ).rejects.toMatchObject({ code: JsonRpcErrorCode.ServiceUnavailable });
    expect(urls).toHaveLength(2);
  });

  it('searches a ZIP by prefix without coordinates', async () => {
    const urls = stubFakeDmap({
      'sems.envirofacts_site': [{ site_id: 'S1', name: 'SPARSE', zip_code: '98104' }],
    });
    const sites = await makeService().searchSuperfund(
      { zipCode: '98104', limit: 1 },
      createMockContext(),
    );
    expect(sites).toEqual({ items: [{ siteId: 'S1', name: 'SPARSE', zip: '98104' }] });
    expect(urls).toEqual([
      'https://data.epa.gov/dmapservice/sems.envirofacts_site/zip_code/beginsWith/98104/sort/sems.envirofacts_site.site_id:asc/1:2/json',
    ]);
  });

  it('finds a ZIP+4 search across the whole 5-digit ZIP on both surfaces', async () => {
    // sems.envirofacts_site rows with zip_code beginning 07631 (live, 2026-11-01), and a neighbor.
    const rows = [
      ['0206741', '07631-2720'],
      ['0203738', '07631'],
      ['0203613', '07631'],
      ['0200991', '07631'],
      ['0203182', '07631'],
      ['0206739', '07631-3445'],
      ['0203212', '07631'],
      ['0206740', '07631-2720'],
      ['0200701', '07631'],
      ['0200999', '07632'],
    ].map(([site_id, zip_code]) => ({
      site_id,
      name: `SITE ${site_id}`,
      zip_code,
      fk_ref_state_code: 'NJ',
    }));
    const urls = stubFakeDmap({ 'sems.envirofacts_site': rows });
    initDmapService({} as AppConfig, {} as StorageService);

    const call = await runToolContract(superfundSearchSitesTool, { zip_code: '07631-2720' });

    expect(call.isError).toBeFalsy();
    expect(urls).toEqual([
      'https://data.epa.gov/dmapservice/sems.envirofacts_site/zip_code/beginsWith/07631/sort/sems.envirofacts_site.site_id:asc/1:26/json',
    ]);
    const structured = call.structuredContent as {
      sites: Array<{ siteId: string; zip?: string }>;
      effectiveQuery?: string;
    };
    expect(structured.sites.map((s) => s.siteId)).toEqual(
      rows
        .slice(0, 9)
        .map((r) => r.site_id)
        .toSorted(),
    );
    expect(structured.sites.filter((s) => s.zip === '07631-2720').map((s) => s.siteId)).toEqual([
      '0206740',
      '0206741',
    ]);
    expect(structured.effectiveQuery).toBe('zip_code begins with 07631');
    const text = textOf(call.content);
    expect(text).toContain('**Returned:** 9');
    expect(text).toContain('07631-2720');
    expect(text).not.toContain('0200999');
  });

  it('requests latitude candidates for coordinate-only searches', async () => {
    const urls = stubFakeDmap({
      'sems.envirofacts_site': [
        {
          site_id: '1002655',
          name: 'LOCKHEED WEST SEATTLE',
          primary_latitude_decimal_val: '47.583889',
          primary_longitude_decimal_val: '-122.3625',
        },
        {
          site_id: 'FAR',
          name: 'FAR',
          primary_latitude_decimal_val: '47.5',
          primary_longitude_decimal_val: '-111.2',
        },
      ],
    });
    const sites = await makeService().searchSuperfund(
      { latitude: 47.6, longitude: -122.3, radiusMiles: 25 },
      createMockContext(),
    );
    expect(sites.items.map((s) => s.siteId)).toEqual(['1002655']);
    expect(urls).toHaveLength(2);
    expect(urls[0]).toContain(
      '/primary_latitude_decimal_val/beginsWith/47/and/primary_longitude_decimal_val/beginsWith/-122/',
    );
  });

  it.each([
    ['negative', -14.2, -170.7, -14.21, -170.7],
    ['equator', 0, 0, -0.01, 0],
    ['zero', 0, 0, 0, 0],
    ['9/10 boundary', 9.99, 0, 10.01, 0],
    ['negative 9/10 boundary', -9.99, 0, -10.01, 0],
    ['longitude wrap', 47.6, 179.99, 47.6, -179.99],
    ['westward longitude wrap', 47.6, -179.99, 47.6, 179.99],
    ['longitude 9/10 boundary', 0, 9.99, 0, 10.01],
    ['negative longitude 9/10 boundary', 0, -9.99, 0, -10.01],
    ['circle reaching north pole', 89.99, 0, 89.98, 180],
    ['circle reaching south pole', -89.99, 0, -89.98, 180],
    ['north pole', 90, 0, 89.99, 180],
    ['south pole', -90, 0, -89.99, 180],
  ] as const)(
    'covers %s without a numeric longitude predicate',
    async (_name, latitude, longitude, lat, lng) => {
      const urls = stubFakeDmap({
        'sems.envirofacts_site': [
          {
            site_id: 'NEAR',
            name: 'NEAR',
            primary_latitude_decimal_val: String(lat),
            primary_longitude_decimal_val: String(lng),
          },
          { site_id: 'MISSING', name: 'MISSING', primary_latitude_decimal_val: String(lat) },
        ],
      });
      const sites = await makeService().searchSuperfund(
        { latitude, longitude, radiusMiles: 5 },
        createMockContext(),
      );
      expect(sites.items.map((s) => s.siteId)).toEqual(['NEAR']);
      expect(urls.every((url) => url.includes('/primary_longitude_decimal_val/'))).toBe(
        Math.abs(latitude) < 89.9,
      );
      if (latitude === 0) {
        expect(urls.some((url) => url.includes('/beginsWith/0/'))).toBe(true);
        expect(urls.some((url) => url.includes('/beginsWith/-0/'))).toBe(true);
      }
    },
  );

  it('retains combined filters and punctuation matching, deduplicating overlapping prefixes', async () => {
    const row = {
      site_id: 'S1',
      name: 'ONE',
      city_name: 'ST. LOUIS',
      fk_ref_state_code: 'MO',
      zip_code: '63101',
      npl_status_code: 'F',
      primary_latitude_decimal_val: '40',
      primary_longitude_decimal_val: '0',
    };
    const urls = stubFakeDmap({
      'sems.envirofacts_site': [row, row, { ...row, site_id: 'VARIANT', city_name: 'STX LOUIS' }],
    });
    const sites = await makeService().searchSuperfund(
      {
        latitude: 39.99,
        longitude: 0,
        radiusMiles: 5,
        city: 'St. Louis',
        state: 'MO',
        zipCode: '63101',
        nplStatus: 'listed',
      },
      createMockContext(),
    );
    expect(sites.items.map((s) => s.siteId)).toEqual(['S1']);
    expect(urls).toHaveLength(4);
    for (const url of urls)
      expect(decodeURIComponent(url)).toContain(
        '/fk_ref_state_code/equals/MO/and/city_name/contains/Louis/and/zip_code/beginsWith/63101/and/npl_status_code/in/F,A/and/primary_latitude_decimal_val/beginsWith/',
      );
  });

  it.each([false, true])(
    'exhausts candidates and discloses only the caller result limit on both surfaces, nearby=%s',
    async (nearby) => {
      const rows = Array.from({ length: 600 }, (_, i) => ({
        site_id: `S${i}`,
        name: `SITE ${i}`,
        primary_latitude_decimal_val: i < 200 ? '9.99' : '10.01',
        primary_longitude_decimal_val: nearby ? '0' : '100',
      }));
      const urls = stubFakeDmap({ 'sems.envirofacts_site': rows });
      initDmapService({} as AppConfig, {} as StorageService);
      const call = await runToolContract(superfundSearchSitesTool, {
        latitude: 9.99,
        longitude: 0,
        radius_miles: 5,
        limit: 2,
      });
      expect(call.isError).toBeFalsy();
      const structured = call.structuredContent as {
        sites: unknown[];
        notice?: string;
        message?: string;
      };
      expect(structured.sites).toHaveLength(nearby ? 2 : 0);
      const text = textOf(call.content);
      if (nearby) {
        expect(structured.notice).toContain('Showing sites 1–2 of 600');
        expect(text).toContain(structured.notice);
      } else {
        expect(structured.notice).toContain(
          'Proximity searches match only sites with usable coordinates.',
        );
        expect(text).toContain('No Superfund sites found.');
        expect(text).toContain('**Total Found:** 0 | **Returned:** 0');
      }
      expect(urls.every((url) => url.includes('/sort/sems.envirofacts_site.site_id:asc/'))).toBe(
        true,
      );
      expect(urls.every((url) => url.includes('/1:500/json'))).toBe(true);
    },
  );

  it('carries uncapped proximity results with coordinate coverage on both surfaces', async () => {
    stubFakeDmap({
      'sems.envirofacts_site': [
        {
          site_id: 'ZERO',
          name: 'ZERO SITE',
          primary_latitude_decimal_val: '0',
          primary_longitude_decimal_val: '0',
        },
      ],
    });
    initDmapService({} as AppConfig, {} as StorageService);
    const call = await runToolContract(superfundSearchSitesTool, {
      latitude: 0,
      longitude: 0,
      radius_miles: 1,
    });
    expect(call.isError).toBeFalsy();
    expect(call.structuredContent).toMatchObject({
      sites: [{ siteId: 'ZERO', latitude: 0, longitude: 0 }],
      totalCount: 1,
    });
    expect(call.structuredContent).toMatchObject({
      notice: expect.stringContaining(
        'Proximity searches match only sites with usable coordinates.',
      ),
    });
    expect(textOf(call.content)).toContain('**Coordinates:** 0, 0');
  });

  it('excludes integer-prefix overfetch at another digit width', async () => {
    stubFakeDmap({
      'sems.envirofacts_site': [
        {
          site_id: 'NEAR',
          name: 'NEAR',
          primary_latitude_decimal_val: '4.51',
          primary_longitude_decimal_val: '0',
        },
        {
          site_id: 'OVERFETCH',
          name: 'OVERFETCH',
          primary_latitude_decimal_val: '45.1',
          primary_longitude_decimal_val: '0',
        },
      ],
    });
    const sites = await makeService().searchSuperfund(
      { latitude: 4.5, longitude: 0, radiusMiles: 5 },
      createMockContext(),
    );
    expect(sites.items.map((site) => site.siteId)).toEqual(['NEAR']);
  });

  it('stops candidate queries when the second request is cancelled', async () => {
    const controller = new AbortController();
    let attempts = 0;
    const urls = stubFakeDmap({ 'sems.envirofacts_site': [] }, (url, signal) => {
      if (++attempts === 2) return abortWhileInFlight(controller)(url, signal);
      return Promise.resolve();
    });
    await expect(
      makeService().searchSuperfund(
        { latitude: 0, longitude: 0, radiusMiles: 500 },
        createMockContext({ signal: controller.signal }),
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(urls).toHaveLength(2);
  });
});

/** Great-circle miles, as an independent check on the service's nearest-first order. */
function milesBetween(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

describe('DmapService Superfund paging', () => {
  afterEach(() => vi.restoreAllMocks());

  /** Seven NJ sites in shuffled upstream order: the sort, not DMAP's row order, fixes each page. */
  const NJ_IDS = ['0200007', '0200002', '0200005', '0200001', '0200006', '0200003', '0200004'];
  const njTable = () => ({
    'sems.envirofacts_site': NJ_IDS.map((site_id) => ({
      site_id,
      name: `SITE ${site_id}`,
      fk_ref_state_code: 'NJ',
    })),
  });
  const SORTED = '/sort/sems.envirofacts_site.site_id:asc';

  it('walks an administrative search in site ID order, each site once, until nextOffset is absent', async () => {
    const urls = stubFakeDmap(njTable());
    const service = makeService();
    const walked: string[] = [];
    const nextOffsets: Array<number | undefined> = [];
    let offset: number | undefined = 0;
    while (offset !== undefined) {
      const page = await service.searchSuperfund(
        { state: 'NJ', offset, limit: 3 },
        createMockContext(),
      );
      expect(page).not.toHaveProperty('totalCount');
      walked.push(...page.items.map((site) => site.siteId));
      nextOffsets.push(page.nextOffset);
      offset = page.nextOffset;
    }
    expect(walked).toEqual(NJ_IDS.toSorted());
    expect(nextOffsets).toEqual([3, 6, undefined]);
    expect(urls).toEqual(
      ['1:4', '4:7', '7:10'].map(
        (range) =>
          `https://data.epa.gov/dmapservice/sems.envirofacts_site/fk_ref_state_code/equals/NJ${SORTED}/${range}/json`,
      ),
    );
  });

  it.each([
    [2, ['0200003', '0200004', '0200005'], 5],
    [6, ['0200007'], undefined],
    [7, [], undefined],
    [50, [], undefined],
  ] as const)(
    'reads offset %s as upstream position, one row past the page',
    async (offset, ids, nextOffset) => {
      const urls = stubFakeDmap(njTable());
      const page = await makeService().searchSuperfund(
        { state: 'NJ', offset, limit: 3 },
        createMockContext(),
      );
      expect(page.items.map((site) => site.siteId)).toEqual(ids);
      expect(page.nextOffset).toBe(nextOffset);
      expect(urls).toHaveLength(1);
      expect(urls[0]).toContain(`${SORTED}/${offset + 1}:${offset + 4}/json`);
    },
  );

  it('continues a punctuated city from the next match, skipping dropped non-matches', async () => {
    const sites = [
      semsSite('0100001', "COEUR D'ALENE"),
      ...['0100002', '0100003', '0100004', '0100005'].map((id) => semsSite(id, 'COEUR LAKE')),
      semsSite('0100006', "COEUR D'ALENE"),
      semsSite('0100007', 'COEUR D ALENE'),
    ].toReversed();
    const urls = stubFakeDmap({ 'sems.envirofacts_site': sites });
    const service = makeService();
    const pages: Array<{ ids: string[]; nextOffset?: number }> = [];
    let offset: number | undefined = 0;
    while (offset !== undefined) {
      const page = await service.searchSuperfund(
        { state: 'ID', city: "Coeur d'Alene", offset, limit: 1 },
        createMockContext(),
      );
      pages.push({
        ids: page.items.map((site) => site.siteId),
        ...(page.nextOffset !== undefined && { nextOffset: page.nextOffset }),
      });
      offset = page.nextOffset;
    }
    expect(pages).toEqual([
      { ids: ['0100001'], nextOffset: 5 },
      { ids: ['0100006'], nextOffset: 6 },
      { ids: ['0100007'] },
    ]);
    expect(urls.map((u) => /\/(\d+:\d+)\/json$/.exec(u)?.[1])).toEqual(['1:100', '6:105', '7:106']);
  });

  /** The Newark 5-mile reference: 203 matches (EPA DMAP capture, 2026-10-24). */
  const newark = { latitude: 40.7357, longitude: -74.1724, radiusMiles: 5 };
  const newarkRows = () =>
    newarkCoordinates.map(
      ([site_id, primary_latitude_decimal_val, primary_longitude_decimal_val]) => ({
        site_id,
        name: site_id,
        primary_latitude_decimal_val,
        primary_longitude_decimal_val,
      }),
    );

  it('pages the Newark proximity match nearest first, with no gap or repeat and a past-end page', async () => {
    stubFakeDmap({ 'sems.envirofacts_site': newarkRows() });
    const service = makeService();
    const pages = [];
    for (const offset of [0, 100, 200, 300]) {
      pages.push(
        await service.searchSuperfund({ ...newark, offset, limit: 100 }, createMockContext()),
      );
    }
    expect(pages.map((page) => page.items.length)).toEqual([100, 100, 3, 0]);
    expect(pages.map((page) => page.nextOffset)).toEqual([100, 200, undefined, undefined]);
    expect(pages.map((page) => page.totalCount)).toEqual([203, 203, 203, 203]);
    const joined = pages.flatMap((page) => page.items);
    expect(joined[0]?.siteId).toBe('0202764');
    expect(new Set(joined.map((site) => site.siteId)).size).toBe(203);
    const miles = joined.map((site) =>
      milesBetween(newark.latitude, newark.longitude, site.latitude!, site.longitude!),
    );
    expect(miles.every((distance, i) => i === 0 || distance >= miles[i - 1]!)).toBe(true);
    expect(miles.every((distance) => distance <= 5)).toBe(true);
  });

  it('slices every Newark page from one nearest-first ranking with a site ID tiebreak', async () => {
    stubFakeDmap({ 'sems.envirofacts_site': newarkRows() });
    const service = makeService();
    const ranked = newarkRows()
      .map((row) => ({
        siteId: String(row.site_id),
        miles: milesBetween(
          newark.latitude,
          newark.longitude,
          Number(row.primary_latitude_decimal_val),
          Number(row.primary_longitude_decimal_val),
        ),
      }))
      .filter(({ miles }) => miles <= newark.radiusMiles)
      .toSorted((a, b) => a.miles - b.miles || a.siteId.localeCompare(b.siteId))
      .map(({ siteId }) => siteId);
    for (const [offset, limit] of [
      [0, 25],
      [25, 25],
      [175, 25],
      [200, 25],
      [225, 25],
    ] as const) {
      const page = await service.searchSuperfund({ ...newark, offset, limit }, createMockContext());
      expect(page.items.map((site) => site.siteId)).toEqual(ranked.slice(offset, offset + limit));
      expect(page.nextOffset).toBe(offset + limit < 203 ? offset + limit : undefined);
    }
  });

  it('breaks a distance tie by site ID across a page boundary', async () => {
    const at = { primary_latitude_decimal_val: '40.7357', primary_longitude_decimal_val: '-74.17' };
    stubFakeDmap({
      'sems.envirofacts_site': [
        { site_id: 'B2', name: 'B2', ...at },
        { site_id: 'A1', name: 'A1', ...at },
      ],
    });
    const service = makeService();
    const first = await service.searchSuperfund({ ...newark, limit: 1 }, createMockContext());
    const second = await service.searchSuperfund(
      { ...newark, offset: 1, limit: 1 },
      createMockContext(),
    );
    expect(first).toMatchObject({ items: [{ siteId: 'A1' }], nextOffset: 1, totalCount: 2 });
    expect(second).toMatchObject({ items: [{ siteId: 'B2' }], totalCount: 2 });
    expect(second).not.toHaveProperty('nextOffset');
  });

  it('epa_superfund_search_sites carries paging, the query echo, and the guidance on both surfaces', async () => {
    stubFakeDmap(njTable());
    initDmapService({} as AppConfig, {} as StorageService);
    const call = await runToolContract(superfundSearchSitesTool, {
      state: 'nj',
      offset: 3,
      limit: 3,
      exclude_archived: false,
    });
    expect(call.isError).toBeFalsy();
    const guidance = 'More records follow; call again with offset 6 to continue.';
    expect(call.structuredContent).toMatchObject({
      sites: [{ siteId: '0200004' }, { siteId: '0200005' }, { siteId: '0200006' }],
      effectiveQuery: 'state=NJ',
      nextOffset: 6,
      guidance,
    });
    expect(call.structuredContent).not.toHaveProperty('totalCount');
    const text = textOf(call.content);
    expect(text).toContain('**Returned:** 3');
    expect(text).toContain('Query: `state=NJ`');
    expect(text).toContain('**Next offset:** 6');
    expect(text).toContain(guidance);
  });

  it('epa_superfund_search_sites reports the proximity match count and page on both surfaces', async () => {
    stubFakeDmap({ 'sems.envirofacts_site': newarkRows() });
    initDmapService({} as AppConfig, {} as StorageService);
    const call = await runToolContract(superfundSearchSitesTool, {
      latitude: 40.7357,
      longitude: -74.1724,
      radius_miles: 5,
      limit: 3,
    });
    expect(call.isError).toBeFalsy();
    const structured = call.structuredContent as {
      sites: unknown[];
      totalCount?: number;
      notice?: string;
      nextOffset?: number;
      effectiveQuery?: string;
    };
    expect(structured.sites).toHaveLength(3);
    expect(structured.totalCount).toBe(203);
    expect(structured.nextOffset).toBe(3);
    expect(structured.notice).toContain(
      'Showing sites 1–3 of 203 matching Superfund sites within the radius, nearest first.',
    );
    expect(structured.effectiveQuery).toBe(
      'latitude=40.7357; longitude=-74.1724; radius_miles=5, nearest first',
    );
    const text = textOf(call.content);
    expect(text).toContain('**Total Found:** 203 | **Returned:** 3');
    expect(text).toContain('Showing sites 1–3 of 203');
    expect(text).toContain('**Next offset:** 3');
  });
});

describe('DmapService Superfund name filter', () => {
  afterEach(() => vi.restoreAllMocks());

  /**
   * The seven sems.envirofacts_site rows whose name contains HANFORD (live 2026-11-15: three CA,
   * four WA), beside a WA site near them without it and a CA site in the city of Hanford.
   */
  const site = (site_id: string, name: string, state: string, lat: number, lng: number) => ({
    site_id,
    name,
    fk_ref_state_code: state,
    primary_latitude_decimal_val: String(lat),
    primary_longitude_decimal_val: String(lng),
  });
  const HANFORD_WA = ['1001105', '1001111', '1001114', '1001118'];
  const HANFORD_CA = ['0902246', '0903131', '0903508'];
  const tables = () => ({
    'sems.envirofacts_site': [
      site('1001118', 'HANFORD 1100-AREA (USDOE)', 'WA', 46.29, -119.27),
      site('0902246', 'OLD HANFORD CITY DUMP', 'CA', 36.33, -119.65),
      site('1001105', 'HANFORD 200-AREA (USDOE)', 'WA', 46.55, -119.6),
      site('1002020', 'LOWER DUWAMISH WATERWAY', 'WA', 47.53, -122.32),
      site('0903508', 'PG&E GAS PLANT HANFORD', 'CA', 36.33, -119.64),
      site('1001114', 'HANFORD 100-AREA (USDOE)', 'WA', 46.65, -119.49),
      site('1000990', 'RICHLAND LANDFILL', 'WA', 46.3, -119.3),
      site('0903131', 'HANFORD FOUNDRY CO', 'CA', 36.32, -119.65),
      { ...site('0900001', 'KINGS COUNTY LANDFILL', 'CA', 36.3, -119.6), city_name: 'HANFORD' },
      site('1001111', 'HANFORD 300-AREA (USDOE)', 'WA', 46.37, -119.28),
    ],
  });

  it.each(['HANFORD', 'hanford', 'Hanford'])(
    'keeps the four WA Hanford sites for name %s within WA, in site ID order',
    async (name) => {
      const urls = stubFakeDmap(tables());
      const page = await makeService().searchSuperfund({ state: 'WA', name }, createMockContext());
      expect(page.items.map((s) => s.siteId)).toEqual(HANFORD_WA);
      expect(page).not.toHaveProperty('nextOffset');
      expect(urls).toEqual([
        `https://data.epa.gov/dmapservice/sems.envirofacts_site/fk_ref_state_code/equals/WA/and/name/contains/${name}/sort/sems.envirofacts_site.site_id:asc/1:26/json`,
      ]);
    },
  );

  it('scopes a search on name alone: all seven Hanford sites, none matched only by city', async () => {
    const urls = stubFakeDmap(tables());
    const page = await makeService().searchSuperfund({ name: 'HANFORD' }, createMockContext());
    expect(page.items.map((s) => s.siteId)).toEqual([...HANFORD_CA, ...HANFORD_WA]);
    expect(page.items.every((s) => !('distanceMiles' in s))).toBe(true);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain('/sems.envirofacts_site/name/contains/HANFORD/sort/');
  });

  it('pages a name-only match by site ID position, to a past-end page', async () => {
    stubFakeDmap(tables());
    const service = makeService();
    const first = await service.searchSuperfund({ name: 'hanford', limit: 4 }, createMockContext());
    const second = await service.searchSuperfund(
      { name: 'hanford', offset: 4, limit: 4 },
      createMockContext(),
    );
    const past = await service.searchSuperfund(
      { name: 'hanford', offset: 7, limit: 4 },
      createMockContext(),
    );
    expect(first).toMatchObject({ nextOffset: 4 });
    expect([...first.items, ...second.items].map((s) => s.siteId)).toEqual([
      ...HANFORD_CA,
      ...HANFORD_WA,
    ]);
    expect(second).not.toHaveProperty('nextOffset');
    expect(past).toEqual({ items: [] });
  });

  it('keeps only names containing a punctuated name as written, through the wildcard pass', async () => {
    const urls = stubFakeDmap({
      'sems.envirofacts_site': [
        site('0903508', 'PG&E GAS PLANT HANFORD', 'CA', 36.33, -119.64),
        site('0900002', 'PG E SUBSTATION', 'CA', 37.8, -122.3),
        site('0900003', 'PGXE YARD', 'CA', 37.8, -122.3),
        site('0900004', 'PG&E EMERYVILLE', 'CA', 37.83, -122.29),
      ],
    });
    const ctx = createMockContext();
    const page = await makeService().searchSuperfund({ state: 'CA', name: 'pg&e' }, ctx);
    expect(page.items.map((s) => s.siteId)).toEqual(['0900004', '0903508']);
    expect(decodeURIComponent(urls[0]!)).toContain('/name/contains/pg_e/');
    expect(urls[0]).toMatch(/\/1:100\/json$/);
  });

  it('filters the ranked proximity match by name, so pages, totals, and distances come from it', async () => {
    stubFakeDmap(tables());
    const service = makeService();
    const point = { latitude: 46.5, longitude: -119.4, radiusMiles: 50 };
    const first = await service.searchSuperfund(
      { ...point, name: 'HANFORD', limit: 2 },
      createMockContext(),
    );
    const second = await service.searchSuperfund(
      { ...point, name: 'HANFORD', offset: 2, limit: 2 },
      createMockContext(),
    );
    const all = await service.searchSuperfund({ ...point, limit: 25 }, createMockContext());
    const byDistance = [...first.items, ...second.items];
    expect(first).toMatchObject({ totalCount: 4, nextOffset: 2 });
    expect(second).toMatchObject({ totalCount: 4 });
    expect(second).not.toHaveProperty('nextOffset');
    expect(byDistance.map((s) => s.siteId).toSorted()).toEqual(HANFORD_WA);
    expect(all.totalCount).toBe(5);
    expect(all.items.map((s) => s.siteId)).toContain('1000990');
    for (const s of byDistance) {
      expect(s.distanceMiles).toBeCloseTo(
        milesBetween(point.latitude, point.longitude, s.latitude!, s.longitude!),
        10,
      );
    }
    const miles = byDistance.map((s) => s.distanceMiles!);
    expect(miles.every((d, i) => i === 0 || d >= miles[i - 1]!)).toBe(true);
  });
});

describe('DmapService Superfund proximity distanceMiles', () => {
  afterEach(() => vi.restoreAllMocks());

  const newark = { latitude: 40.7357, longitude: -74.1724, radiusMiles: 5 };

  it('carries the unrounded ranking distance on every row of a walk, non-decreasing to the last page', async () => {
    stubFakeDmap({
      'sems.envirofacts_site': newarkCoordinates.map(
        ([site_id, primary_latitude_decimal_val, primary_longitude_decimal_val]) => ({
          site_id,
          name: site_id,
          primary_latitude_decimal_val,
          primary_longitude_decimal_val,
        }),
      ),
    });
    const service = makeService();
    const rows = [];
    for (const offset of [0, 100, 200]) {
      const page = await service.searchSuperfund(
        { ...newark, offset, limit: 100 },
        createMockContext(),
      );
      rows.push(...page.items);
    }
    expect(rows).toHaveLength(203);
    for (const row of rows) {
      expect(row.distanceMiles).toBeCloseTo(
        milesBetween(newark.latitude, newark.longitude, row.latitude!, row.longitude!),
        10,
      );
      expect(row.distanceMiles).toBeLessThanOrEqual(5);
    }
    const miles = rows.map((row) => row.distanceMiles!);
    expect(miles.every((d, i) => i === 0 || d >= miles[i - 1]!)).toBe(true);
    // Unrounded: some distance carries more than two decimals.
    expect(miles.some((d) => Math.round(d * 100) / 100 !== d)).toBe(true);
  });

  it('epa_superfund_search_sites reports it to two decimals on both surfaces, last page included', async () => {
    stubFakeDmap({
      'sems.envirofacts_site': [
        {
          site_id: '0200001',
          name: 'NEAR',
          primary_latitude_decimal_val: '40.7357',
          primary_longitude_decimal_val: '-74.16',
        },
        {
          site_id: '0200002',
          name: 'FAR',
          primary_latitude_decimal_val: '40.76',
          primary_longitude_decimal_val: '-74.1724',
        },
      ],
    });
    initDmapService({} as AppConfig, {} as StorageService);
    const call = await runToolContract(superfundSearchSitesTool, {
      latitude: newark.latitude,
      longitude: newark.longitude,
      radius_miles: 5,
      offset: 1,
    });
    expect(call.isError).toBeFalsy();
    const far = milesBetween(newark.latitude, newark.longitude, 40.76, -74.1724);
    const rounded = Math.round(far * 100) / 100;
    expect(call.structuredContent).toMatchObject({
      sites: [{ siteId: '0200002', distanceMiles: rounded }],
      totalCount: 2,
    });
    expect(textOf(call.content)).toContain(`**Distance:** ${rounded} mi`);
  });
});

describe('DmapService facility TRI cap and order', () => {
  afterEach(() => vi.restoreAllMocks());

  /** A facility ID the tool's 15-character facility_id pattern accepts. */
  const TOOL_FAC = 'FACILITY0000001';

  const forms = (facilityId = 'FAC') => [
    triForm('A', facilityId, '1,3-Butadiene', 1987),
    ...Array.from({ length: 500 }, (_, i) =>
      triForm(`D${String(500 - i).padStart(3, '0')}`, facilityId, '1,3-Butadiene', 2024, {
        ...(i === 0 && { air_total_release: 12, stack_release_na: '0', total_on_site_release: 12 }),
      }),
    ),
  ];

  it('sorts an explicit-year request by submission number and reads per-medium breakdown in 1 request', async () => {
    const urls = stubFakeDmap({ 'tri.tri_form_r_ez': forms() });
    const page = await makeService().getTriReleases(
      { facilityId: 'FAC', year: 2024, limit: 500 },
      createMockContext(),
    );
    // Exactly 500 filings that year: the full page, and nothing follows it.
    expect(page.items).toHaveLength(500);
    expect(page).not.toHaveProperty('nextOffset');
    expect(page.items.at(-1)).toMatchObject({
      reportingYear: 2024,
      releasesToAirInLbs: 12,
      totalOnSiteReleasesInLbs: 12,
    });
    expect(urls).toEqual([
      `https://data.epa.gov/dmapservice/tri.tri_form_r_ez/tri_facility_id/equals/FAC/and/reporting_year/equals/2024${NEWEST_FIRST_SORT}/1:501/json`,
    ]);
  });

  it('sorts capped all-years filings newest-first with a submission tiebreak in 1 request', async () => {
    const urls = stubFakeDmap({ 'tri.tri_form_r_ez': forms() });
    const { items: releases } = await makeService().getTriReleases(
      { facilityId: 'FAC', chemicalName: '1,3-Butadiene', limit: 500 },
      createMockContext(),
    );
    expect(releases).toHaveLength(500);
    expect(releases.every((r) => r.reportingYear === 2024)).toBe(true);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain(`${NEWEST_FIRST_SORT}/1:501/json`);
    const { items: oldYear } = await makeService().getTriReleases(
      { facilityId: 'FAC', year: 1987 },
      createMockContext(),
    );
    expect(oldYear).toHaveLength(1);
    expect(oldYear[0]?.reportingYear).toBe(1987);
  });

  it.each([
    // 501 filings across all years: one follows the 500-filing page.
    [undefined, 500],
    // Exactly 500 in 2024: the page is full and nothing follows.
    [2024, undefined],
  ])(
    'discloses a capped lookup only when more filings follow, on both surfaces, year=%s',
    async (year, nextOffset) => {
      stubFakeDmap({ 'tri.tri_form_r_ez': forms(TOOL_FAC) });
      initDmapService({} as AppConfig, {} as StorageService);
      const original = DmapService.prototype.getTriReleases;
      vi.spyOn(DmapService.prototype, 'getTriReleases').mockImplementation(function (
        this: DmapService,
        params,
        ctx,
      ) {
        ctx.enrich.notice('Existing punctuation-scan notice.');
        return original.call(this, params, ctx);
      });
      const call = await runToolContract(triGetFacilityReleasesTool, {
        facility_id: TOOL_FAC,
        limit: 500,
        ...(year !== undefined && { year }),
      });
      expect(call.isError).toBeFalsy();
      const structured = call.structuredContent as { releases: unknown[]; guidance?: string };
      expect(structured.releases).toHaveLength(500);
      expect(structured).toMatchObject({ notice: 'Existing punctuation-scan notice.' });
      const text = textOf(call.content);
      expect(text).toContain('Existing punctuation-scan notice.');
      if (nextOffset === undefined) {
        for (const key of ['nextOffset', 'truncated', 'shown', 'cap', 'guidance'])
          expect(structured).not.toHaveProperty(key);
        return;
      }
      expect(structured).toMatchObject({
        nextOffset,
        truncated: true,
        shown: 500,
        cap: 500,
        guidance: `More records follow; call again with offset ${nextOffset} to continue.`,
      });
      expect(structured.guidance?.toLowerCase()).not.toContain('raise');
      expect(text).toContain(structured.guidance);
      expect(text).toContain(`**Next offset:** ${nextOffset}`);
      expect(text).toContain('**truncated:** true');
      expect(text).toContain('**shown:** 500');
      expect(text).toContain('**cap:** 500');
    },
  );

  it('omits cap fields on an untruncated page and retains a successful empty result', async () => {
    stubFakeDmap({ 'tri.tri_form_r_ez': [] });
    initDmapService({} as AppConfig, {} as StorageService);
    const call = await runToolContract(triGetFacilityReleasesTool, { facility_id: TOOL_FAC });
    expect(call.isError).toBeFalsy();
    expect(call.structuredContent).toMatchObject({ releases: [], facilityId: TOOL_FAC });
    for (const key of ['truncated', 'shown', 'cap', 'guidance'])
      expect(call.structuredContent).not.toHaveProperty(key);
    expect(textOf(call.content)).toContain('No TRI releases found');
  });

  it.each([0, 2])(
    'sorts later exact-text pages and stops at exhaustion with %s matches',
    async (count) => {
      // One more than the 501-row page, so the exact matches always sit on a later page.
      const nearVariants = Array.from({ length: 501 }, (_, i) =>
        triForm(`V${i}`, 'FAC', '1X3-Butadiene', 2024),
      );
      const exact = Array.from({ length: count }, (_, i) =>
        triForm(`E${i}`, 'FAC', '1,3-Butadiene', 2023),
      );
      const urls = stubFakeDmap({
        'tri.tri_form_r_ez': [...nearVariants, ...exact],
      });
      const ctx = createMockContext();
      const { items: releases } = await makeService().getTriReleases(
        { facilityId: 'FAC', chemicalName: '1,3-Butadiene', limit: 500 },
        ctx,
      );
      expect(releases).toHaveLength(count);
      expect(
        releases.every((r) => r.reportingYear === 2023 && r.chemicalName === '1,3-Butadiene'),
      ).toBe(true);
      const pages = urls.filter((url) => url.includes('/tri.tri_form_r_ez/'));
      // A 500-filing page reads 501 rows a page, so one extra match proves more follow.
      expect(pages).toHaveLength(2);
      expect(pages[0]).toContain(`${NEWEST_FIRST_SORT}/1:501/json`);
      expect(pages[1]).toContain(`${NEWEST_FIRST_SORT}/502:1002/json`);
      expect(getEnrichment(ctx)).toEqual({});
    },
  );
});

describe('DmapService.getTriReleases per-medium breakdown', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads all 4 media and EPA totals from one tri.tri_form_r_ez request', async () => {
    const urls = stubDmapFetch([
      {
        match: '/tri.tri_form_r_ez/',
        rows: [
          {
            doc_ctrl_num: 'D1',
            tri_facility_id: 'FAC1',
            cas_chem_name: 'BENZENE',
            reporting_year: '2020',
            form_type_ind: 'L',
            one_time_release_qty: 0,
            one_time_release_qty_na: '0',
            air_total_release: 220,
            fugitive_release_na: '0',
            stack_release_na: '0',
            water_total_release: 50,
            water_release_na_1: '0',
            land_total_release: 235,
            rcra_c_release_na: '0',
            oth_disp_release_na: '0',
            uninj_i_tot_rel: 200,
            uninj_iiv_tot_rel: 0,
            uninj_8795_tot_rel: 0,
            uninj_i_release_na: '0',
            total_on_site_release: 505,
            total_off_site_release: 15,
            total_on_off_site_release: 520,
          },
        ],
      },
    ]);

    const { items: releases } = await makeService().getTriReleases(
      { facilityId: 'FAC1' },
      createMockContext(),
    );

    expect(releases).toHaveLength(1);
    const r = releases[0]!;
    expect(r.releasesToAirInLbs).toBe(220);
    expect(r.releasesToWaterInLbs).toBe(50);
    // land_total_release (235) minus uninj (200) = 35
    expect(r.releasesToLandInLbs).toBe(35);
    expect(r.releasesToUndergroundInjectionInLbs).toBe(200);
    expect(r.oneTimeReleaseInLbs).toBe(0);
    expect(r.totalOnSiteReleasesInLbs).toBe(505);
    expect(r.offSiteReleasesInLbs).toBe(15);
    expect(r.totalReleasesInLbs).toBe(520);
    expect(urls).toEqual([
      `https://data.epa.gov/dmapservice/tri.tri_form_r_ez/tri_facility_id/equals/FAC1${NEWEST_FIRST_SORT}/1:26/json`,
    ]);
  });

  it('preserves sparsity — media with all *_release_na="1"/null and 0 total are omitted', async () => {
    stubDmapFetch([
      {
        match: '/tri.tri_form_r_ez/',
        rows: [
          {
            doc_ctrl_num: 'D3',
            tri_facility_id: 'FAC2',
            cas_chem_name: 'LEAD',
            reporting_year: '2019',
            form_type_ind: 'L',
            air_total_release: 75,
            fugitive_release_na: '0',
            stack_release_na: '1',
            water_total_release: 0,
            water_release_na_1: '1',
            land_total_release: 8,
            sub_surf_imp_release_na: '0',
            rcra_c_release_na: '1',
            uninj_i_tot_rel: 0,
            uninj_i_release_na: '1',
            uninj_iiv_release_na: '1',
            total_on_site_release: 83,
            total_off_site_release: 0,
            total_on_off_site_release: 83,
          },
        ],
      },
    ]);

    const { items: releases } = await makeService().getTriReleases(
      { facilityId: 'FAC2' },
      createMockContext(),
    );

    expect(releases).toEqual([
      {
        facilityId: 'FAC2',
        chemicalName: 'LEAD',
        reportingYear: 2019,
        releasesToAirInLbs: 75,
        releasesToLandInLbs: 8,
        totalOnSiteReleasesInLbs: 83,
        offSiteReleasesInLbs: 0,
        totalReleasesInLbs: 83,
      },
    ]);
  });

  it('rounds computed uninj and land differences so binary-float noise or -0 never reaches output', async () => {
    stubDmapFetch([
      {
        match: '/tri.tri_form_r_ez/',
        rows: [
          {
            doc_ctrl_num: 'D4',
            tri_facility_id: 'FAC3',
            cas_chem_name: 'MERCURY',
            reporting_year: '2023',
            form_type_ind: 'L',
            air_total_release: 0.000908,
            fugitive_release_na: '0',
            water_total_release: 12345.678,
            water_release_na_1: '0',
            // 0.3 - (0.1 + 0.2) = -5.55e-17 in IEEE 754; must clamp to +0 (not negative or -0).
            land_total_release: 0.3,
            oth_disp_release_na: '0',
            uninj_i_tot_rel: 0.1,
            uninj_iiv_tot_rel: 0.2,
            uninj_8795_tot_rel: 0,
            uninj_i_release_na: '0',
            uninj_iiv_release_na: '0',
            total_on_site_release: 12345.978908,
            total_off_site_release: 0,
            total_on_off_site_release: 12345.978908,
          },
        ],
      },
    ]);

    const {
      items: [r],
    } = await makeService().getTriReleases({ facilityId: 'FAC3' }, createMockContext());

    expect(r!.releasesToAirInLbs).toBe(0.000908);
    expect(r!.releasesToWaterInLbs).toBe(12345.678);
    expect(r!.releasesToUndergroundInjectionInLbs).toBe(0.3);
    expect(Object.is(r!.releasesToLandInLbs, 0)).toBe(true);
  });

  it('reads Rockport 2022 barium totals and per-medium breakdown from tri.tri_form_r_ez', async () => {
    stubDmapFetch([
      {
        match: '/tri.tri_form_r_ez/',
        rows: [ROCKPORT_BARIUM_FORM],
      },
    ]);

    const {
      items: [barium],
    } = await makeService().getTriReleases(
      { facilityId: ROCKPORT_BARIUM_FORM.tri_facility_id, year: 2022 },
      createMockContext(),
    );

    expect(barium).toEqual({
      facilityId: '47635RCKPR2791N',
      chemicalName: ROCKPORT_BARIUM_FORM.cas_chem_name,
      chemicalId: 'N040',
      reportingYear: 2022,
      releasesToAirInLbs: 552,
      releasesToWaterInLbs: 1100,
      releasesToLandInLbs: 955005,
      totalOnSiteReleasesInLbs: 956657,
      offSiteReleasesInLbs: 0,
      totalReleasesInLbs: 956657,
    });
  });
});

/** Rockport Plant (IN) 2022 barium compounds tri.tri_form_r_ez row. */
const ROCKPORT_BARIUM_FORM = {
  doc_ctrl_num: '1322221158328',
  tri_facility_id: '47635RCKPR2791N',
  facility_name: 'ROCKPORT PLANT',
  state_abbr: 'IN',
  county_name: 'SPENCER',
  tri_chem_id: 'N040',
  cas_chem_name: 'Barium compounds (except for barium sulfate (CAS No. 7727-43-7))',
  reporting_year: '2022',
  form_type_ind: 'L',
  one_time_release_qty: null,
  one_time_release_qty_na: '1',
  air_total_release: 552,
  fugitive_release_na: '0',
  stack_release_na: '0',
  water_total_release: 1100,
  water_release_na_1: '0',
  land_total_release: 955005,
  oth_landf_release_na: '0',
  oth_surf_imp_release_na: '0',
  oth_disp_release_na: '0',
  rcra_c_release_na: '1',
  land_trea_release_na: '1',
  sub_surf_imp_release_na: '1',
  uninj_i_tot_rel: 0,
  uninj_iiv_tot_rel: 0,
  uninj_8795_tot_rel: 0,
  uninj_i_release_na: '1',
  uninj_iiv_release_na: '1',
  total_on_site_release: 956657,
  total_off_site_release: 0,
  total_on_off_site_release: 956657,
};

/**
 * Facility 96020CLLNS500MA, reporting year 2022, in tri.tri_form_r_ez shape. N150 (dioxin and
 * dioxin-like compounds) reports in grams; N420 (lead compounds) in pounds.
 */
const DIOXIN_FACILITY_FORMS = [
  {
    doc_ctrl_num: '1322220762153',
    tri_facility_id: '96020CLLNS500MA',
    facility_name: 'COLLINS PINE CO',
    state_abbr: 'CA',
    county_name: 'PLUMAS',
    tri_chem_id: 'N420',
    cas_chem_name: 'Lead compounds',
    reporting_year: 2022,
    form_type_ind: 'L',
    one_time_release_qty: null,
    one_time_release_qty_na: '1',
    air_total_release: 2.21,
    stack_release_na: '0',
    water_total_release: 0,
    water_release_na_1: '1',
    land_total_release: 26.3,
    land_trea_release_na: '0',
    uninj_i_tot_rel: 0,
    uninj_iiv_tot_rel: 0,
    uninj_8795_tot_rel: 0,
    uninj_i_release_na: '1',
    total_on_site_release: 28.51,
    total_off_site_release: 0,
    total_on_off_site_release: 28.51,
  },
  {
    doc_ctrl_num: '1322220762367',
    tri_facility_id: '96020CLLNS500MA',
    facility_name: 'COLLINS PINE CO',
    state_abbr: 'CA',
    county_name: 'PLUMAS',
    tri_chem_id: 'N150',
    cas_chem_name: 'Dioxin and dioxin-like compounds',
    reporting_year: 2022,
    form_type_ind: 'L',
    one_time_release_qty: 2,
    one_time_release_qty_na: '0',
    air_total_release: 0.073914,
    stack_release_na: '0',
    water_total_release: 0,
    water_release_na_1: '1',
    land_total_release: 0.0005809,
    land_trea_release_na: '0',
    uninj_i_tot_rel: 0,
    uninj_iiv_tot_rel: 0,
    uninj_8795_tot_rel: 0,
    uninj_i_release_na: '1',
    total_on_site_release: 0.0744949,
    total_off_site_release: 0.5,
    total_on_off_site_release: 0.5744949,
  },
];

describe('DmapService TRI dioxin quantities (reported in grams)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('getTriReleases converts an N150 form (totals, media, one-time) from grams to pounds and marks the unit', async () => {
    stubDmapFetch([{ match: '/tri.tri_form_r_ez/', rows: DIOXIN_FACILITY_FORMS }]);

    const {
      items: [lead, dioxin],
    } = await makeService().getTriReleases(
      { facilityId: '96020CLLNS500MA', year: 2022 },
      createMockContext(),
    );

    // 1 lb = 453.59237 g, rounded to 12 significant digits.
    expect(dioxin).toEqual({
      facilityId: '96020CLLNS500MA',
      chemicalName: 'Dioxin and dioxin-like compounds',
      chemicalId: 'N150',
      reportingYear: 2022,
      reportedUnit: 'grams',
      oneTimeReleaseInLbs: 0.0044092452437,
      releasesToAirInLbs: 0.000162952476471,
      releasesToLandInLbs: 1.28066528103e-6,
      totalOnSiteReleasesInLbs: 0.000164233141752,
      offSiteReleasesInLbs: 0.00110231131092,
      totalReleasesInLbs: 0.00126654445268,
    });
    // Pound-reported chemicals pass through unconverted and unmarked.
    expect(lead).toEqual({
      facilityId: '96020CLLNS500MA',
      chemicalName: 'Lead compounds',
      chemicalId: 'N420',
      reportingYear: 2022,
      releasesToAirInLbs: 2.21,
      releasesToLandInLbs: 26.3,
      totalOnSiteReleasesInLbs: 28.51,
      offSiteReleasesInLbs: 0,
      totalReleasesInLbs: 28.51,
    });
  });

  it('marks a sparse N150 form with no quantities without fabricating any', async () => {
    stubDmapFetch([
      {
        match: '/tri.tri_form_r_ez/',
        rows: [
          {
            doc_ctrl_num: '1322220762367',
            tri_facility_id: '96020CLLNS500MA',
            tri_chem_id: 'N150',
            cas_chem_name: 'Dioxin and dioxin-like compounds',
            reporting_year: 2022,
            form_type_ind: 'L',
          },
        ],
      },
    ]);

    const {
      items: [dioxin],
    } = await makeService().getTriReleases({ facilityId: '96020CLLNS500MA' }, createMockContext());

    expect(dioxin).toEqual({
      facilityId: '96020CLLNS500MA',
      chemicalName: 'Dioxin and dioxin-like compounds',
      chemicalId: 'N150',
      reportingYear: 2022,
      reportedUnit: 'grams',
    });
  });

  it('searchTriReleases converts N150 records with and without the breakdown in 1 request each', async () => {
    const tables = { 'tri.tri_form_r_ez': DIOXIN_FACILITY_FORMS };

    const urlsWith = stubFakeDmap(tables);
    const { items: withBreakdown } = await makeService().searchTriReleases(
      { state: 'CA', county: 'PLUMAS', year: 2022, limit: 5, includeReleaseBreakdown: true },
      createMockContext(),
    );
    vi.restoreAllMocks();
    const urlsWithout = stubFakeDmap(tables);
    const { items: withoutBreakdown } = await makeService().searchTriReleases(
      { state: 'CA', county: 'PLUMAS', year: 2022, limit: 5 },
      createMockContext(),
    );

    expect(urlsWith).toHaveLength(1);
    expect(urlsWithout).toHaveLength(1);
    expect(withBreakdown[1]).toMatchObject({
      reportedUnit: 'grams',
      oneTimeReleaseInLbs: 0.0044092452437,
      releasesToAirInLbs: 0.000162952476471,
      releasesToLandInLbs: 1.28066528103e-6,
      totalOnSiteReleasesInLbs: 0.000164233141752,
      offSiteReleasesInLbs: 0.00110231131092,
      totalReleasesInLbs: 0.00126654445268,
    });
    expect(withBreakdown[0]).toMatchObject({
      releasesToAirInLbs: 2.21,
      releasesToLandInLbs: 26.3,
      totalOnSiteReleasesInLbs: 28.51,
    });
    expect(withBreakdown[0]).not.toHaveProperty('reportedUnit');
    expect(withoutBreakdown[1]).toEqual({
      facilityId: '96020CLLNS500MA',
      facilityName: 'COLLINS PINE CO',
      countyName: 'PLUMAS',
      chemicalName: 'Dioxin and dioxin-like compounds',
      chemicalId: 'N150',
      reportingYear: 2022,
      reportedUnit: 'grams',
      oneTimeReleaseInLbs: 0.0044092452437,
      totalOnSiteReleasesInLbs: 0.000164233141752,
      offSiteReleasesInLbs: 0.00110231131092,
      totalReleasesInLbs: 0.00126654445268,
    });
  });
});

describe('DmapService.searchTriReleases per-medium breakdown', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns totals by default and adds per-medium fields from the same row when breakdown is enabled', async () => {
    const urls = stubFakeDmap({
      'tri.tri_form_r_ez': [
        {
          doc_ctrl_num: '1322220659559',
          tri_facility_id: '97321RCNPC3009S',
          facility_name: 'FACILITY A',
          state_abbr: 'OR',
          county_name: 'LINN',
          cas_chem_name: 'Lead compounds',
          reporting_year: '2022',
          form_type_ind: 'L',
          one_time_release_qty: 4,
          one_time_release_qty_na: '0',
          air_total_release: 22.123,
          stack_release_na: '0',
          fugitive_release_na: '0',
          fugitive_release_range_code: '1',
          water_total_release: 0,
          water_release_na_1: '1',
          land_total_release: 0,
          oth_disp_release_na: '1',
          uninj_i_tot_rel: 0,
          uninj_i_release_na: '1',
          total_on_site_release: 22.123,
          total_off_site_release: 0,
          total_on_off_site_release: 22.123,
        },
        {
          doc_ctrl_num: '1322220789794',
          tri_facility_id: '97321RCNPC3009S',
          facility_name: 'FACILITY A',
          state_abbr: 'OR',
          county_name: 'LINN',
          cas_chem_name: 'Zinc compounds',
          reporting_year: '2022',
          form_type_ind: 'L',
          air_total_release: 0,
          fugitive_release_na: '1',
          stack_release_na: '1',
          water_total_release: 0,
          water_release_na_1: '1',
          land_total_release: 0,
          rcra_c_release_na: '1',
          total_on_site_release: 0,
          total_off_site_release: 100,
          total_on_off_site_release: 100,
        },
        {
          doc_ctrl_num: '1322221249042',
          tri_facility_id: '97487MRCDS2500W',
          facility_name: 'FACILITY B',
          state_abbr: 'OR',
          county_name: 'DOUGLAS',
          cas_chem_name: 'Methanol',
          reporting_year: '2022',
          form_type_ind: 'L',
          air_total_release: 0,
          fugitive_release_na: '0',
          stack_release_na: '0',
          water_total_release: 0,
          water_release_na_1: '1',
          land_total_release: 0,
          rcra_c_release_na: '1',
          total_on_site_release: 0,
          total_off_site_release: 0,
          total_on_off_site_release: 0,
        },
      ],
    });

    const { items: releases } = await makeService().searchTriReleases(
      { state: 'OR', year: 2022, limit: 10, includeReleaseBreakdown: true },
      createMockContext(),
    );

    expect(urls).toHaveLength(1);
    expect(releases).toEqual([
      {
        facilityId: '97321RCNPC3009S',
        facilityName: 'FACILITY A',
        countyName: 'LINN',
        chemicalName: 'Lead compounds',
        reportingYear: 2022,
        oneTimeReleaseInLbs: 4,
        releasesToAirInLbs: 22.123,
        totalOnSiteReleasesInLbs: 22.123,
        offSiteReleasesInLbs: 0,
        totalReleasesInLbs: 22.123,
        includesRangeEstimate: true,
      },
      // Every medium N/A — none of the four medium fields, while off-site total still surfaces.
      {
        facilityId: '97321RCNPC3009S',
        facilityName: 'FACILITY A',
        countyName: 'LINN',
        chemicalName: 'Zinc compounds',
        reportingYear: 2022,
        totalOnSiteReleasesInLbs: 0,
        offSiteReleasesInLbs: 100,
        totalReleasesInLbs: 100,
      },
      // Reported hard air zeros stay zeros; N/A water & land stay omitted.
      {
        facilityId: '97487MRCDS2500W',
        facilityName: 'FACILITY B',
        countyName: 'DOUGLAS',
        chemicalName: 'Methanol',
        reportingYear: 2022,
        releasesToAirInLbs: 0,
        totalOnSiteReleasesInLbs: 0,
        offSiteReleasesInLbs: 0,
        totalReleasesInLbs: 0,
      },
    ]);
  });

  const twoForms = {
    'tri.tri_form_r_ez': [
      triForm('EARLY', 'FAC000', 'Benzene', 2022, {
        facility_name: 'Facility 0',
        state_abbr: 'WA',
        county_name: 'KING',
        one_time_release_qty: 7,
        one_time_release_qty_na: '0',
        water_total_release: 12,
        water_release_na_1: '0',
        total_on_site_release: 12,
        total_off_site_release: 0,
        total_on_off_site_release: 12,
      }),
      triForm('LATE', 'LATE1', 'Toluene', 2022, {
        facility_name: 'Late Match',
        state_abbr: 'WA',
        county_name: 'KING',
        land_total_release: 12,
        landf_8795_release_na: '0',
        uninj_i_tot_rel: 9,
        uninj_i_release_na: '0',
        total_on_site_release: 12,
        total_off_site_release: 5,
        total_on_off_site_release: 17,
      }),
    ],
  };

  it('adds per-medium fields in the same single request across the state', async () => {
    const urls = stubFakeDmap(twoForms);

    const { items: releases } = await makeService().searchTriReleases(
      { state: 'WA', limit: 5, includeReleaseBreakdown: true },
      createMockContext(),
    );

    expect(releases).toEqual([
      expect.objectContaining({
        facilityId: 'FAC000',
        releasesToWaterInLbs: 12,
        totalOnSiteReleasesInLbs: 12,
      }),
      expect.objectContaining({
        facilityId: 'LATE1',
        releasesToUndergroundInjectionInLbs: 9,
        releasesToLandInLbs: 3,
        totalOnSiteReleasesInLbs: 12,
        offSiteReleasesInLbs: 5,
        totalReleasesInLbs: 17,
      }),
    ]);
    expect(urls).toHaveLength(1);
  });

  it.each([
    ['omitted', {}],
    ['false', { includeReleaseBreakdown: false }],
  ])('returns totals but omits per-medium fields when the flag is %s', async (_, flag) => {
    const urls = stubFakeDmap(twoForms);

    const { items: releases } = await makeService().searchTriReleases(
      { state: 'WA', limit: 5, ...flag },
      createMockContext(),
    );

    expect(releases).toEqual([
      {
        facilityId: 'FAC000',
        facilityName: 'Facility 0',
        countyName: 'KING',
        chemicalName: 'Benzene',
        reportingYear: 2022,
        oneTimeReleaseInLbs: 7,
        totalOnSiteReleasesInLbs: 12,
        offSiteReleasesInLbs: 0,
        totalReleasesInLbs: 12,
      },
      {
        facilityId: 'LATE1',
        facilityName: 'Late Match',
        countyName: 'KING',
        chemicalName: 'Toluene',
        reportingYear: 2022,
        totalOnSiteReleasesInLbs: 12,
        offSiteReleasesInLbs: 5,
        totalReleasesInLbs: 17,
      },
    ]);
    expect(urls).toHaveLength(1);
  });
});

describe('DmapService.searchTriReleases request shape', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('queries tri.tri_form_r_ez directly in one request ranged 1:limit+1', async () => {
    const urls = stubFakeDmap({
      'tri.tri_form_r_ez': [
        triSearchRow('D1', 'FAC1', 'ACME', 'WA', 'KING', 'Benzene', 2023),
        triSearchRow('D2', 'FAC2', 'BETA', 'WA', 'KING', 'Toluene', 2023),
      ],
    });

    const { items: releases } = await makeService().searchTriReleases(
      { state: 'WA', limit: 1 },
      createMockContext(),
    );

    expect(releases.map((r) => r.facilityId)).toEqual(['FAC1']);
    expect(urls).toEqual([
      `https://data.epa.gov/dmapservice/tri.tri_form_r_ez/state_abbr/equals/WA${NEWEST_FIRST_SORT}/1:2/json`,
    ]);
  });

  it('defaults to 25 rows, reading one more to see whether more follow', async () => {
    const urls = stubFakeDmap({ 'tri.tri_form_r_ez': [] });

    await makeService().searchTriReleases({ state: 'WA' }, createMockContext());

    expect(urls).toHaveLength(1);
    expect(urls[0]).toMatch(/\/1:26\/json$/);
  });

  it('combines state, county, year, and chemical filters on tri.tri_form_r_ez without a join', async () => {
    const urls = stubFakeDmap({
      'tri.tri_form_r_ez': [
        triSearchRow('K1', '98001PRMSB1234X', 'PRIMUS AUBURN', 'WA', 'KING', 'Chromium', 2023),
        triSearchRow('P1', '98402PIERC', 'PIERCE PLANT', 'WA', 'PIERCE', 'Chromium', 2023),
      ],
    });

    const { items: releases } = await makeService().searchTriReleases(
      { state: 'WA', county: 'KING', year: 2023, chemicalName: 'chromium compounds', limit: 5 },
      createMockContext(),
    );

    expect(releases).toEqual([]);
    expect(urls).toEqual([
      `https://data.epa.gov/dmapservice/tri.tri_form_r_ez/state_abbr/equals/WA/and/county_name/contains/KING/and/reporting_year/equals/2023/and/cas_chem_name/contains/chromium%20compounds${NEWEST_FIRST_SORT}/1:6/json`,
    ]);
  });

  it('encodes a multi-word county and returns nothing when no row matches', async () => {
    const urls = stubFakeDmap({
      'tri.tri_form_r_ez': [
        triSearchRow('F1', '99701FRBNK', 'FAIRBANKS PLANT', 'AK', 'NORTH SLOPE', 'Lead', 2022),
      ],
    });

    const { items: releases } = await makeService().searchTriReleases(
      { state: 'AK', county: 'FAIRBANKS NORTH STAR' },
      createMockContext(),
    );

    expect(releases).toEqual([]);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain(
      '/tri.tri_form_r_ez/state_abbr/equals/AK/and/county_name/contains/FAIRBANKS%20NORTH%20STAR/',
    );
  });
});

/** A minimal tri.tri_form_r_ez row for facility lookups. */
function triForm(
  doc: string,
  facilityId: string,
  chemical: string,
  year: number,
  extra: DmapRow = {},
): DmapRow {
  return {
    doc_ctrl_num: doc,
    tri_facility_id: facilityId,
    cas_chem_name: chemical,
    reporting_year: String(year),
    form_type_ind: 'L',
    ...extra,
  };
}

/** A tri.tri_form_r_ez row carrying facility search columns. */
function triSearchRow(
  doc: string,
  facilityId: string,
  facilityName: string,
  state: string,
  county: string,
  chemical: string,
  year: number,
  extra: DmapRow = {},
): DmapRow {
  return triForm(doc, facilityId, chemical, year, {
    facility_name: facilityName,
    state_abbr: state,
    county_name: county,
    ...extra,
  });
}

/**
 * A state with `count` rows in which only the last one filed in 2022 — every earlier row filed
 * in 2019 — the shape of a sparse year filter in a large state.
 */
function sparseState(count: number): Record<string, DmapRow[]> {
  return {
    'tri.tri_form_r_ez': Array.from({ length: count }, (_, n) =>
      triSearchRow(
        `DOC${n}`,
        `TX${String(n).padStart(5, '0')}`,
        `PLANT ${n}`,
        'TX',
        'HARRIS',
        'Benzene',
        n === count - 1 ? 2022 : 2019,
        n === count - 1
          ? {
              air_total_release: 5,
              stack_release_na: '0',
              total_on_site_release: 5,
              total_off_site_release: 0,
              total_on_off_site_release: 5,
            }
          : {},
      ),
    ),
  };
}

describe('DmapService.searchTriReleases against DMAP semantics', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const tables = {
    'tri.tri_form_r_ez': [
      triSearchRow('A1', '98001KINGA', 'KING ALPHA', 'WA', 'KING', 'Lead', 2022),
      triSearchRow('A2', '98001KINGA', 'KING ALPHA', 'WA', 'KING', 'Lead compounds', 2021),
      triSearchRow('A3', '98001KINGA', 'KING ALPHA', 'WA', 'KING', 'Toluene', 2022),
      triSearchRow('P1', '98402PIERC', 'PIERCE PLANT', 'WA', 'PIERCE', 'Lead', 2022),
      triSearchRow('B1', '98002KINGB', 'KING BETA', 'WA', 'KING', 'Lead compounds', 2022),
      triSearchRow('O1', '97201PORTL', 'PORTLAND PLANT', 'OR', 'MULTNOMAH', 'Lead', 2022),
    ],
  };

  it('returns each matching form with its facility name, honoring county, year, and chemical', async () => {
    stubFakeDmap(tables);

    const { items: releases } = await makeService().searchTriReleases(
      { state: 'WA', county: 'KING', year: 2022, chemicalName: 'lead', limit: 10 },
      createMockContext(),
    );

    expect(releases).toEqual([
      {
        facilityId: '98001KINGA',
        facilityName: 'KING ALPHA',
        countyName: 'KING',
        chemicalName: 'Lead',
        reportingYear: 2022,
      },
      {
        facilityId: '98002KINGB',
        facilityName: 'KING BETA',
        countyName: 'KING',
        chemicalName: 'Lead compounds',
        reportingYear: 2022,
      },
    ]);
  });

  it('caps the records at limit, newest reporting year first', async () => {
    stubFakeDmap(tables);

    const { items: releases } = await makeService().searchTriReleases(
      { state: 'WA', limit: 3 },
      createMockContext(),
    );

    // The 2021 form precedes two of these in table order; the sort moves it past the limit.
    expect(releases.map((r) => `${r.facilityId}/${r.chemicalName}/${r.reportingYear}`)).toEqual([
      '98001KINGA/Lead/2022',
      '98001KINGA/Toluene/2022',
      '98002KINGB/Lead compounds/2022',
    ]);
  });

  it('returns nothing when no facility in the state filed a matching form', async () => {
    stubFakeDmap(tables);

    const { items: releases } = await makeService().searchTriReleases(
      { state: 'WA', year: 1990, limit: 10 },
      createMockContext(),
    );

    expect(releases).toEqual([]);
  });

  it('finds matches spread across a large state in one request', async () => {
    stubFakeDmap({
      'tri.tri_form_r_ez': [
        triSearchRow('FIRST', 'WA000', 'PLANT 0', 'WA', 'KING', 'Benzene', 2022),
        triSearchRow('LAST', 'WA119', 'PLANT 119', 'WA', 'KING', 'Benzene', 2022),
      ],
    });

    const { items: releases } = await makeService().searchTriReleases(
      { state: 'WA', year: 2022, limit: 5 },
      createMockContext(),
    );

    expect(releases.map((r) => r.facilityName)).toEqual(['PLANT 0', 'PLANT 119']);
  });

  it('rejects with the cancellation when the caller aborts mid-request', async () => {
    const controller = new AbortController();
    stubFakeDmap(sparseState(200), abortWhileInFlight(controller));

    const search = makeService().searchTriReleases(
      { state: 'TX', year: 2022, limit: 200 },
      createMockContext({ signal: controller.signal }),
    );

    await expect(search).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('finds a sparse match in a large state with one request, with or without breakdown', async () => {
    const urls = stubFakeDmap(sparseState(2000));

    const { items: releases } = await makeService().searchTriReleases(
      { state: 'TX', year: 2022, limit: 200, includeReleaseBreakdown: true },
      createMockContext(),
    );

    expect(releases).toEqual([
      {
        facilityId: 'TX01999',
        facilityName: 'PLANT 1999',
        countyName: 'HARRIS',
        chemicalName: 'Benzene',
        reportingYear: 2022,
        releasesToAirInLbs: 5,
        totalOnSiteReleasesInLbs: 5,
        offSiteReleasesInLbs: 0,
        totalReleasesInLbs: 5,
      },
    ]);
    expect(urls).toHaveLength(1);
  });

  it('labels each record with its own county when a short county name also matches a longer one', async () => {
    // county_name `contains` LAKE also matches LAKE OF THE WOODS (live: MN, "Lake County", 2022).
    initDmapService({} as AppConfig, {} as StorageService);
    stubFakeDmap({
      'tri.tri_form_r_ez': [
        triSearchRow('L1', '55616LPTWO', 'TWO HARBORS SIDING', 'MN', 'LAKE', 'Formaldehyde', 2022),
        triSearchRow(
          'W1',
          '56623BDTMI',
          'BAUDETTE MILL',
          'MN',
          'LAKE OF THE WOODS',
          'Methanol',
          2022,
        ),
        triSearchRow('C1', '55604GRMRA', 'GRAND MARAIS PLANT', 'MN', 'COOK', 'Lead', 2022),
      ],
    });

    const call = await runToolContract(triSearchReleasesTool, {
      state: 'MN',
      county: 'Lake County',
      year: 2022,
    });

    expect(call.isError).toBeFalsy();
    const structured = call.structuredContent as { releases: Array<Record<string, unknown>> };
    expect(structured.releases).toEqual([
      {
        facilityId: '55616LPTWO',
        facilityName: 'TWO HARBORS SIDING',
        countyName: 'LAKE',
        chemicalName: 'Formaldehyde',
        reportingYear: 2022,
      },
      {
        facilityId: '56623BDTMI',
        facilityName: 'BAUDETTE MILL',
        countyName: 'LAKE OF THE WOODS',
        chemicalName: 'Methanol',
        reportingYear: 2022,
      },
    ]);
    const text = textOf(call.content);
    const sections = text.split('\n### ').slice(1);
    expect(sections).toHaveLength(2);
    expect(sections[0]).toContain('TWO HARBORS SIDING (55616LPTWO)');
    expect(sections[0]).toMatch(/^\*\*County:\*\* LAKE$/m);
    expect(sections[0]).not.toContain('LAKE OF THE WOODS');
    expect(sections[1]).toContain('BAUDETTE MILL (56623BDTMI)');
    expect(sections[1]).toMatch(/^\*\*County:\*\* LAKE OF THE WOODS$/m);
  });
});

/** WA-style PWSID for system number `n` (1-based). */
const pwsidOf = (n: number) => `WA${String(n).padStart(7, '0')}`;

/** IDs a `sdwis.water_system` URL restricts on through its `pwsid/in/<ids>` filter. */
function pwsidInFilter(url: string): string[] | undefined {
  const match = /\/pwsid\/in\/([^/]+)\//.exec(url);
  return match ? decodeURIComponent(match[1]!).split(',') : undefined;
}

/** The `first:last` range a DMAP URL reads. */
const rangeOf = (url: string) => /\/(\d+:\d+)\/json$/.exec(url)?.[1];

const BY_PWSID_SORT = '/sort/sdwis.water_system.pwsid:asc';
const WATER_SYSTEM_URL = 'https://data.epa.gov/dmapservice/sdwis.water_system';

/** A WA water system row, number `n`, under WA primacy unless `extra` says otherwise. */
const waterSystem = (n: number, extra: DmapRow = {}): DmapRow => ({
  pwsid: pwsidOf(n),
  pws_name: `System ${n}`,
  primacy_agency_code: 'WA',
  ...extra,
});

/**
 * A current-violation lookup over a fixed violator set, recording every scope it is asked about:
 * a state scope answers that state's violators, a PWSID scope the listed ones, each in PWSID
 * order, as EchoService.findCurrentSdwViolators does.
 */
function fakeViolatorLookup(violators: Array<{ pwsid: string; state?: string }>) {
  const scopes: SdwViolatorScope[] = [];
  const lookup: CurrentViolatorLookup = async (scope) => {
    scopes.push(scope);
    const found = violators.filter((v) =>
      'pwsids' in scope ? scope.pwsids.includes(v.pwsid) : (v.state ?? 'WA') === scope.state,
    );
    return { pwsids: new Set(found.map((v) => v.pwsid).sort()) };
  };
  return { lookup, scopes };
}

describe('DmapService.searchWaterSystems paging', () => {
  afterEach(() => vi.restoreAllMocks());

  // Table order is not PWSID order, so only the sort can put System 1 first.
  const shuffled = [3, 1, 5, 2, 4].map((n) => waterSystem(n));

  it('reads limit + 1 rows in PWSID order and reports the next row as nextOffset', async () => {
    const urls = stubFakeDmap({ 'sdwis.water_system': shuffled });

    const page = await makeService().searchWaterSystems(
      { state: 'WA', limit: 2 },
      createMockContext(),
    );

    expect(page.items.map((s) => s.pwsid)).toEqual([pwsidOf(1), pwsidOf(2)]);
    expect(page.nextOffset).toBe(2);
    expect(page).not.toHaveProperty('totalCount');
    expect(urls).toEqual([
      `${WATER_SYSTEM_URL}/primacy_agency_code/equals/WA${BY_PWSID_SORT}/1:3/json`,
    ]);
  });

  it('continues from an unaligned offset to a last page that has no nextOffset', async () => {
    const urls = stubFakeDmap({ 'sdwis.water_system': shuffled });

    const page = await makeService().searchWaterSystems(
      { state: 'WA', offset: 3, limit: 2 },
      createMockContext(),
    );

    expect(page.items.map((s) => s.pwsid)).toEqual([pwsidOf(4), pwsidOf(5)]);
    // offset 3 hides the first rows, so the call never saw the whole match.
    expect(page).toEqual({ items: expect.any(Array) });
    expect(rangeOf(urls[0]!)).toBe('4:6');
  });

  it('returns an empty page with no nextOffset past the end', async () => {
    stubFakeDmap({ 'sdwis.water_system': shuffled });

    const page = await makeService().searchWaterSystems(
      { state: 'WA', offset: 50, limit: 2 },
      createMockContext(),
    );

    expect(page).toEqual({ items: [] });
  });

  it('sets totalCount when one page from offset 0 holds the whole match', async () => {
    stubFakeDmap({ 'sdwis.water_system': shuffled });

    const page = await makeService().searchWaterSystems(
      { state: 'WA', limit: 50 },
      createMockContext(),
    );

    expect(page.items).toHaveLength(5);
    expect(page.totalCount).toBe(5);
    expect(page).not.toHaveProperty('nextOffset');
  });

  it('matches stored ZIP+4 and nine-digit ZIPs by their five-digit prefix', async () => {
    const urls = stubFakeDmap({
      'sdwis.water_system': [
        waterSystem(1, { zip_code: '98104' }),
        waterSystem(2, { zip_code: '98104-3122' }),
        waterSystem(3, { zip_code: '981042017' }),
        waterSystem(4, { zip_code: '98105' }),
      ],
    });

    const page = await makeService().searchWaterSystems({ zipCode: '98104' }, createMockContext());

    expect(page.items.map((s) => s.zip)).toEqual(['98104', '98104-3122', '981042017']);
    // limit defaults to 25: 26 rows read, one past the page.
    expect(urls[0]).toBe(`${WATER_SYSTEM_URL}/zip_code/beginsWith/98104${BY_PWSID_SORT}/1:26/json`);
  });

  it('active_only keeps only activity code A; without it every code returns', async () => {
    const tables = {
      'sdwis.water_system': [
        waterSystem(1, { pws_activity_code: 'A' }),
        waterSystem(2, { pws_activity_code: 'I' }),
        waterSystem(3, { pws_activity_code: 'N' }),
      ],
    };
    const urls = stubFakeDmap(tables);

    const active = await makeService().searchWaterSystems(
      { state: 'WA', activeOnly: true },
      createMockContext(),
    );
    const all = await makeService().searchWaterSystems({ state: 'WA' }, createMockContext());

    expect(active.items.map((s) => s.pwsid)).toEqual([pwsidOf(1)]);
    expect(all.items).toHaveLength(3);
    expect(urls[0]).toContain('/primacy_agency_code/equals/WA/and/pws_activity_code/equals/A/');
    expect(urls[1]).not.toContain('pws_activity_code');
  });

  it.each([
    ['community', 'CWS'],
    ['non-transient', 'NTNCWS'],
    ['transient', 'TNCWS'],
  ] as const)('sends pws_type %s as pws_type_code %s', async (pwsType, code) => {
    const urls = stubFakeDmap({ 'sdwis.water_system': [] });

    await makeService().searchWaterSystems({ state: 'WA', pwsType }, createMockContext());

    expect(urls[0]).toContain(`/pws_type_code/equals/${code}/`);
  });
});

/** sdwis.geographic_area rows: one per system, with its counties served. */
const servedBy = (systems: DmapRow[]): DmapRow[] =>
  systems.map((s) => ({ pwsid: s.pwsid, county_served: s.county_served ?? null }));

/** Fake DMAP tables for systems that carry their `county_served` in the geographic_area table. */
function countyTables(systems: DmapRow[]) {
  return {
    'sdwis.water_system': systems.map(({ county_served: _, ...system }) => system),
    'sdwis.geographic_area': servedBy(systems),
  };
}

describe('DmapService.searchWaterSystems county served', () => {
  afterEach(() => vi.restoreAllMocks());

  const tx = (n: number, county: string) =>
    waterSystem(n, {
      pwsid: `TX${String(n).padStart(7, '0')}`,
      primacy_agency_code: 'TX',
      county_served: county,
    });

  it('joins geographic_area and keeps only systems serving the whole county', async () => {
    const urls = stubFakeDmap(
      countyTables([tx(1, 'Harris'), tx(2, 'Harrison'), tx(3, 'Harris'), tx(4, 'Dallas')]),
    );

    const page = await makeService().searchWaterSystems(
      { state: 'TX', county: 'HARRIS' },
      createMockContext(),
    );

    expect(page.items.map((s) => s.pwsid)).toEqual(['TX0000001', 'TX0000003']);
    expect(page.totalCount).toBe(2);
    expect(urls).toEqual([
      `${WATER_SYSTEM_URL}/primacy_agency_code/equals/TX/join/sdwis.geographic_area/pwsid/equals/pwsid/and/county_served/contains/HARRIS${BY_PWSID_SORT}/1:100/json`,
    ]);
  });

  it.each(['DALLAS', 'JOHNSON'])(
    'matches %s against each entry of a comma-joined county list',
    async (county) => {
      stubFakeDmap(countyTables([tx(1, 'Dallas,Johnson'), tx(2, 'Johnson County Line')]));

      const page = await makeService().searchWaterSystems(
        { state: 'TX', county },
        createMockContext(),
      );

      expect(page.items.map((s) => s.pwsid)).toEqual(['TX0000001']);
    },
  );

  it.each([
    [
      'a stored Parish suffix',
      'CALCASIEU',
      'Calcasieu Parish',
      'Calcasieu Lake Parish',
      'CALCASIEU',
    ],
    [
      'a period and St. prefix, probed by distinctive word',
      'ST. TAMMANY',
      'St. Tammany Parish',
      'St. Tammany East Parish',
      'TAMMANY',
    ],
    [
      'an independent city beside its county',
      'BALTIMORE',
      'Baltimore',
      'Baltimore city',
      'BALTIMORE',
    ],
  ])('handles %s', async (_, county, stored, other, sent) => {
    const urls = stubFakeDmap(countyTables([tx(1, stored), tx(2, other)]));

    const page = await makeService().searchWaterSystems(
      { state: 'TX', county },
      createMockContext(),
    );

    expect(page.items.map((s) => s.pwsid)).toEqual(['TX0000001']);
    expect(urls[0]).toContain(`/county_served/contains/${sent}/`);
  });

  it('pages past rows the county test drops, each system once, in PWSID order', async () => {
    // PWSID order: 50 Harris systems, 70 Harrison, then 30 more Harris.
    const systems = Array.from({ length: 150 }, (_, i) =>
      tx(i + 1, i >= 50 && i < 120 ? 'Harrison' : 'Harris'),
    );
    const urls = stubFakeDmap(countyTables(systems));
    const service = makeService();

    const first = await service.searchWaterSystems(
      { state: 'TX', county: 'HARRIS', limit: 60 },
      createMockContext(),
    );
    const second = await service.searchWaterSystems(
      { state: 'TX', county: 'HARRIS', offset: first.nextOffset!, limit: 60 },
      createMockContext(),
    );

    // The first page takes Harris 1–50 and 121–130; the 61st match is row 131 (position 130).
    expect(first.items).toHaveLength(60);
    expect(first.nextOffset).toBe(130);
    expect(first).not.toHaveProperty('totalCount');
    expect(second.items.map((s) => s.pwsid)).toEqual(
      Array.from({ length: 20 }, (_, i) => `TX${String(i + 131).padStart(7, '0')}`),
    );
    expect(second).not.toHaveProperty('nextOffset');
    const seen = [...first.items, ...second.items].map((s) => s.pwsid);
    expect(new Set(seen).size).toBe(80);
    expect(seen).toEqual(seen.toSorted());
    expect(urls.map(rangeOf)).toEqual(['1:100', '101:200', '131:230']);
  });

  it('discloses a county walk its page limit ends short, continuing at the next row', async () => {
    const systems = [
      tx(1, 'Harris'),
      ...Array.from({ length: 349 }, (_, i) => tx(i + 2, 'Harrison')),
    ];
    stubFakeDmap(countyTables(systems));
    const ctx = createMockContext();

    const page = await makeService().searchWaterSystems(
      { state: 'TX', county: 'HARRIS', limit: 5 },
      ctx,
    );

    expect(page.items.map((s) => s.pwsid)).toEqual(['TX0000001']);
    expect(page.nextOffset).toBe(300);
    expect(getEnrichment(ctx)).toMatchObject({
      notice:
        '"HARRIS" was matched as part of a longer value and kept only as a whole entry, and the first 300 rows containing it held 1 match, so more may exist past them. Continue from nextOffset.',
    });
  });

  it.each([
    ['no letter or digit', '...', 'unmatchable_filter'],
    ['a name too long for one request', 'K'.repeat(4000), 'filter_too_long'],
  ])('rejects a county with %s before any request', async (_, county, reason) => {
    const urls = stubFakeDmap(countyTables([tx(1, 'Harris')]));

    await expect(
      makeService().searchWaterSystems({ state: 'TX', county }, createMockContext()),
    ).rejects.toMatchObject({ code: JsonRpcErrorCode.ValidationError, data: { reason } });
    expect(urls).toEqual([]);
  });
});

describe('DmapService.searchWaterSystems current violators in a state', () => {
  afterEach(() => vi.restoreAllMocks());

  it('asks for the state violator list, then reads those rows under the state primacy filter', async () => {
    // ECHO's WA list also names a system in WA under EPA Region 10 primacy.
    const regionTen = { pwsid: '105300001', pws_name: 'Tribal System', primacy_agency_code: '10' };
    const urls = stubFakeDmap({
      'sdwis.water_system': [waterSystem(1), waterSystem(2), waterSystem(3), regionTen],
    });
    const { lookup, scopes } = fakeViolatorLookup([
      { pwsid: pwsidOf(3) },
      { pwsid: pwsidOf(1) },
      { pwsid: '105300001' },
    ]);

    const page = await makeService().searchWaterSystems(
      { state: 'WA', currentViolators: lookup },
      createMockContext(),
    );

    expect(page).toEqual({
      items: [
        expect.objectContaining({ pwsid: pwsidOf(1), hasViolation: true }),
        expect.objectContaining({ pwsid: pwsidOf(3), hasViolation: true }),
      ],
      totalCount: 2,
    });
    expect(scopes).toEqual([{ state: 'WA' }]);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toMatch(
      /\/sdwis\.water_system\/primacy_agency_code\/equals\/WA\/and\/pwsid\/in\/[^/]+\/1:3\/json$/,
    );
    expect(pwsidInFilter(urls[0]!)).toEqual(['105300001', pwsidOf(1), pwsidOf(3)]);
  });

  it('passes pws_type to the lookup and keeps active_only on the row read', async () => {
    const urls = stubFakeDmap({
      'sdwis.water_system': [waterSystem(1, { pws_type_code: 'NTNCWS', pws_activity_code: 'A' })],
    });
    const { lookup, scopes } = fakeViolatorLookup([{ pwsid: pwsidOf(1) }]);

    const page = await makeService().searchWaterSystems(
      { state: 'WA', pwsType: 'non-transient', activeOnly: true, currentViolators: lookup },
      createMockContext(),
    );

    expect(page.items.map((s) => s.pwsid)).toEqual([pwsidOf(1)]);
    expect(scopes).toEqual([{ state: 'WA', systemType: 'non-transient' }]);
    expect(urls[0]).toContain(
      '/primacy_agency_code/equals/WA/and/pws_type_code/equals/NTNCWS/and/pws_activity_code/equals/A/and/pwsid/in/',
    );
  });

  it('pages by violator-list position across 200-PWSID slices, each system once', async () => {
    // 450 violators; every third has no row under WA primacy, so the read keeps two of three.
    const violators = Array.from({ length: 450 }, (_, i) => ({ pwsid: pwsidOf(i + 1) }));
    const rows = violators.flatMap((_, i) => (i % 3 === 2 ? [] : [waterSystem(i + 1)]));
    const urls = stubFakeDmap({ 'sdwis.water_system': rows });
    const { lookup } = fakeViolatorLookup(violators);
    const service = makeService();

    const pages = [];
    let offset: number | undefined = 0;
    while (offset !== undefined) {
      const page = await service.searchWaterSystems(
        { state: 'WA', currentViolators: lookup, offset, limit: 150 },
        createMockContext(),
      );
      pages.push(page);
      offset = page.nextOffset;
    }

    // Slices 0–199 and 200–399 keep 267 > 150, so the 151st kept system (position 225) is next.
    expect(pages.map((p) => [p.items.length, p.nextOffset])).toEqual([
      [150, 225],
      [150, undefined],
    ]);
    expect(pages[0]).not.toHaveProperty('totalCount');
    const seen = pages.flatMap((p) => p.items.map((s) => s.pwsid));
    expect(seen).toEqual(rows.map((r) => r.pwsid));
    const slices = urls.map((u) => pwsidInFilter(u) ?? []);
    expect(slices.map((ids) => ids.length)).toEqual([200, 200, 200, 25]);
    expect(slices[2]![0]).toBe(pwsidOf(226));
  });

  it('fills a page at the 1,000 cap in six serial 200-PWSID reads, the most a state walk makes', async () => {
    const violators = Array.from({ length: 1500 }, (_, i) => ({ pwsid: pwsidOf(i + 1) }));
    const urls = stubFakeDmap({
      'sdwis.water_system': violators.map((_, i) => waterSystem(i + 1)),
    });
    const { lookup, scopes } = fakeViolatorLookup(violators);

    const page = await makeService().searchWaterSystems(
      { state: 'WA', currentViolators: lookup, limit: 1000 },
      createMockContext(),
    );

    expect(page.items).toHaveLength(1000);
    expect(page.nextOffset).toBe(1000);
    expect(scopes).toEqual([{ state: 'WA' }]);
    expect(urls.map((u) => pwsidInFilter(u)?.length)).toEqual([200, 200, 200, 200, 200, 200]);
  });

  it('reports totalCount beside nextOffset when one slice held the whole list', async () => {
    const violators = Array.from({ length: 166 }, (_, i) =>
      i < 40 ? { pwsid: `10${String(i).padStart(7, '0')}` } : { pwsid: pwsidOf(i) },
    );
    stubFakeDmap({
      'sdwis.water_system': [
        ...violators.slice(0, 40).map((v) => ({ pwsid: v.pwsid, primacy_agency_code: '10' })),
        ...violators.slice(40).map((v) => waterSystem(Number(v.pwsid.slice(2)))),
      ],
    });
    const { lookup } = fakeViolatorLookup(violators);

    const page = await makeService().searchWaterSystems(
      { state: 'WA', currentViolators: lookup, limit: 50 },
      createMockContext(),
    );

    expect(page.items).toHaveLength(50);
    expect(page.totalCount).toBe(126);
    expect(page.nextOffset).toBe(90);
  });

  it('makes no DMAP request when the lookup reports no violators', async () => {
    const urls = stubFakeDmap({ 'sdwis.water_system': [waterSystem(1)] });
    const { lookup } = fakeViolatorLookup([]);

    const page = await makeService().searchWaterSystems(
      { state: 'WA', currentViolators: lookup },
      createMockContext(),
    );

    expect(page).toEqual({ items: [], totalCount: 0 });
    expect(urls).toEqual([]);
  });

  it('returns an empty page past the end of the violator list', async () => {
    const urls = stubFakeDmap({ 'sdwis.water_system': [waterSystem(1)] });
    const { lookup } = fakeViolatorLookup([{ pwsid: pwsidOf(1) }]);

    const page = await makeService().searchWaterSystems(
      { state: 'WA', currentViolators: lookup, offset: 5 },
      createMockContext(),
    );

    expect(page).toEqual({ items: [] });
    expect(urls).toEqual([]);
  });
});

describe("DmapService.searchWaterSystems current violators among a ZIP's or county's systems", () => {
  afterEach(() => vi.restoreAllMocks());

  const zipSystems = (count: number) =>
    Array.from({ length: count }, (_, i) => waterSystem(i + 1, { zip_code: '98104' }));

  it("reads the ZIP's systems in one request, then looks them up by PWSID", async () => {
    const urls = stubFakeDmap({ 'sdwis.water_system': zipSystems(5) });
    // WA0000099 is a violator outside the ZIP; it must not appear.
    const { lookup, scopes } = fakeViolatorLookup([2, 4, 99].map((n) => ({ pwsid: pwsidOf(n) })));

    const page = await makeService().searchWaterSystems(
      { state: 'WA', zipCode: '98104', currentViolators: lookup },
      createMockContext(),
    );

    expect(page).toEqual({
      items: [
        expect.objectContaining({ pwsid: pwsidOf(2), hasViolation: true }),
        expect.objectContaining({ pwsid: pwsidOf(4), hasViolation: true }),
      ],
      totalCount: 2,
    });
    expect(scopes).toEqual([{ pwsids: [1, 2, 3, 4, 5].map(pwsidOf) }]);
    expect(urls).toEqual([
      `${WATER_SYSTEM_URL}/primacy_agency_code/equals/WA/and/zip_code/beginsWith/98104${BY_PWSID_SORT}/1:1000/json`,
    ]);
  });

  it("checks a county's systems by PWSID after the whole-county test", async () => {
    const tx = (n: number, county: string) =>
      waterSystem(n, { pwsid: `TX${n}`, primacy_agency_code: 'TX', county_served: county });
    const urls = stubFakeDmap(countyTables([tx(1, 'Harris'), tx(2, 'Harrison'), tx(3, 'Harris')]));
    const { lookup, scopes } = fakeViolatorLookup(['TX1', 'TX2'].map((pwsid) => ({ pwsid })));

    const page = await makeService().searchWaterSystems(
      { state: 'TX', county: 'HARRIS', currentViolators: lookup },
      createMockContext(),
    );

    expect(page.items.map((s) => s.pwsid)).toEqual(['TX1']);
    expect(scopes).toEqual([{ pwsids: ['TX1', 'TX3'] }]);
    expect(rangeOf(urls[0]!)).toBe('1:1000');
    expect(urls[0]).toContain('/join/sdwis.geographic_area/');
  });

  it('looks up 200 PWSIDs at a time and stops once limit + 1 violators are found', async () => {
    stubFakeDmap({ 'sdwis.water_system': zipSystems(450) });
    const { lookup, scopes } = fakeViolatorLookup(
      [5, 150, 250, 300].map((n) => ({ pwsid: pwsidOf(n) })),
    );

    const page = await makeService().searchWaterSystems(
      { zipCode: '98104', currentViolators: lookup, limit: 2 },
      createMockContext(),
    );

    expect(page.items.map((s) => s.pwsid)).toEqual([pwsidOf(5), pwsidOf(150)]);
    // The third violator, WA0000250, sits at row position 249.
    expect(page.nextOffset).toBe(249);
    expect(page).not.toHaveProperty('totalCount');
    expect(scopes.map((s) => ('pwsids' in s ? s.pwsids.length : 0))).toEqual([200, 200]);
  });

  it('continues a full read that leaves the page short from the next row, with a notice', async () => {
    const urls = stubFakeDmap({ 'sdwis.water_system': zipSystems(1200) });
    const { lookup, scopes } = fakeViolatorLookup([{ pwsid: pwsidOf(1100) }]);
    const ctx = createMockContext();
    const service = makeService();

    const first = await service.searchWaterSystems(
      { zipCode: '98104', currentViolators: lookup, limit: 10 },
      ctx,
    );
    const second = await service.searchWaterSystems(
      { zipCode: '98104', currentViolators: lookup, offset: first.nextOffset!, limit: 10 },
      createMockContext(),
    );

    expect(first).toEqual({ items: [], nextOffset: 1000 });
    expect(getEnrichment(ctx)).toMatchObject({
      notice:
        'The violation check read 1,000 systems from offset 0 and found 0 with a current violation; systems from offset 1,000 on were not checked in this call.',
    });
    expect(second.items.map((s) => s.pwsid)).toEqual([pwsidOf(1100)]);
    expect(second).not.toHaveProperty('nextOffset');
    expect(scopes).toHaveLength(6);
    expect(urls.map(rangeOf)).toEqual(['1:1000', '1001:2000']);
  });

  it('fills a page at the 1,000 cap from one ZIP read and five 200-PWSID lookups', async () => {
    const urls = stubFakeDmap({ 'sdwis.water_system': zipSystems(1000) });
    const { lookup, scopes } = fakeViolatorLookup(
      Array.from({ length: 1000 }, (_, i) => ({ pwsid: pwsidOf(i + 1) })),
    );
    const ctx = createMockContext();

    const page = await makeService().searchWaterSystems(
      { zipCode: '98104', currentViolators: lookup, limit: 1000 },
      ctx,
    );

    expect(page.items).toHaveLength(1000);
    // A full read: rows past it are unchecked, so the page continues from the next row.
    expect(page.nextOffset).toBe(1000);
    expect(urls.map(rangeOf)).toEqual(['1:1000']);
    expect(scopes.map((s) => ('pwsids' in s ? s.pwsids.length : 0))).toEqual([
      200, 200, 200, 200, 200,
    ]);
  });

  it('makes no lookup when the ZIP has no systems', async () => {
    stubFakeDmap({ 'sdwis.water_system': [] });
    const { lookup, scopes } = fakeViolatorLookup([{ pwsid: pwsidOf(1) }]);

    const page = await makeService().searchWaterSystems(
      { zipCode: '00000', currentViolators: lookup },
      createMockContext(),
    );

    expect(page).toEqual({ items: [], totalCount: 0 });
    expect(scopes).toEqual([]);
  });
});

describe('DmapService.searchWaterSystems name filter (#100)', () => {
  afterEach(() => vi.restoreAllMocks());

  // Modeled on live DMAP captures (dmap-27..30): Las Deltas, Flint MI, St. Paul, O'Brien.
  const lasDeltasRow: DmapRow = {
    pwsid: 'CA1000054',
    pws_name: 'LAS DELTAS MUTUAL WATER COMPANY',
    primacy_agency_code: 'CA',
    city_name: 'CLOVIS',
    zip_code: '93611',
    pws_type_code: 'CWS',
    primary_source_code: 'GWP',
    population_served_count: 375,
    pws_activity_code: 'A',
  };
  const flintRows: DmapRow[] = [
    {
      pwsid: 'MI0002310',
      pws_name: 'FLINT, CITY OF',
      primacy_agency_code: 'MI',
      city_name: 'FLINT',
      zip_code: '48502',
      pws_type_code: 'CWS',
      primary_source_code: 'SWP',
      population_served_count: 81252,
      pws_activity_code: 'A',
    },
    {
      pwsid: 'MI0002320',
      pws_name: 'FLINT TOWNSHIP',
      primacy_agency_code: 'MI',
      city_name: 'FLINT',
      zip_code: '48532',
      pws_type_code: 'CWS',
      primary_source_code: 'SWP',
      population_served_count: 20142,
      pws_activity_code: 'N',
    },
    {
      pwsid: 'AZ0403310',
      pws_name: 'FLINTSTONES BEDROCK CITY',
      primacy_agency_code: 'AZ',
      city_name: 'WILLIAMS',
      zip_code: '86046',
      pws_type_code: 'TNCWS',
      primary_source_code: 'GW',
      population_served_count: 100,
      pws_activity_code: 'A',
    },
  ];

  it('searches by name alone in one PWSID-sorted request and sets totalCount when whole match fits', async () => {
    const urls = stubFakeDmap({ 'sdwis.water_system': [lasDeltasRow, ...flintRows] });

    const page = await makeService().searchWaterSystems(
      { name: 'Las Deltas' },
      createMockContext(),
    );

    expect(page).toEqual({
      items: [
        {
          pwsid: 'CA1000054',
          name: 'LAS DELTAS MUTUAL WATER COMPANY',
          state: 'CA',
          city: 'CLOVIS',
          zip: '93611',
          type: 'CWS',
          primarySourceCode: 'GWP',
          populationServed: 375,
          isActive: true,
        },
      ],
      totalCount: 1,
    });
    expect(urls).toEqual([
      `${WATER_SYSTEM_URL}/pws_name/contains/Las%20Deltas${BY_PWSID_SORT}/1:26/json`,
    ]);
  });

  it('combines name with state, zipCode, pwsType, and activeOnly on the base table', async () => {
    const urls = stubFakeDmap({ 'sdwis.water_system': flintRows });

    const page = await makeService().searchWaterSystems(
      { name: 'Flint', state: 'MI', zipCode: '48502', pwsType: 'community', activeOnly: true },
      createMockContext(),
    );

    expect(page.items.map((s) => s.pwsid)).toEqual(['MI0002310']);
    expect(page.totalCount).toBe(1);
    expect(urls).toEqual([
      `${WATER_SYSTEM_URL}/primacy_agency_code/equals/MI/and/zip_code/beginsWith/48502/and/pws_name/contains/Flint/and/pws_type_code/equals/CWS/and/pws_activity_code/equals/A${BY_PWSID_SORT}/1:26/json`,
    ]);
  });

  it.each([
    [
      'St. Paul',
      'St_%20Paul',
      [
        waterSystem(1, { pwsid: '083090048', pws_name: 'ST. PAULS MISSION SCHOOL WATER' }),
        waterSystem(2, { pwsid: 'CA2400176', pws_name: 'ST. PAUL LUTHERAN DAY CARE' }),
        waterSystem(3, { pwsid: 'MN0000001', pws_name: 'ST-PAUL MUNICIPAL WATER' }),
      ],
      ['083090048', 'CA2400176'],
    ],
    [
      "O'Brien",
      'O_Brien',
      [
        waterSystem(1, { pwsid: 'ART000968', pws_name: "O'BRIEN'S PIZZA PUB" }),
        waterSystem(2, { pwsid: 'CA1502038', pws_name: "JOE O'BRIEN INC WATER SYSTEM" }),
        waterSystem(3, { pwsid: 'CA9999999', pws_name: 'O BRIEN TRAILER PARK' }),
      ],
      ['ART000968', 'CA1502038'],
    ],
  ])(
    'wildcards punctuated name %j as %s and drops near-variants via passesChecks',
    async (name, sent, rows, expectedPwsids) => {
      const urls = stubFakeDmap({ 'sdwis.water_system': rows });

      const page = await makeService().searchWaterSystems({ name }, createMockContext());

      expect(page.items.map((s) => s.pwsid)).toEqual(expectedPwsids);
      expect(page.totalCount).toBe(expectedPwsids.length);
      expect(urls).toEqual([
        `${WATER_SYSTEM_URL}/pws_name/contains/${sent}${BY_PWSID_SORT}/1:100/json`,
      ]);
    },
  );

  it('pages a punctuated name past dropped near-variants and discloses a 3-page limit stop', async () => {
    const rows = [
      waterSystem(1, { pws_name: "O'BRIEN WATER CO" }),
      ...Array.from({ length: 349 }, (_, i) =>
        waterSystem(i + 2, { pws_name: `O BRIEN VARIANT ${i + 2}` }),
      ),
    ];
    stubFakeDmap({ 'sdwis.water_system': rows });
    const ctx = createMockContext();

    const page = await makeService().searchWaterSystems({ name: "O'Brien", limit: 5 }, ctx);

    expect(page.items.map((s) => s.pwsid)).toEqual([pwsidOf(1)]);
    expect(page.nextOffset).toBe(300);
    expect(getEnrichment(ctx)).toMatchObject({
      notice:
        '"O\'Brien" was searched with a one-character wildcard in place of punctuation, and the first 300 rows matching the wildcard held 1 match spelled as given, so more may exist past them. Narrow the search with other filters or more of the text.',
    });
  });

  it('keeps pws_name on the base table and county_served on the join, checking both in passesChecks', async () => {
    const systems = [
      waterSystem(1, {
        pwsid: 'MN0000001',
        primacy_agency_code: 'MN',
        pws_name: 'ST. PAUL REGIONAL WATER',
        county_served: 'Ramsey',
      }),
      // Near-variant name in exact county: must be dropped by name passesChecks.
      waterSystem(2, {
        pwsid: 'MN0000002',
        primacy_agency_code: 'MN',
        pws_name: 'ST-PAUL WATER WORKS',
        county_served: 'Ramsey',
      }),
      // Exact name in longer county: must be dropped by county passesChecks.
      waterSystem(3, {
        pwsid: 'MN0000003',
        primacy_agency_code: 'MN',
        pws_name: 'ST. PAUL SUBURBAN WATER',
        county_served: 'Ramsey North',
      }),
    ];
    const urls = stubFakeDmap(countyTables(systems));

    const page = await makeService().searchWaterSystems(
      { state: 'MN', county: 'RAMSEY', name: 'St. Paul' },
      createMockContext(),
    );

    expect(page.items.map((s) => s.pwsid)).toEqual(['MN0000001']);
    expect(page.totalCount).toBe(1);
    expect(urls).toEqual([
      `${WATER_SYSTEM_URL}/primacy_agency_code/equals/MN/and/pws_name/contains/St_%20Paul/join/sdwis.geographic_area/pwsid/equals/pwsid/and/county_served/contains/RAMSEY${BY_PWSID_SORT}/1:100/json`,
    ]);
  });

  it.each([
    ['name alone', { name: 'Flint' }, ['AZ0403310', 'MI0002310', 'MI0002320'], ['MI0002310']],
    ['name + state', { name: 'Flint', state: 'MI' }, ['MI0002310', 'MI0002320'], ['MI0002310']],
    ['name + zipCode', { name: 'Flint', zipCode: '48502' }, ['MI0002310'], ['MI0002310']],
  ])(
    'routes %s + has_violation through pageCurrentViolatorsAmong (p_pid, never state list)',
    async (_, filter, expectedAsked, expectedKept) => {
      const urls = stubFakeDmap({ 'sdwis.water_system': flintRows });
      const { lookup, scopes } = fakeViolatorLookup([
        { pwsid: 'MI0002310', state: 'MI' },
        { pwsid: 'MI9999999', state: 'MI' },
      ]);

      const page = await makeService().searchWaterSystems(
        { ...filter, currentViolators: lookup },
        createMockContext(),
      );

      expect(page).toEqual({
        items: expectedKept.map((pwsid) => expect.objectContaining({ pwsid, hasViolation: true })),
        totalCount: expectedKept.length,
      });
      expect(scopes).toEqual([{ pwsids: expectedAsked }]);
      expect(urls).toHaveLength(1);
      expect(rangeOf(urls[0]!)).toBe('1:1000');
    },
  );

  it('applies both punctuated name and county checks before ECHO lookup on name + state + county + has_violation', async () => {
    const systems = [
      waterSystem(1, {
        pwsid: 'MN0000001',
        primacy_agency_code: 'MN',
        pws_name: 'ST. PAUL REGIONAL WATER',
        county_served: 'Ramsey',
      }),
      waterSystem(2, {
        pwsid: 'MN0000002',
        primacy_agency_code: 'MN',
        pws_name: 'ST-PAUL WATER WORKS',
        county_served: 'Ramsey',
      }),
      waterSystem(3, {
        pwsid: 'MN0000003',
        primacy_agency_code: 'MN',
        pws_name: 'ST. PAUL SUBURBAN WATER',
        county_served: 'Ramsey North',
      }),
    ];
    const urls = stubFakeDmap(countyTables(systems));
    // All three are violators in ECHO; only MN0000001 passes both checks and should be queried.
    const { lookup, scopes } = fakeViolatorLookup(
      ['MN0000001', 'MN0000002', 'MN0000003'].map((pwsid) => ({ pwsid, state: 'MN' })),
    );

    const page = await makeService().searchWaterSystems(
      { state: 'MN', county: 'RAMSEY', name: 'St. Paul', currentViolators: lookup },
      createMockContext(),
    );

    expect(page).toEqual({
      items: [expect.objectContaining({ pwsid: 'MN0000001', hasViolation: true })],
      totalCount: 1,
    });
    expect(scopes).toEqual([{ pwsids: ['MN0000001'] }]);
    expect(urls).toHaveLength(1);
    expect(rangeOf(urls[0]!)).toBe('1:1000');
  });

  it('emits the 1,000-row early-stop notice and nextOffset on name + state + has_violation and bounds ECHO to 5 batches', async () => {
    const systems = Array.from({ length: 1100 }, (_, i) =>
      waterSystem(i + 1, {
        pwsid: `MI${String(i + 1).padStart(7, '0')}`,
        primacy_agency_code: 'MI',
        pws_name: `FLINT WATER SYSTEM ${i + 1}`,
      }),
    );
    const urls = stubFakeDmap({ 'sdwis.water_system': systems });
    const { lookup, scopes } = fakeViolatorLookup([
      { pwsid: 'MI0000500', state: 'MI' },
      { pwsid: 'MI0001050', state: 'MI' },
    ]);
    const ctx = createMockContext();
    const service = makeService();

    const first = await service.searchWaterSystems(
      { name: 'Flint', state: 'MI', currentViolators: lookup, limit: 10 },
      ctx,
    );
    const second = await service.searchWaterSystems(
      {
        name: 'Flint',
        state: 'MI',
        currentViolators: lookup,
        offset: first.nextOffset!,
        limit: 10,
      },
      createMockContext(),
    );

    expect(first).toEqual({
      items: [expect.objectContaining({ pwsid: 'MI0000500', hasViolation: true })],
      nextOffset: 1000,
    });
    expect(getEnrichment(ctx)).toMatchObject({
      notice:
        'The violation check read 1,000 systems from offset 0 and found 1 with a current violation; systems from offset 1,000 on were not checked in this call.',
    });
    expect(second.items.map((s) => s.pwsid)).toEqual(['MI0001050']);
    expect(second).not.toHaveProperty('nextOffset');
    // 5 batches of 200 for the first 1,000 rows, plus 1 batch of 100 for the remaining 100 rows.
    expect(scopes.map((s) => ('pwsids' in s ? s.pwsids.length : 0))).toEqual([
      200, 200, 200, 200, 200, 100,
    ]);
    expect(urls.map(rangeOf)).toEqual(['1:1000', '1001:2000']);
  });

  it.each([
    ['no letter or digit', '...', 'unmatchable_filter'],
    ['a name too long for one request', 'A'.repeat(4050), 'filter_too_long'],
  ])('rejects a name with %s before any request', async (_, name, reason) => {
    const urls = stubFakeDmap({ 'sdwis.water_system': flintRows });

    await expect(
      makeService().searchWaterSystems({ name }, createMockContext()),
    ).rejects.toMatchObject({ code: JsonRpcErrorCode.ValidationError, data: { reason } });
    expect(urls).toEqual([]);
  });
});

describe('DmapService one-based row ranges', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('getTriReleases defaults to 25 filings, reading 26 rows and returning the next offset', async () => {
    const forms = Array.from({ length: 600 }, (_, i) => ({
      tri_facility_id: 'FAC1',
      cas_chem_name: `Chemical ${i + 1}`,
      reporting_year: '2022',
      form_type_ind: 'L',
    }));
    const urls = stubPagedDmapFetch([{ match: '/tri.tri_form_r_ez/', table: forms }]);

    const page = await makeService().getTriReleases({ facilityId: 'FAC1' }, createMockContext());

    expect(page.items).toHaveLength(25);
    expect(page.items.at(-1)?.chemicalName).toBe('Chemical 25');
    expect(page.nextOffset).toBe(25);
    expect(urls[0]).toContain('/1:26/json');
  });

  it('searchSuperfund returns the full limit for a state search', async () => {
    const sites = Array.from({ length: 10 }, (_, i) => ({
      site_id: `S${i + 1}`,
      name: `Site ${i + 1}`,
    }));
    const urls = stubPagedDmapFetch([{ match: '/sems.envirofacts_site/', table: sites }]);

    const result = await makeService().searchSuperfund(
      { state: 'WA', limit: 3 },
      createMockContext(),
    );

    expect(result.items.map((s) => s.siteId)).toEqual(['S1', 'S2', 'S3']);
    expect(result.nextOffset).toBe(3);
    expect(urls[0]).toContain(
      '/fk_ref_state_code/equals/WA/sort/sems.envirofacts_site.site_id:asc/1:4/json',
    );
  });

  it('searchSuperfund proximity scans the whole candidate page, its last row included', async () => {
    const farAway = { primary_latitude_decimal_val: 10, primary_longitude_decimal_val: 10 };
    const sites = Array.from({ length: 20 }, (_, i) => ({
      site_id: `S${i + 1}`,
      name: `Site ${i + 1}`,
      ...(i === 19
        ? { primary_latitude_decimal_val: 47.6, primary_longitude_decimal_val: -122.3 }
        : farAway),
    }));
    const urls = stubPagedDmapFetch([{ match: '/sems.envirofacts_site/', table: sites }]);

    const result = await makeService().searchSuperfund(
      { state: 'WA', latitude: 47.6, longitude: -122.3, radiusMiles: 5, limit: 2 },
      createMockContext(),
    );

    expect(result.items.map((s) => s.siteId)).toEqual(['S20']);
    expect(urls[0]).toContain('/1:500/json');
  });
});

/**
 * Alaska tri.tri_form_r_ez rows modeled on live DMAP captures (2026-10-16). In table order the
 * state's first rows are ALASKA PULP CORP's 1990s forms; the newest year on file is 2024.
 */
const AK_TABLES = {
  'tri.tri_form_r_ez': [
    triSearchRow(
      '1394085314363',
      '99835LSKPLMILE6',
      'ALASKA PULP CORP',
      'AK',
      'SITKA',
      'Polychlorinated biphenyls',
      1994,
    ),
    triSearchRow(
      '1392060208939',
      '99835LSKPLMILE6',
      'ALASKA PULP CORP',
      'AK',
      'SITKA',
      'Acetone',
      1992,
      {
        air_total_release: 750,
        fugitive_release_na: '0',
        total_on_site_release: 750,
        total_off_site_release: 0,
        total_on_off_site_release: 750,
      },
    ),
    triSearchRow(
      '1392060208941',
      '99835LSKPLMILE6',
      'ALASKA PULP CORP',
      'AK',
      'SITKA',
      'Ammonia',
      1992,
    ),
    triSearchRow(
      '1324222523654',
      '99752RDDGP90MIL',
      'RED DOG OPERATIONS',
      'AK',
      'NORTHWEST ARCTIC BOROUGH',
      'Lead compounds',
      2024,
    ),
    triSearchRow(
      '1324222523639',
      '99752RDDGP90MIL',
      'RED DOG OPERATIONS',
      'AK',
      'NORTHWEST ARCTIC BOROUGH',
      'Cyanide compounds',
      2024,
    ),
    triSearchRow(
      '1324222523641',
      '99752RDDGP90MIL',
      'RED DOG OPERATIONS',
      'AK',
      'NORTHWEST ARCTIC BOROUGH',
      'Ammonia',
      2024,
    ),
    triSearchRow(
      '1324222469734',
      '99901SCSTG1300S',
      'U.S. COAST GUARD BASE KETCHIKAN',
      'AK',
      'KETCHIKAN GATEWAY BOROUGH',
      'Lead',
      2024,
      {
        air_total_release: 0.5,
        stack_release_na: '0',
        total_on_site_release: 0.5,
        total_off_site_release: 0,
        total_on_off_site_release: 0.5,
      },
    ),
  ],
};

const NEWEST_FIRST_SORT =
  '/sort/tri.tri_form_r_ez.reporting_year:desc,tri.tri_form_r_ez.doc_ctrl_num:asc';

const BY_TOTAL_RELEASES_SORT =
  '/sort/tri.tri_form_r_ez.total_on_off_site_release:desc,tri.tri_form_r_ez.doc_ctrl_num:asc';

describe('DmapService.searchTriReleases result order', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const yearDoc = (r: { reportingYear: number; facilityId: string; chemicalName: string }) =>
    `${r.reportingYear} ${r.facilityId} ${r.chemicalName}`;

  it('without year returns the newest reporting years first, ties by submission number', async () => {
    const urls = stubFakeDmap(AK_TABLES);

    const { items: releases } = await makeService().searchTriReleases(
      { state: 'AK', limit: 6 },
      createMockContext(),
    );

    expect(releases.map(yearDoc)).toEqual([
      '2024 99901SCSTG1300S Lead',
      '2024 99752RDDGP90MIL Cyanide compounds',
      '2024 99752RDDGP90MIL Ammonia',
      '2024 99752RDDGP90MIL Lead compounds',
      '1994 99835LSKPLMILE6 Polychlorinated biphenyls',
      '1992 99835LSKPLMILE6 Acetone',
    ]);
    expect(urls).toEqual([
      `https://data.epa.gov/dmapservice/tri.tri_form_r_ez/state_abbr/equals/AK${NEWEST_FIRST_SORT}/1:7/json`,
    ]);
  });

  it('a smaller limit returns a prefix of a larger one', async () => {
    stubFakeDmap(AK_TABLES);
    const { items: first3 } = await makeService().searchTriReleases(
      { state: 'AK', limit: 3 },
      createMockContext(),
    );
    const { items: all } = await makeService().searchTriReleases(
      { state: 'AK', limit: 7 },
      createMockContext(),
    );

    expect(first3.map(yearDoc)).toEqual(all.slice(0, 3).map(yearDoc));
    const years = all.map((r) => r.reportingYear);
    expect(years).toEqual(years.toSorted((a, b) => b - a));
  });

  it('sorts after the county and chemical filters and before the row range', async () => {
    const urls = stubFakeDmap(AK_TABLES);

    const { items: releases } = await makeService().searchTriReleases(
      { state: 'AK', county: 'BOROUGH', chemicalName: 'lead', limit: 1 },
      createMockContext(),
    );

    expect(releases.map(yearDoc)).toEqual(['2024 99901SCSTG1300S Lead']);
    expect(urls).toEqual([
      `https://data.epa.gov/dmapservice/tri.tri_form_r_ez/state_abbr/equals/AK/and/county_name/contains/BOROUGH/and/cas_chem_name/contains/lead${NEWEST_FIRST_SORT}/1:2/json`,
    ]);
  });

  it('with year sorts on the submission number instead of keeping table order', async () => {
    const urls = stubFakeDmap(AK_TABLES);

    const { items: releases } = await makeService().searchTriReleases(
      { state: 'AK', year: 2024, limit: 5 },
      createMockContext(),
    );

    expect(releases.map(yearDoc)).toEqual([
      '2024 99901SCSTG1300S Lead',
      '2024 99752RDDGP90MIL Cyanide compounds',
      '2024 99752RDDGP90MIL Ammonia',
      '2024 99752RDDGP90MIL Lead compounds',
    ]);
    expect(urls).toEqual([
      `https://data.epa.gov/dmapservice/tri.tri_form_r_ez/state_abbr/equals/AK/and/reporting_year/equals/2024${NEWEST_FIRST_SORT}/1:6/json`,
    ]);
  });

  it('adds the breakdown from the same single request', async () => {
    const urls = stubFakeDmap(AK_TABLES);

    const { items: releases } = await makeService().searchTriReleases(
      { state: 'AK', limit: 1, includeReleaseBreakdown: true },
      createMockContext(),
    );

    expect(releases).toEqual([
      {
        facilityId: '99901SCSTG1300S',
        facilityName: 'U.S. COAST GUARD BASE KETCHIKAN',
        countyName: 'KETCHIKAN GATEWAY BOROUGH',
        chemicalName: 'Lead',
        reportingYear: 2024,
        releasesToAirInLbs: 0.5,
        totalOnSiteReleasesInLbs: 0.5,
        offSiteReleasesInLbs: 0,
        totalReleasesInLbs: 0.5,
      },
    ]);
    expect(urls).toHaveLength(1);
  });

  it('carries the newest-first records on both tool surfaces', async () => {
    initDmapService({} as AppConfig, {} as StorageService);
    stubFakeDmap(AK_TABLES);

    const call = await runToolContract(triSearchReleasesTool, { state: 'AK', limit: 2 });

    expect(call.isError).toBeFalsy();
    const structured = call.structuredContent as { releases: Array<Record<string, unknown>> };
    expect(structured.releases.map((r) => r.reportingYear)).toEqual([2024, 2024]);
    const text = textOf(call.content);
    const headings = text.split('\n').filter((line) => line.startsWith('### '));
    expect(headings).toEqual([
      '### Lead — U.S. COAST GUARD BASE KETCHIKAN (99901SCSTG1300S) (2024)',
      '### Cyanide compounds — RED DOG OPERATIONS (99752RDDGP90MIL) (2024)',
    ]);
  });
});

describe('DmapService TRI paging', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const docsOf = (releases: unknown[], tables: Record<string, DmapRow[]>) =>
    releases.map((release) => {
      const { facilityId, chemicalName, reportingYear } = release as Record<string, unknown>;
      return tables['tri.tri_form_r_ez']!.find(
        (form) =>
          form.tri_facility_id === facilityId &&
          form.cas_chem_name === chemicalName &&
          Number(form.reporting_year) === reportingYear,
      )?.doc_ctrl_num;
    });
  const rangeOf = (url: string) => /\/(\d+:\d+)\/json$/.exec(url)?.[1];

  it('searchTriReleases reads offset+1 through offset+limit+1 and returns nextOffset only while records follow', async () => {
    const urls = stubFakeDmap(AK_TABLES);
    const service = makeService();
    const all = await service.searchTriReleases({ state: 'AK', limit: 7 }, createMockContext());
    expect(all.items).toHaveLength(7);
    expect(all).not.toHaveProperty('nextOffset');

    const pages = [];
    for (const offset of [0, 3, 6, 7, 40]) {
      pages.push(
        await service.searchTriReleases({ state: 'AK', offset, limit: 3 }, createMockContext()),
      );
    }

    expect(urls.slice(1).map(rangeOf)).toEqual(['1:4', '4:7', '7:10', '8:11', '41:44']);
    expect(urls[1]).toBe(
      `https://data.epa.gov/dmapservice/tri.tri_form_r_ez/state_abbr/equals/AK${NEWEST_FIRST_SORT}/1:4/json`,
    );
    expect(pages.map((page) => page.nextOffset)).toEqual([3, 6, undefined, undefined, undefined]);
    expect(pages.map((page) => page.items.length)).toEqual([3, 3, 1, 0, 0]);
    expect(
      docsOf(
        pages.flatMap((page) => page.items),
        AK_TABLES,
      ),
    ).toEqual(docsOf(all.items, AK_TABLES));
  });

  it('searchTriReleases sorts a single-year search on the submission number too', async () => {
    const urls = stubFakeDmap(AK_TABLES);

    const page = await makeService().searchTriReleases(
      { state: 'AK', year: 2024, offset: 1, limit: 2 },
      createMockContext(),
    );

    expect(urls).toEqual([
      `https://data.epa.gov/dmapservice/tri.tri_form_r_ez/state_abbr/equals/AK/and/reporting_year/equals/2024${NEWEST_FIRST_SORT}/2:4/json`,
    ]);
    expect(docsOf(page.items, AK_TABLES)).toEqual(['1324222523639', '1324222523641']);
    expect(page.nextOffset).toBe(3);
  });

  it('getTriReleases pages a facility newest first in one request per page', async () => {
    const forms = Array.from({ length: 7 }, (_, n) =>
      triForm(`D${n}`, '47635RCKPR2791N', `Chemical ${n}`, 2020 + n, {
        air_total_release: n,
        stack_release_na: '0',
        total_on_site_release: n,
      }),
    );
    const urls = stubFakeDmap({ 'tri.tri_form_r_ez': forms });
    const service = makeService();

    const first = await service.getTriReleases(
      { facilityId: '47635RCKPR2791N', limit: 5 },
      createMockContext(),
    );
    const second = await service.getTriReleases(
      { facilityId: '47635RCKPR2791N', offset: 5, limit: 5 },
      createMockContext(),
    );
    const pastEnd = await service.getTriReleases(
      { facilityId: '47635RCKPR2791N', offset: 7, limit: 5 },
      createMockContext(),
    );

    expect(first.items.map((r) => r.reportingYear)).toEqual([2026, 2025, 2024, 2023, 2022]);
    expect(first.items.map((r) => r.releasesToAirInLbs)).toEqual([6, 5, 4, 3, 2]);
    expect(first.nextOffset).toBe(5);
    expect(second.items.map((r) => r.reportingYear)).toEqual([2021, 2020]);
    expect(second).not.toHaveProperty('nextOffset');
    expect(pastEnd).toEqual({ items: [] });
    expect(urls).toHaveLength(3);
    expect(urls.map(rangeOf)).toEqual(['1:6', '6:11', '8:13']);
    expect(urls[0]).toContain(`${NEWEST_FIRST_SORT}/1:6/json`);
  });

  it('getTriReleases sorts a single-year lookup on the submission number too', async () => {
    const urls = stubFakeDmap({ 'tri.tri_form_r_ez': [] });

    await makeService().getTriReleases({ facilityId: 'FAC', year: 2022 }, createMockContext());

    expect(urls).toEqual([
      `https://data.epa.gov/dmapservice/tri.tri_form_r_ez/tri_facility_id/equals/FAC/and/reporting_year/equals/2022${NEWEST_FIRST_SORT}/1:26/json`,
    ]);
  });

  /**
   * One facility-year in submission order: an exact "C.I." name, 149 wildcard near-variants
   * (C_I_ also matches CHIC), then two more exact names.
   */
  const ciForms = () => [
    triForm('D000', BOEING, 'C.I. Red', 2023),
    ...Array.from({ length: 149 }, (_, n) =>
      triForm(`D${String(n + 1).padStart(3, '0')}`, BOEING, 'CHIC SOLVENT', 2023),
    ),
    triForm('D150', BOEING, 'C.I. Blue', 2023),
    triForm('D151', BOEING, 'C.I. Green', 2023),
  ];

  it('continues a punctuated filter from the next upstream position, past the rows it dropped', async () => {
    const urls = stubFakeDmap({ 'tri.tri_form_r_ez': ciForms() });
    const service = makeService();
    const lookup = (offset: number) =>
      service.getTriReleases(
        { facilityId: BOEING, chemicalName: 'C.I.', offset, limit: 1 },
        createMockContext(),
      );

    const first = await lookup(0);
    const second = await lookup(first.nextOffset!);
    const third = await lookup(second.nextOffset!);

    expect([first, second, third].map((page) => chemicalsOf(page.items))).toEqual([
      ['C.I. Red'],
      ['C.I. Blue'],
      ['C.I. Green'],
    ]);
    expect([first.nextOffset, second.nextOffset, third.nextOffset]).toEqual([150, 151, undefined]);
    expect(urls.map(rangeOf)).toEqual(['1:100', '101:200', '151:250', '152:251']);
  });

  it('a punctuated walk cut short by its page limit returns where it stopped, with the notice', async () => {
    const forms = [
      ...Array.from({ length: 400 }, (_, n) =>
        triForm(`D${String(n).padStart(3, '0')}`, BOEING, 'CHIC SOLVENT', 2023),
      ),
      triForm('D400', BOEING, 'C.I. Blue', 2023),
    ];
    stubFakeDmap({ 'tri.tri_form_r_ez': forms });
    const ctx = createMockContext();

    const page = await makeService().getTriReleases(
      { facilityId: BOEING, chemicalName: 'C.I.', offset: 50, limit: 5 },
      ctx,
    );

    expect(page).toEqual({ items: [], nextOffset: 350 });
    expect(getEnrichment(ctx)).toEqual({
      notice:
        '"C.I." was searched with a one-character wildcard in place of punctuation, and the 300 rows matching the wildcard after offset 50 held 0 matches spelled as given, so more may exist past them. Narrow the search with other filters or more of the text.',
    });
  });

  it('a punctuated page that finds limit+1 matches stops there and adds no notice', async () => {
    const forms = Array.from({ length: 600 }, (_, n) =>
      triForm(`D${String(n).padStart(3, '0')}`, BOEING, `C.I. Dye ${n}`, 2023),
    );
    const urls = stubFakeDmap({ 'tri.tri_form_r_ez': forms });
    const ctx = createMockContext();

    const page = await makeService().getTriReleases(
      { facilityId: BOEING, chemicalName: 'C.I.', limit: 500 },
      ctx,
    );

    expect(page.items).toHaveLength(500);
    expect(page.nextOffset).toBe(500);
    expect(urls.map(rangeOf)).toEqual(['1:501']);
    expect(getEnrichment(ctx)).toEqual({});
  });
});

describe('DmapService TRI release totals and facility identifiers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns EPA on-site, off-site, combined totals, media, and one-time quantity on getTriReleases', async () => {
    stubFakeDmap({
      'tri.tri_form_r_ez': [
        { ...ROCKPORT_BARIUM_FORM, one_time_release_qty: 12, one_time_release_qty_na: '0' },
      ],
    });

    const { items } = await makeService().getTriReleases(
      { facilityId: '47635RCKPR2791N', year: 2022 },
      createMockContext(),
    );

    expect(items).toEqual([
      {
        facilityId: '47635RCKPR2791N',
        chemicalName: ROCKPORT_BARIUM_FORM.cas_chem_name,
        chemicalId: 'N040',
        reportingYear: 2022,
        oneTimeReleaseInLbs: 12,
        releasesToAirInLbs: 552,
        releasesToWaterInLbs: 1100,
        releasesToLandInLbs: 955005,
        totalOnSiteReleasesInLbs: 956657,
        offSiteReleasesInLbs: 0,
        totalReleasesInLbs: 956657,
      },
    ]);
  });

  it('returns Registry ID, parent company, and EPA totals by default on searchTriReleases in 1 request', async () => {
    const urls = stubFakeDmap({
      'tri.tri_form_r_ez': [
        triSearchRow(
          'D1',
          '9867WSNRWD1981S',
          'WOODLAND USNR LLC',
          'WA',
          'COWLITZ',
          'Chromium',
          2022,
          {
            epa_registry_id: '110070322017',
            standardized_parent_company: 'WOOD TECHNOLOGIES INTERNATIONAL',
            air_total_release: 4,
            stack_release_na: '0',
            total_on_site_release: 4,
            total_off_site_release: 10,
            total_on_off_site_release: 14,
          },
        ),
        triSearchRow('D2', '98421STMPS', 'NO PARENT PLANT', 'WA', 'PIERCE', 'Lead', 2022, {
          epa_registry_id: '110000460402',
          standardized_parent_company: 'NA',
        }),
        triSearchRow('D3', '98001OLDPL', 'UNREGISTERED PLANT', 'WA', 'KING', 'Zinc', 2022, {
          epa_registry_id: null,
          standardized_parent_company: null,
        }),
      ],
    });

    const { items } = await makeService().searchTriReleases(
      { state: 'WA', year: 2022 },
      createMockContext(),
    );

    expect(urls).toHaveLength(1);
    expect(items).toEqual([
      {
        facilityId: '9867WSNRWD1981S',
        facilityName: 'WOODLAND USNR LLC',
        countyName: 'COWLITZ',
        registryId: '110070322017',
        parentCompany: 'WOOD TECHNOLOGIES INTERNATIONAL',
        chemicalName: 'Chromium',
        reportingYear: 2022,
        totalOnSiteReleasesInLbs: 4,
        offSiteReleasesInLbs: 10,
        totalReleasesInLbs: 14,
      },
      {
        facilityId: '98421STMPS',
        facilityName: 'NO PARENT PLANT',
        countyName: 'PIERCE',
        registryId: '110000460402',
        chemicalName: 'Lead',
        reportingYear: 2022,
      },
      {
        facilityId: '98001OLDPL',
        facilityName: 'UNREGISTERED PLANT',
        countyName: 'KING',
        chemicalName: 'Zinc',
        reportingYear: 2022,
      },
    ]);
  });

  it('a search without breakdown carries EPA totals by default and adds media only with breakdown', async () => {
    const urls = stubFakeDmap({ 'tri.tri_form_r_ez': [ROCKPORT_BARIUM_FORM] });
    const service = makeService();

    const without = await service.searchTriReleases({ state: 'IN' }, createMockContext());
    const withBreakdown = await service.searchTriReleases(
      { state: 'IN', includeReleaseBreakdown: true },
      createMockContext(),
    );

    expect(urls).toHaveLength(2);
    expect(without.items[0]).toMatchObject({
      totalOnSiteReleasesInLbs: 956657,
      offSiteReleasesInLbs: 0,
      totalReleasesInLbs: 956657,
    });
    expect(without.items[0]).not.toHaveProperty('releasesToAirInLbs');
    expect(withBreakdown.items[0]).toMatchObject({
      releasesToAirInLbs: 552,
      releasesToWaterInLbs: 1100,
      releasesToLandInLbs: 955005,
      totalOnSiteReleasesInLbs: 956657,
    });
  });
});

const BOEING = '98108THBNG7500E';

/**
 * The Boeing Field facility (98108THBNG7500E) in tri.tri_form_r_ez shape: 375 filings by default.
 */
function boeingTables(count = 375): Record<string, DmapRow[]> {
  const middle = Array.from({ length: count - 2 }, (_, n) =>
    triSearchRow(
      `13980${String(n + 1).padStart(8, '0')}`,
      BOEING,
      'BOEING FIELD',
      'WA',
      'KING',
      `Chemical ${n + 1}`,
      2005,
      {
        air_total_release: n + 1,
        stack_release_na: '0',
        total_on_site_release: n + 1,
        total_off_site_release: 0,
        total_on_off_site_release: n + 1,
      },
    ),
  );
  const forms = [
    triSearchRow('1397110322979', BOEING, 'BOEING FIELD', 'WA', 'KING', 'Toluene', 1997, {
      air_total_release: 0,
      stack_release_na: '0',
      fugitive_release_na: '0',
      fugitive_release_range_code: '3',
      water_total_release: 0,
      water_release_na_1: '1',
      uninj_i_release_na: '1',
      total_on_site_release: 0,
      total_off_site_release: 0,
      total_on_off_site_release: 0,
    }),
    ...middle,
    triSearchRow('1324222981425', BOEING, 'BOEING FIELD', 'WA', 'KING', 'Naphthalene', 2024, {
      air_total_release: 18.81,
      fugitive_release_na: '0',
      stack_release_na: '0',
      water_total_release: 0,
      water_release_na_1: '0',
      sub_surf_imp_release_na: '1',
      uninj_i_release_na: '1',
      total_on_site_release: 18.81,
      total_off_site_release: 0,
      total_on_off_site_release: 18.81,
    }),
  ];
  return { 'tri.tri_form_r_ez': forms };
}

describe('DmapService TRI single-request facility and search pages', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('serves a 375-form or 699-form facility with breakdown in a single upstream request', async () => {
    for (const count of [375, 699]) {
      vi.restoreAllMocks();
      const urls = stubFakeDmap(boeingTables(count));

      const { items: releases } = await makeService().getTriReleases(
        { facilityId: BOEING, limit: count },
        createMockContext(),
      );

      expect(urls).toHaveLength(1);
      expect(urls[0]).toContain('/tri.tri_form_r_ez/');
      expect(releases).toHaveLength(count);
      expect(releases[0]).toEqual({
        facilityId: BOEING,
        chemicalName: 'Naphthalene',
        reportingYear: 2024,
        releasesToAirInLbs: 18.81,
        releasesToWaterInLbs: 0,
        totalOnSiteReleasesInLbs: 18.81,
        offSiteReleasesInLbs: 0,
        totalReleasesInLbs: 18.81,
      });
      expect(releases.at(-1)).toEqual({
        facilityId: BOEING,
        chemicalName: 'Toluene',
        reportingYear: 1997,
        releasesToAirInLbs: 0,
        totalOnSiteReleasesInLbs: 0,
        offSiteReleasesInLbs: 0,
        totalReleasesInLbs: 0,
        includesRangeEstimate: true,
      });
    }
  });

  it('epa_tri_get_facility_releases returns a many-form facility with its breakdown on both surfaces', async () => {
    initDmapService({} as AppConfig, {} as StorageService);
    const urls = stubFakeDmap(boeingTables());

    const call = await runToolContract(triGetFacilityReleasesTool, {
      facility_id: BOEING,
      limit: 699,
    });

    expect(call.isError).toBeFalsy();
    expect(urls).toHaveLength(1);
    const structured = call.structuredContent as { releases: Array<Record<string, unknown>> };
    expect(structured.releases).toHaveLength(375);
    expect(structured.releases[0]).toEqual({
      facilityId: BOEING,
      chemicalName: 'Naphthalene',
      reportingYear: 2024,
      releasesToAirInLbs: 18.81,
      releasesToWaterInLbs: 0,
      totalOnSiteReleasesInLbs: 18.81,
      offSiteReleasesInLbs: 0,
      totalReleasesInLbs: 18.81,
    });
    const text = textOf(call.content);
    expect(text).toContain('**Total On-Site Releases:** 18.81 lbs');
    expect(text).toContain('**Off-Site Releases:** 0 lbs');
    expect(text).toContain('**Total Releases:** 18.81 lbs');
    expect(text).toContain('**Records:** 375');
    const naphthalene = text.split('\n### ').find((s) => s.startsWith('Naphthalene (2024)'));
    expect(naphthalene).toContain('**Air Releases:** 18.81 lbs');
    expect(naphthalene).toContain('**Water Releases:** 0 lbs');
  });

  it('a 200-record search with the breakdown stays in 1 upstream request', async () => {
    const urls = stubFakeDmap(boeingTables(200));

    const { items: releases } = await makeService().searchTriReleases(
      { state: 'WA', limit: 200, includeReleaseBreakdown: true },
      createMockContext(),
    );

    expect(urls).toHaveLength(1);
    expect(releases).toHaveLength(200);
    expect(releases[0]).toMatchObject({ chemicalName: 'Naphthalene', releasesToAirInLbs: 18.81 });
  });

  it('retries a transient 503 on tri.tri_form_r_ez and returns the rows', async () => {
    vi.useFakeTimers();
    let failed = false;
    const urls = stubFakeDmap(boeingTables(), async () => {
      if (!failed) {
        failed = true;
        return new Response('upstream busy', { status: 503 });
      }
      return;
    });

    const pending = makeService().getTriReleases({ facilityId: BOEING }, createMockContext());
    await vi.runAllTimersAsync();
    const { items: releases } = await pending;

    expect(urls).toHaveLength(2);
    expect(releases[0]).toMatchObject({ releasesToAirInLbs: 18.81 });
  });

  it('settles a hung TRI lookup as a Timeout under the 60-second client timeout', async () => {
    vi.useFakeTimers();
    stubFakeDmap(boeingTables(), (_url, signal) => hang(signal));

    let settled: unknown;
    const pending = makeService()
      .getTriReleases({ facilityId: BOEING }, createMockContext())
      .then(
        () => {
          settled = 'resolved';
        },
        (error: unknown) => {
          settled = error;
        },
      );
    await vi.advanceTimersByTimeAsync(55_000);
    await pending;

    expect(settled).toMatchObject({
      code: JsonRpcErrorCode.Timeout,
      message:
        'DMAP did not finish the TRI release lookup within 50 seconds. Narrow it with year or chemical_name, or call again later.',
      data: { reason: 'retry_deadline_exceeded', deadlineMs: 50_000 },
    });
  });

  it('carries the narrowing Timeout on both surfaces of epa_tri_get_facility_releases', async () => {
    vi.useFakeTimers();
    initDmapService({} as AppConfig, {} as StorageService);
    stubFakeDmap({}, (_url, signal) => hang(signal));

    let call: Awaited<ReturnType<typeof runToolContract>> | undefined;
    const pending = runToolContract(triGetFacilityReleasesTool, { facility_id: BOEING }).then(
      (result) => {
        call = result;
      },
    );
    await vi.advanceTimersByTimeAsync(55_000);
    await pending;

    expect(call?.isError).toBe(true);
    expect(call?.structuredContent).toMatchObject({
      error: { code: JsonRpcErrorCode.Timeout, data: { reason: 'retry_deadline_exceeded' } },
    });
    const text = call && textOf(call.content);
    expect(text).toContain('Narrow it with year or chemical_name, or call again later.');
  });

  it('rejects with the cancellation when the caller aborts mid-request', async () => {
    const controller = new AbortController();
    stubFakeDmap(boeingTables(), abortWhileInFlight(controller));

    const call = makeService().getTriReleases(
      { facilityId: BOEING },
      createMockContext({ signal: controller.signal }),
    );

    await expect(call).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('reports a DMAP HTTP 400 as this server failing, after exactly one request', async () => {
    initDmapService({} as AppConfig, {} as StorageService);
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => requestLineTooLarge(5313));

    const call = await runToolContract(triGetFacilityReleasesTool, { facility_id: BOEING });

    expect(call.isError).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(call.structuredContent).toMatchObject({
      error: { code: JsonRpcErrorCode.InternalError },
    });
    const text = textOf(call.content);
    expect(text).toContain('DMAP returned HTTP 400');
  });
});

/**
 * tri.tri_form_r_ez rows whose chemical names (live TRI names, tri.tri_chem_info 2026-10-16) carry
 * the characters DMAP cannot take in a path: commas, an apostrophe, brackets, Greek letters.
 */
const PUNCTUATED_TABLES = {
  'tri.tri_form_r_ez': [
    triSearchRow(
      '1322220000001',
      '77001HSTNP100MA',
      'HOUSTON PLANT',
      'TX',
      'HARRIS',
      '1,1,1-Trichloroethane',
      2022,
    ),
    triSearchRow(
      '1322220000002',
      '77001HSTNP100MA',
      'HOUSTON PLANT',
      'TX',
      'HARRIS',
      '1,2,4-Trimethylbenzene',
      2022,
    ),
    triSearchRow(
      '1322220000003',
      '77001HSTNP100MA',
      'HOUSTON PLANT',
      'TX',
      'HARRIS',
      '1,3-Butadiene',
      2022,
    ),
    triSearchRow(
      '1322220000004',
      '77001HSTNP100MA',
      'HOUSTON PLANT',
      'TX',
      'HARRIS',
      "Michler's ketone",
      2022,
    ),
    triSearchRow(
      '1322220000005',
      '77001HSTNP100MA',
      'HOUSTON PLANT',
      'TX',
      'HARRIS',
      'Benzo[g,h,i]perylene',
      2022,
    ),
    triSearchRow(
      '1322220000006',
      '77001HSTNP100MA',
      'HOUSTON PLANT',
      'TX',
      'HARRIS',
      'Thiols, C4-10, γ-ω-perfluoro',
      2022,
    ),
    triSearchRow(
      '1322220000007',
      '20743PRNCG1500W',
      'PRINCE GEORGES PLANT',
      'MD',
      "PRINCE GEORGE'S",
      'Lead',
      2022,
    ),
    triSearchRow(
      '1322220000008',
      '20744VRNTB2200W',
      'VARIANT PLANT',
      'MD',
      'PRINCE GEORGE S',
      'Lead',
      2022,
    ),
    triSearchRow(
      '1322220000009',
      '20745OTHR00000W',
      'OTHER PLANT',
      'MD',
      'PRINCE WILLIAM',
      'Lead',
      2022,
    ),
  ],
};

/** The notice a wildcarded text filter carries when its page limit ends the walk short. */
const WILDCARD_CAP_NOTICE = (text: string, rowsRead: number, kept: number) =>
  `"${text}" was searched with a one-character wildcard in place of punctuation, and the first ${rowsRead.toLocaleString('en-US')} rows matching the wildcard held ${kept} ${kept === 1 ? 'match' : 'matches'} spelled as given, so more may exist past them. Narrow the search with other filters or more of the text.`;

/** The notice a place-variant probe carries when its page limit ends the walk short. */
const PLACE_CAP_NOTICE = (text: string, rowsRead: number, kept: number) =>
  `"${text}" was searched by a distinctive word to match spelling variants, and the first ${rowsRead.toLocaleString('en-US')} rows matching its distinctive word held ${kept} ${kept === 1 ? 'match' : 'matches'}, so more may exist past them. Continue from nextOffset or narrow the search with other filters.`;

/** A sems.envirofacts_site row. */
function semsSite(id: string, city: string, state = 'ID'): DmapRow {
  return { site_id: id, name: `SITE ${id}`, city_name: city, fk_ref_state_code: state };
}

const chemicalsOf = (releases: Array<{ chemicalName: string }>) =>
  releases.map((r) => r.chemicalName);

describe('DmapService text filters DMAP cannot carry in a URL path', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('matches a chemical name with commas exactly, not just its text before the first comma', async () => {
    const urls = stubFakeDmap(PUNCTUATED_TABLES);

    const { items: releases } = await makeService().searchTriReleases(
      { state: 'TX', year: 2022, chemicalName: '1,3-Butadiene', limit: 5 },
      createMockContext(),
    );

    expect(chemicalsOf(releases)).toEqual(['1,3-Butadiene']);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain('/and/cas_chem_name/contains/1_3-Butadiene/');
  });

  it.each([
    ["Michler's ketone", "Michler's ketone", 'Michler_s%20ketone'],
    ['benzo[g,h,i]PERYLENE', 'Benzo[g,h,i]perylene', 'benzo_g_h_i_PERYLENE'],
    ['γ-ω-perfluoro', 'Thiols, C4-10, γ-ω-perfluoro', '_-_-perfluoro'],
  ])(
    'finds "%s" in one request through a one-character wildcard',
    async (input, chemical, sent) => {
      const urls = stubFakeDmap(PUNCTUATED_TABLES);

      const { items: releases } = await makeService().getTriReleases(
        { facilityId: '77001HSTNP100MA', chemicalName: input },
        createMockContext(),
      );

      expect(chemicalsOf(releases)).toEqual([chemical]);
      expect(urls[0]).toContain(`/cas_chem_name/contains/${sent}/`);
      expect(urls.filter((u) => u.includes('/tri.tri_form_r_ez/'))).toHaveLength(1);
    },
  );

  it('matches county spelling variants and drops unrelated counties sharing the probe word', async () => {
    const urls = stubFakeDmap(PUNCTUATED_TABLES);

    const { items: releases } = await makeService().searchTriReleases(
      { state: 'MD', county: "PRINCE GEORGE'S", year: 2022, limit: 5 },
      createMockContext(),
    );

    expect(releases.map((r) => r.countyName)).toEqual(["PRINCE GEORGE'S", 'PRINCE GEORGE S']);
    expect(urls[0]).toContain('/county_name/contains/PRINCE/');
  });

  it('epa_tri_search_releases carries an apostrophe search on both surfaces', async () => {
    initDmapService({} as AppConfig, {} as StorageService);
    stubFakeDmap(PUNCTUATED_TABLES);

    const call = await runToolContract(triSearchReleasesTool, {
      state: 'TX',
      chemical_name: "Michler's ketone",
    });

    expect(call.isError).toBeFalsy();
    const structured = call.structuredContent as { releases: Array<Record<string, unknown>> };
    expect(structured.releases.map((r) => r.chemicalName)).toEqual(["Michler's ketone"]);
    const text = textOf(call.content);
    expect(text).toContain("### Michler's ketone — HOUSTON PLANT (77001HSTNP100MA) (2022)");
  });

  it('reads the next page when the place check drops non-matching rows from a full page', async () => {
    const sites = [
      ...Array.from({ length: 99 }, (_, n) => semsSite(`V${n}`, 'COEUR LAKE')),
      semsSite('X1', "COEUR D'ALENE"),
      semsSite('X2', 'COEUR D ALENE'),
      semsSite('X3', "COEUR D'ALENE"),
    ];
    const urls = stubFakeDmap({ 'sems.envirofacts_site': sites });

    const result = await makeService().searchSuperfund(
      { state: 'ID', city: "Coeur d'Alene", limit: 2 },
      createMockContext(),
    );

    expect(result.items.map((s) => s.siteId)).toEqual(['X1', 'X2']);
    expect(result.nextOffset).toBe(101);
    expect(urls.map((u) => /\/(\d+:\d+)\/json$/.exec(u)?.[1])).toEqual(['1:100', '101:200']);
    expect(urls[0]).toContain('/city_name/contains/Coeur/');
  });

  it('reads at most three pages of non-matches, says more matches may exist, and continues after them', async () => {
    const sites = [
      ...Array.from({ length: 300 }, (_, n) => semsSite(`V${n}`, 'COEUR LAKE')),
      semsSite('X1', "COEUR D'ALENE"),
    ];
    const urls = stubFakeDmap({ 'sems.envirofacts_site': sites });
    const ctx = createMockContext();

    const result = await makeService().searchSuperfund(
      { state: 'ID', city: "Coeur d'Alene", limit: 5 },
      ctx,
    );

    expect(result).toEqual({ items: [], nextOffset: 300 });
    expect(urls).toHaveLength(3);
    expect(getEnrichment(ctx)).toEqual({ notice: PLACE_CAP_NOTICE("Coeur d'Alene", 300, 0) });
  });

  it('adds no notice when DMAP runs out of candidate rows before the page limit', async () => {
    const sites = [
      ...Array.from({ length: 150 }, (_, n) => semsSite(`V${n}`, 'COEUR LAKE')),
      semsSite('X1', "COEUR D'ALENE"),
    ];
    stubFakeDmap({ 'sems.envirofacts_site': sites });
    const ctx = createMockContext();

    const result = await makeService().searchSuperfund(
      { state: 'ID', city: "Coeur d'Alene", limit: 5 },
      ctx,
    );

    expect(result).toEqual({ items: [expect.objectContaining({ siteId: 'X1' })] });
    expect(getEnrichment(ctx)).not.toHaveProperty('notice');
  });

  it('adds no notice when the matches fill the limit within the page limit', async () => {
    // limit 1 reads one match past it, so X2 must also sit within the third page.
    const sites = [
      ...Array.from({ length: 298 }, (_, n) => semsSite(`V${n}`, 'COEUR LAKE')),
      semsSite('X1', "COEUR D'ALENE"),
      semsSite('X2', "COEUR D'ALENE"),
    ];
    const urls = stubFakeDmap({ 'sems.envirofacts_site': sites });
    const ctx = createMockContext();

    const result = await makeService().searchSuperfund(
      { state: 'ID', city: "Coeur d'Alene", limit: 1 },
      ctx,
    );

    expect(result.items.map((s) => s.siteId)).toEqual(['X1']);
    expect(result.nextOffset).toBe(299);
    expect(urls).toHaveLength(3);
    expect(getEnrichment(ctx)).not.toHaveProperty('notice');
  });

  it('epa_tri_search_releases discloses a wildcard walk cut short, beside the records it found', async () => {
    initDmapService({} as AppConfig, {} as StorageService);
    // Live 2026-10-16: TX "C.I." reads three pages of C_I_ wildcard rows and keeps 3 records.
    const forms = [
      triSearchRow(
        '1322220000001',
        '77001HSTNP100MA',
        'HOUSTON PLANT',
        'TX',
        'HARRIS',
        'C.I. Food Red 15',
        2024,
      ),
      ...Array.from({ length: 300 }, (_, n) =>
        triSearchRow(
          `13222201${String(n).padStart(5, '0')}`,
          '77001HSTNP100MA',
          'HOUSTON PLANT',
          'TX',
          'HARRIS',
          'CHIC SOLVENT',
          2023,
        ),
      ),
      triSearchRow(
        '1322220099999',
        '77001HSTNP100MA',
        'HOUSTON PLANT',
        'TX',
        'HARRIS',
        'C.I. Solvent Yellow 34',
        2022,
      ),
    ];
    stubFakeDmap({ 'tri.tri_form_r_ez': forms });

    const call = await runToolContract(triSearchReleasesTool, {
      state: 'TX',
      chemical_name: 'C.I.',
    });

    expect(call.isError).toBeFalsy();
    const notice = WILDCARD_CAP_NOTICE('C.I.', 300, 1);
    const structured = call.structuredContent as {
      releases: Array<{ chemicalName: string }>;
      notice?: string;
    };
    expect(structured.releases.map((r) => r.chemicalName)).toEqual(['C.I. Food Red 15']);
    expect(structured.notice).toBe(notice);
    const text = textOf(call.content);
    expect(text).toContain(notice);
    expect(text).toContain('### C.I. Food Red 15 — HOUSTON PLANT (77001HSTNP100MA) (2024)');
  });

  it('epa_tri_get_facility_releases discloses a wildcard walk cut short on both surfaces', async () => {
    initDmapService({} as AppConfig, {} as StorageService);
    // A 500-filing page walks 501-row pages; 1,600 near-variants outlast all three.
    const forms = Array.from({ length: 1600 }, (_, n) =>
      triForm(`1322230${String(n).padStart(6, '0')}`, BOEING, 'CHIC SOLVENT', 2023),
    );
    const urls = stubFakeDmap({ 'tri.tri_form_r_ez': forms });

    const call = await runToolContract(triGetFacilityReleasesTool, {
      facility_id: BOEING,
      chemical_name: 'C.I.',
      limit: 500,
    });

    expect(call.isError).toBeFalsy();
    expect(urls.map((u) => /\/(\d+:\d+)\/json$/.exec(u)?.[1])).toEqual([
      '1:501',
      '502:1002',
      '1003:1503',
    ]);
    const notice = WILDCARD_CAP_NOTICE('C.I.', 1503, 0);
    const structured = call.structuredContent as { releases: unknown[]; notice?: string };
    expect(structured.releases).toEqual([]);
    expect(structured.notice).toBe(notice);
    // The walk stopped before DMAP ran out, so the next page starts where it stopped.
    expect(structured).toMatchObject({ nextOffset: 1503 });
    const text = textOf(call.content);
    expect(text).toContain(notice);
    expect(text).toContain('offset 1503');
    expect(text).not.toContain('No TRI releases found');
  });

  it('epa_superfund_search_sites discloses a place-variant walk cut short on both surfaces', async () => {
    initDmapService({} as AppConfig, {} as StorageService);
    const sites = [
      ...Array.from({ length: 300 }, (_, n) => semsSite(`V${n}`, 'COEUR LAKE')),
      semsSite('X1', "COEUR D'ALENE"),
    ];
    stubFakeDmap({ 'sems.envirofacts_site': sites });

    const call = await runToolContract(superfundSearchSitesTool, {
      state: 'ID',
      city: "Coeur d'Alene",
      limit: 5,
    });

    expect(call.isError).toBeFalsy();
    const notice = PLACE_CAP_NOTICE("Coeur d'Alene", 300, 0);
    const structured = call.structuredContent as {
      sites: unknown[];
      notice?: string;
      nextOffset?: number;
      effectiveQuery?: string;
    };
    expect(structured.sites).toEqual([]);
    expect(structured.notice).toBe(notice);
    // The walk stopped before DMAP ran out, so the next page starts where it stopped.
    expect(structured.nextOffset).toBe(300);
    expect(structured.effectiveQuery).toBe(
      "state=ID; city contains Coeur d'Alene, matching spacing/punctuation variants",
    );
    const text = textOf(call.content);
    expect(text).toContain(notice);
    expect(text).toContain('offset 300');
    expect(text).not.toContain('No Superfund sites found.');
  });

  it('matches a literal underscore as written, not as a one-character wildcard', async () => {
    const tables = {
      'tri.tri_form_r_ez': [
        triForm('1322220000011', '77001HSTNP100MA', 'C112 resin', 2022),
        triForm('1322220000012', '77001HSTNP100MA', 'C_12 resin', 2022),
      ],
    };
    const urls = stubFakeDmap(tables);

    const { items: releases } = await makeService().getTriReleases(
      { facilityId: '77001HSTNP100MA', chemicalName: 'C_12' },
      createMockContext(),
    );

    expect(chemicalsOf(releases)).toEqual(['C_12 resin']);
    expect(urls[0]).toContain('/cas_chem_name/contains/C_12/');
  });

  it('sends a plain text filter unchanged, in one sorted request ranged one row past the limit', async () => {
    const urls = stubFakeDmap({
      'sems.envirofacts_site': [
        semsSite('K1', 'KALISPELL', 'MT'),
        semsSite('K2', 'KALISPELL', 'MT'),
      ],
    });

    const result = await makeService().searchSuperfund(
      { state: 'MT', city: 'Kalispell', limit: 1 },
      createMockContext(),
    );

    expect(result).toEqual({ items: [expect.objectContaining({ siteId: 'K1' })], nextOffset: 1 });
    expect(urls).toEqual([
      'https://data.epa.gov/dmapservice/sems.envirofacts_site/fk_ref_state_code/equals/MT/and/city_name/contains/Kalispell/sort/sems.envirofacts_site.site_id:asc/1:2/json',
    ]);
  });

  it.each([
    [
      'a TRI facility ID',
      () => makeService().getTriReleases({ facilityId: '98108THBNG7500E/X' }, createMockContext()),
      '/',
    ],
    [
      'a water-system state',
      () => makeService().searchWaterSystems({ state: 'WA,OR' }, createMockContext()),
      ',',
    ],
    [
      'a Superfund ZIP',
      () => makeService().searchSuperfund({ zipCode: '98104%' }, createMockContext()),
      '%',
    ],
    [
      'a TRI search state',
      () => makeService().searchTriReleases({ state: "W'" }, createMockContext()),
      "'",
    ],
  ])(
    'rejects %s carrying a character DMAP cannot match, before any request',
    async (_, call, character) => {
      const urls = stubFakeDmap(PUNCTUATED_TABLES);

      await expect(call()).rejects.toMatchObject({
        code: JsonRpcErrorCode.ValidationError,
        message: expect.stringContaining(`"${character}"`),
        data: { reason: 'unmatchable_filter', character },
      });
      expect(urls).toEqual([]);
    },
  );

  it('tells a comma-joined exact value to pass one value per call', async () => {
    const urls = stubFakeDmap(PUNCTUATED_TABLES);

    await expect(
      makeService().getTriReleases({ facilityId: 'A,B' }, createMockContext()),
    ).rejects.toMatchObject({
      code: JsonRpcErrorCode.ValidationError,
      message:
        '"A,B" contains ",", a character EPA\'s DMAP service cannot match in an exact-value filter. Pass one value per call.',
      data: { reason: 'unmatchable_filter' },
    });
    expect(urls).toEqual([]);
  });

  it('epa_tri_get_facility_releases rejects a comma-joined facility_id at the schema, naming the 15-character form', async () => {
    initDmapService({} as AppConfig, {} as StorageService);
    const urls = stubFakeDmap(PUNCTUATED_TABLES);

    const call = await runToolContract(triGetFacilityReleasesTool, { facility_id: 'A,B' });

    expect(call.isError).toBe(true);
    expect(urls).toEqual([]);
    expect(call.structuredContent).toMatchObject({
      error: { code: JsonRpcErrorCode.InvalidParams },
    });
    expect(JSON.stringify(call.content)).toContain('15-character TRI facility ID');
  });

  it.each([
    ['a trailing', '98108THBNG7500E/'],
    ['a leading', '/98108THBNG7500E'],
    ['repeated', '//98108THBNG7500E//'],
  ])('reads a TRI facility ID with %s slash as DMAP does, as the bare ID', async (_, id) => {
    const urls = stubFakeDmap(boeingTables(3));

    const { items: releases } = await makeService().getTriReleases(
      { facilityId: id },
      createMockContext(),
    );

    expect(urls[0]).toBe(
      `https://data.epa.gov/dmapservice/tri.tri_form_r_ez/tri_facility_id/equals/${BOEING}${NEWEST_FIRST_SORT}/1:26/json`,
    );
    expect(releases.map((r) => r.chemicalName)).toEqual(['Naphthalene', 'Chemical 1', 'Toluene']);
  });

  it.each([
    [
      'a water-system ZIP',
      async () =>
        (await makeService().searchWaterSystems({ zipCode: '98104/' }, createMockContext())).items,
      '/sdwis.water_system/zip_code/beginsWith/98104/sort/sdwis.water_system.pwsid:asc/1:26/json',
    ],
    [
      'a Superfund ZIP',
      async () =>
        (await makeService().searchSuperfund({ zipCode: '/98104' }, createMockContext())).items,
      '/sems.envirofacts_site/zip_code/beginsWith/98104/sort/sems.envirofacts_site.site_id:asc/1:26/json',
    ],
    [
      'a Superfund city',
      async () =>
        (
          await makeService().searchSuperfund(
            { state: 'WA', city: 'Seattle/' },
            createMockContext(),
          )
        ).items,
      '/sems.envirofacts_site/fk_ref_state_code/equals/WA/and/city_name/contains/Seattle/sort/sems.envirofacts_site.site_id:asc/1:26/json',
    ],
    [
      'a TRI chemical name',
      async () =>
        (
          await makeService().getTriReleases(
            { facilityId: BOEING, chemicalName: 'Toluene/' },
            createMockContext(),
          )
        ).items,
      `/tri_facility_id/equals/98108THBNG7500E/and/cas_chem_name/contains/Toluene${NEWEST_FIRST_SORT}/1:26/json`,
    ],
  ])('sends %s with a slash at an end as the bare value', async (_, call, path) => {
    const urls = stubFakeDmap({
      'sdwis.water_system': [
        { pwsid: 'WA5377050', pws_name: 'SEATTLE PUBLIC UTILITIES', zip_code: '98104' },
      ],
      'sems.envirofacts_site': [
        { ...semsSite('S1', 'SEATTLE', 'WA'), zip_code: '98104' },
        semsSite('S2', 'SPOKANE', 'WA'),
      ],
      ...boeingTables(3),
    });

    const rows = (await call()) as unknown[];

    expect(urls[0]).toContain(path);
    expect(rows).toHaveLength(1);
  });

  it('still rejects a slash inside a value, and a value of slashes only, before any request', async () => {
    const urls = stubFakeDmap(boeingTables(3));

    for (const facilityId of ['98108THBNG7500E/X', '/', '//']) {
      await expect(
        makeService().getTriReleases({ facilityId }, createMockContext()),
      ).rejects.toMatchObject({
        code: JsonRpcErrorCode.ValidationError,
        data: { reason: 'unmatchable_filter', character: '/' },
      });
    }
    expect(urls).toEqual([]);
  });

  it('sends a Superfund city as long as DMAP still answers, on both surfaces', async () => {
    initDmapService({} as AppConfig, {} as StorageService);
    const urls = stubFakeDmap({ 'sems.envirofacts_site': [semsSite('S1', 'SEATTLE', 'WA')] });

    // 3,990 letters at limit 1 make a 4,105-byte sorted request line, which DMAP counts as 4,094.
    const call = await runToolContract(superfundSearchSitesTool, {
      city: 'a'.repeat(3990),
      limit: 1,
    });

    expect(call.isError).toBeFalsy();
    expect(urls).toHaveLength(1);
    expect(Buffer.byteLength(requestLine(urls[0]!))).toBe(4105);
    const structured = call.structuredContent as { sites: unknown[]; message?: string };
    expect(structured.sites).toEqual([]);
    expect(structured.message).toContain('No Superfund sites found');
    const text = textOf(call.content);
    expect(text).toContain('No Superfund sites found');
  });

  it('sends an all-years chemical filter through the sorted request-line boundary', async () => {
    const urls = stubFakeDmap(boeingTables(3));
    const ctx = createMockContext();

    const { items: releases } = await makeService().getTriReleases(
      { facilityId: 'X', chemicalName: 'a'.repeat(3920), limit: 500 },
      ctx,
    );

    expect(releases).toEqual([]);
    expect(urls).toHaveLength(1);
    expect(Buffer.byteLength(requestLine(urls[0]!))).toBe(4105);
    expect(getEnrichment(ctx)).not.toHaveProperty('limitNotice');
  });

  it('serves a limit whose row range would carry the filters past the bound at the largest limit that fits', async () => {
    const urls = stubFakeDmap(boeingTables(3));
    const ctx = createMockContext();

    // At limit 500, rows 1:501 make a 4,106-byte line; 98 records (1:99) take one digit fewer.
    const page = await makeService().getTriReleases(
      { facilityId: 'X', chemicalName: 'a'.repeat(3921), limit: 500 },
      ctx,
    );

    expect(page.items).toEqual([]);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toMatch(/\/1:99\/json$/);
    expect(Buffer.byteLength(requestLine(urls[0]!))).toBe(4105);
    expect(getEnrichment(ctx)).toEqual({
      limitNotice:
        "With these text filters, a page of more than 98 records would make a request longer than EPA's DMAP service accepts, so at most 98 records were returned. Shorten the text filters to read larger pages.",
    });
  });

  it('rejects an all-years filter too long for a one-record page, before any request', async () => {
    const urls = stubFakeDmap(boeingTables(3));
    await expect(
      makeService().getTriReleases(
        { facilityId: 'X', chemicalName: 'a'.repeat(3923) },
        createMockContext(),
      ),
    ).rejects.toMatchObject({
      code: JsonRpcErrorCode.ValidationError,
      data: { reason: 'filter_too_long' },
    });
    expect(urls).toEqual([]);
  });

  it('rejects one byte more than DMAP counts as its limit, before any request', async () => {
    const urls = stubFakeDmap({ 'sems.envirofacts_site': [] });

    await expect(
      makeService().searchSuperfund({ city: 'a'.repeat(3991), limit: 1 }, createMockContext()),
    ).rejects.toMatchObject({
      code: JsonRpcErrorCode.ValidationError,
      message:
        "The search filters are too long for EPA's DMAP service: the request would be 4095 bytes, over its 4094-byte limit. Shorten the text filters.",
      data: { reason: 'filter_too_long', requestLineBytes: 4095 },
    });
    expect(urls).toEqual([]);
  });

  it('rejects a text filter with no letter or digit, before any request', async () => {
    const urls = stubFakeDmap(PUNCTUATED_TABLES);

    await expect(
      makeService().searchTriReleases({ state: 'TX', chemicalName: "'" }, createMockContext()),
    ).rejects.toMatchObject({
      code: JsonRpcErrorCode.ValidationError,
      message:
        '"\'" has no letter or digit to search on. EPA\'s DMAP service matches text by its letters, digits, spaces, and hyphens.',
      data: { reason: 'unmatchable_filter', value: "'" },
    });
    expect(urls).toEqual([]);
  });

  it('rejects filters too long for DMAP request line as an input error, before any request', async () => {
    const urls = stubFakeDmap(PUNCTUATED_TABLES);

    await expect(
      makeService().getTriReleases({ facilityId: 'A'.repeat(5000) }, createMockContext()),
    ).rejects.toMatchObject({
      code: JsonRpcErrorCode.ValidationError,
      data: { reason: 'filter_too_long' },
    });
    expect(urls).toEqual([]);
  });
});

/** The limitNotice fetchPage writes when it serves `limit` records instead of the requested page. */
const fitNotice = (limit: number) =>
  `With these text filters, a page of more than ${limit} records would make a request longer than EPA's DMAP service accepts, so at most ${limit} records were returned. Shorten the text filters to read larger pages.`;

describe('DmapService raised limits beside a near-limit text filter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** `count` TX tri.tri_form_r_ez rows in a county named `county`, year 2023. */
  function longCountyTables(county: string, count: number): Record<string, DmapRow[]> {
    return {
      'tri.tri_form_r_ez': Array.from({ length: count }, (_, n) =>
        triSearchRow(
          `13232${String(n).padStart(8, '0')}`,
          `77${String(n).padStart(13, '0')}`,
          `PLANT ${n}`,
          'TX',
          county,
          'Benzene',
          2023,
        ),
      ),
    };
  }

  // A 3,896-letter county: rows 1:700 make a line DMAP counts as 4,095 bytes, rows 1:99 as 4,094.
  const COUNTY = 'A'.repeat(3896);

  it('epa_tri_search_releases serves limit 699 at the 98 records that fit, with limitNotice on both surfaces', async () => {
    initDmapService({} as AppConfig, {} as StorageService);
    const urls = stubFakeDmap(longCountyTables(COUNTY, 120));

    const call = await runToolContract(triSearchReleasesTool, {
      state: 'TX',
      county: COUNTY,
      year: 2023,
      limit: 699,
    });

    expect(call.isError).toBeFalsy();
    expect(urls).toHaveLength(1);
    expect(urls[0]).toMatch(/\/1:99\/json$/);
    const structured = call.structuredContent as {
      releases: unknown[];
      limitNotice?: string;
      nextOffset?: number;
    };
    expect(structured.releases).toHaveLength(98);
    expect(structured.nextOffset).toBe(98);
    expect(structured.limitNotice).toBe(fitNotice(98));
    expect(textOf(call.content)).toContain(`> ${fitNotice(98)}`);
  });

  it('epa_tri_search_releases states the fitted page when the limit was also above the cap', async () => {
    initDmapService({} as AppConfig, {} as StorageService);
    stubFakeDmap(longCountyTables(COUNTY, 120));

    const call = await runToolContract(triSearchReleasesTool, {
      state: 'TX',
      county: COUNTY,
      year: 2023,
      limit: 5000,
    });

    expect(call.isError).toBeFalsy();
    expect((call.structuredContent as { releases: unknown[] }).releases).toHaveLength(98);
    // The fit decides what was served, so its notice replaces the cap's "at most 699".
    expect(call.structuredContent).toMatchObject({ limitNotice: fitNotice(98) });
  });

  it('leaves a limit whose row range fits unchanged and adds no limitNotice', async () => {
    const urls = stubFakeDmap(longCountyTables(COUNTY, 120));
    const ctx = createMockContext();

    const page = await makeService().searchTriReleases(
      { state: 'TX', county: COUNTY, year: 2023, limit: 98 },
      ctx,
    );

    expect(page.items).toHaveLength(98);
    expect(urls[0]).toMatch(/\/1:99\/json$/);
    expect(getEnrichment(ctx)).toEqual({});
  });

  it('fits the range from the page offset, so a later page is narrowed by its own digits', async () => {
    const urls = stubFakeDmap(longCountyTables(COUNTY, 120));
    const ctx = createMockContext();

    // From offset 5, rows 6:705 count 4,095 bytes; 6:99 (93 records) is the most that fits.
    const page = await makeService().searchTriReleases(
      { state: 'TX', county: COUNTY, year: 2023, offset: 5, limit: 699 },
      ctx,
    );

    expect(urls).toHaveLength(1);
    expect(urls[0]).toMatch(/\/6:99\/json$/);
    expect(page.items).toHaveLength(93);
    expect(page.nextOffset).toBe(98);
    expect(getEnrichment(ctx)).toEqual({ limitNotice: fitNotice(93) });
  });

  it('fails filter_too_long, as 0.8.0 does, at an offset where even one record does not fit', async () => {
    const urls = stubFakeDmap(longCountyTables(COUNTY, 120));

    // Rows 99:100 are two bytes longer than 1:99, the longest range this county leaves room for.
    await expect(
      makeService().searchTriReleases(
        { state: 'TX', county: COUNTY, year: 2023, offset: 98, limit: 25 },
        createMockContext(),
      ),
    ).rejects.toMatchObject({
      code: JsonRpcErrorCode.ValidationError,
      data: { reason: 'filter_too_long' },
    });
    expect(urls).toEqual([]);
  });

  it('searchSuperfund serves limit 2,500 at the 998 sites that fit, the seam every DMAP list shares', async () => {
    const urls = stubFakeDmap({ 'sems.envirofacts_site': [] });
    const ctx = createMockContext();

    // A 3,988-letter city: rows 1:2501 make a 4,095-byte counted line, rows 1:999 a 4,094-byte one.
    const page = await makeService().searchSuperfund({ city: 'a'.repeat(3988), limit: 2500 }, ctx);

    expect(page.items).toEqual([]);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toMatch(/\/1:999\/json$/);
    expect(getEnrichment(ctx)).toEqual({ limitNotice: fitNotice(998) });
  });

  it.each([
    // A 3,988-letter city or 3,993-letter name: rows 1:2501 count 4,095 bytes, rows 1:999 4,094.
    ['a city at the cap', { city: 'a'.repeat(3988), limit: 2500 }],
    ['a city above the cap', { city: 'a'.repeat(3988), limit: 5000 }],
    ['a name at the cap', { name: 'a'.repeat(3993), limit: 2500 }],
  ])(
    'epa_superfund_search_sites serves %s at the 998 sites that fit, with the fit limitNotice on both surfaces',
    async (_, args) => {
      initDmapService({} as AppConfig, {} as StorageService);
      const urls = stubFakeDmap({ 'sems.envirofacts_site': [] });

      const call = await runToolContract(superfundSearchSitesTool, args);

      expect(call.isError).toBeFalsy();
      expect(urls).toHaveLength(1);
      expect(urls[0]).toMatch(/\/1:999\/json$/);
      expect(call.structuredContent).toMatchObject({ limitNotice: fitNotice(998) });
      expect(textOf(call.content)).toContain(`> ${fitNotice(998)}`);
    },
  );

  it.each([1000, 5000])(
    'epa_water_search_systems serves limit %s beside a near-limit county at the 998 systems that fit, on both surfaces',
    async (limit) => {
      initDmapService({} as AppConfig, {} as StorageService);
      const urls = stubFakeDmap({ 'sdwis.water_system': [], 'sdwis.geographic_area': [] });

      // A 3,912-letter county: rows 1:1001 count 4,095 bytes, rows 1:999 4,094.
      const call = await runToolContract(waterSearchSystemsTool, {
        state: 'TX',
        county: 'A'.repeat(3912),
        limit,
      });

      expect(call.isError).toBeFalsy();
      expect(urls).toHaveLength(1);
      expect(urls[0]).toMatch(/\/1:999\/json$/);
      expect(call.structuredContent).toMatchObject({ limitNotice: fitNotice(998) });
      expect(textOf(call.content)).toContain(`> ${fitNotice(998)}`);
    },
  );

  it('ends a wildcard walk whose next page no longer fits, where it would have failed filter_too_long', async () => {
    // An apostrophe on chemicalName makes it a wildcard filter. At limit 699 the walk reads
    // 700-row pages: 1:700 counts 4,092 bytes and 701:1400 4,095, so the walk stops after one page.
    const chemicalName = `${'A'.repeat(3890)}'`;
    const nearVariant = `${'A'.repeat(3890)}S`;
    const rows = Array.from({ length: 700 }, (_, n) =>
      triSearchRow(
        `1323${String(n).padStart(9, '0')}`,
        '77001HSTNP100MA',
        'HOUSTON PLANT',
        'TX',
        'HARRIS',
        nearVariant,
        2023,
      ),
    );
    const urls = stubFakeDmap({ 'tri.tri_form_r_ez': rows });
    const ctx = createMockContext();

    const page = await makeService().searchTriReleases(
      { state: 'TX', chemicalName, year: 2023, limit: 699 },
      ctx,
    );

    expect(page).toEqual({ items: [], nextOffset: 700 });
    expect(urls.map((url) => /\/(\d+:\d+)\/json$/.exec(url)?.[1])).toEqual(['1:700']);
    const enrichment = getEnrichment(ctx) as { notice?: string; limitNotice?: string };
    expect(enrichment.limitNotice).toBeUndefined();
    expect(enrichment.notice).toContain(
      'the first 700 rows matching the wildcard held 0 matches spelled as given, so more may exist past them.',
    );
  });
});

describe('DmapService TRI chemical IDs', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** Harris County 2023 shapes: benzene by CAS number, a category code, and a trade secret. */
  const chemicalForms = [
    triSearchRow('1323001', 'FAC', 'PLANT', 'TX', 'HARRIS', 'Benzene', 2023, {
      tri_chem_id: '0000071432',
    }),
    triSearchRow('1323002', 'FAC', 'PLANT', 'TX', 'HARRIS', 'Ethylbenzene', 2023, {
      tri_chem_id: '0000100414',
    }),
    triSearchRow('1323003', 'FAC', 'PLANT', 'TX', 'HARRIS', 'Lead compounds', 2023, {
      tri_chem_id: 'N420',
    }),
    triSearchRow('1323004', 'FAC', 'PLANT', 'TX', 'HARRIS', 'Trade Secret', 2023, {
      tri_chem_id: 'TRD SECRT',
    }),
    triSearchRow('1323005', 'FAC', 'PLANT', 'TX', 'HARRIS', 'Unrecorded', 2023),
  ];

  it('returns tri_chem_id as chemicalId, and casNumber exactly when the ID is numeric', async () => {
    stubFakeDmap({ 'tri.tri_form_r_ez': chemicalForms });

    const { items } = await makeService().getTriReleases(
      { facilityId: 'FAC' },
      createMockContext(),
    );

    expect(
      items.map(({ chemicalName, chemicalId, casNumber }) => ({
        chemicalName,
        chemicalId,
        casNumber,
      })),
    ).toEqual([
      { chemicalName: 'Benzene', chemicalId: '0000071432', casNumber: '71-43-2' },
      { chemicalName: 'Ethylbenzene', chemicalId: '0000100414', casNumber: '100-41-4' },
      { chemicalName: 'Lead compounds', chemicalId: 'N420', casNumber: undefined },
      { chemicalName: 'Trade Secret', chemicalId: 'TRD SECRT', casNumber: undefined },
      { chemicalName: 'Unrecorded', chemicalId: undefined, casNumber: undefined },
    ]);
    expect(items[2]).not.toHaveProperty('casNumber');
    expect(items[4]).not.toHaveProperty('chemicalId');
  });

  it('getTriReleases matches tri_chem_id exactly, beside year and chemical_name', async () => {
    const urls = stubFakeDmap({ 'tri.tri_form_r_ez': chemicalForms });

    const { items } = await makeService().getTriReleases(
      { facilityId: 'FAC', year: 2023, chemicalId: '0000071432', chemicalName: 'benzene' },
      createMockContext(),
    );

    expect(items.map((r) => r.chemicalName)).toEqual(['Benzene']);
    expect(urls[0]).toBe(
      `https://data.epa.gov/dmapservice/tri.tri_form_r_ez/tri_facility_id/equals/FAC/and/reporting_year/equals/2023/and/tri_chem_id/equals/0000071432/and/cas_chem_name/contains/benzene${NEWEST_FIRST_SORT}/1:26/json`,
    );
  });

  it('searchTriReleases filters tri_chem_id directly on tri.tri_form_r_ez', async () => {
    const urls = stubFakeDmap({ 'tri.tri_form_r_ez': chemicalForms });

    const { items } = await makeService().searchTriReleases(
      { state: 'TX', county: 'HARRIS', year: 2023, chemicalId: 'TRD SECRT' },
      createMockContext(),
    );

    expect(items.map((r) => [r.chemicalName, r.chemicalId])).toEqual([
      ['Trade Secret', 'TRD SECRT'],
    ]);
    expect(urls[0]).toContain(
      '/tri.tri_form_r_ez/state_abbr/equals/TX/and/county_name/contains/HARRIS/and/reporting_year/equals/2023/and/tri_chem_id/equals/TRD%20SECRT/sort/',
    );
  });
});

/** Run `call` under fake timers for `ms` and return how it settled (undefined while pending). */
async function settleWithin(call: () => Promise<unknown>, ms: number): Promise<unknown> {
  let settled: unknown;
  const pending = call().then(
    () => {
      settled = 'resolved';
    },
    (error: unknown) => {
      settled = error;
    },
  );
  await vi.advanceTimersByTimeAsync(ms);
  if (settled !== undefined) await pending;
  return settled;
}

describe('DmapService water-system and Superfund call deadline', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('renders proximity deadline failure on both surfaces without partial sites', async () => {
    vi.useFakeTimers();
    const urls = stubFakeDmap({ 'sems.envirofacts_site': [] }, (_url, signal) => hang(signal));
    initDmapService({} as AppConfig, {} as StorageService);
    const pending = runToolContract(superfundSearchSitesTool, {
      latitude: 40.7357,
      longitude: -74.1724,
      radius_miles: 5,
    });
    await vi.advanceTimersByTimeAsync(55_000);
    const result = await pending;
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      error: {
        code: JsonRpcErrorCode.Timeout,
        data: { reason: 'retry_deadline_exceeded', deadlineMs: 50_000 },
      },
    });
    expect(result.structuredContent).not.toHaveProperty('sites');
    expect(textOf(result.content)).toContain(
      'DMAP did not finish the Superfund site search within 50 seconds',
    );
    expect(urls).toHaveLength(1);
  });

  it('renders cancellation on both surfaces and stops before the next prefix', async () => {
    const controller = new AbortController();
    const urls = stubFakeDmap({ 'sems.envirofacts_site': [] }, abortWhileInFlight(controller));
    initDmapService({} as AppConfig, {} as StorageService);
    const result = await runToolContract(
      superfundSearchSitesTool,
      { latitude: 0, longitude: 0, radius_miles: 5 },
      { context: { signal: controller.signal } },
    );
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      error: { code: JsonRpcErrorCode.RequestCancelled },
    });
    expect(textOf(result.content)).toMatch(/operation was aborted/);
    expect(urls).toHaveLength(1);
  });

  const zipSystems = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      pwsid: pwsidOf(i + 1),
      pws_name: `System ${i + 1}`,
      zip_code: '59901',
      primacy_agency_code: 'MT',
    }));

  it('shares the 50-second deadline across latitude prefixes and a later retry', async () => {
    vi.useFakeTimers();
    let requests = 0;
    const urls = stubFakeDmap({ 'sems.envirofacts_site': [] }, async (_url, signal) => {
      requests++;
      if (requests === 1) return answerAfter(30_000, signal, () => undefined);
      if (requests === 2) {
        await answerAfter(10_000, signal, () => undefined);
        return new Response('temporary outage', { status: 503 });
      }
      return hang(signal);
    });
    const settled = await settleWithin(
      () =>
        makeService().searchSuperfund(
          { latitude: 0, longitude: 0, radiusMiles: 500 },
          createMockContext(),
        ),
      55_000,
    );
    expect(settled).toMatchObject({
      code: JsonRpcErrorCode.Timeout,
      data: { reason: 'retry_deadline_exceeded', deadlineMs: 50_000 },
    });
    expect(urls).toHaveLength(10);
    expect(urls[1]).toBe(urls[8]);
    expect(urls[0]).not.toBe(urls[1]);
  });

  it('settles a ZIP violation check against a hung DMAP as a Timeout under 60 seconds', async () => {
    vi.useFakeTimers();
    stubFakeDmap({ 'sdwis.water_system': zipSystems(5) }, (_url, signal) => hang(signal));
    const { lookup, scopes } = fakeViolatorLookup([{ pwsid: pwsidOf(1) }]);

    const settled = await settleWithin(
      () =>
        makeService().searchWaterSystems(
          { zipCode: '59901', currentViolators: lookup, limit: 10 },
          createMockContext(),
        ),
      55_000,
    );

    expect(settled).toMatchObject({
      code: JsonRpcErrorCode.Timeout,
      data: { reason: 'retry_deadline_exceeded' },
    });
    expect(scopes).toEqual([]);
  });

  const waterNarrowing = (upstream: string) =>
    `${upstream} did not finish the water system search within 50 seconds. Narrow it with zip_code, county, name, pws_type, or active_only, or call again later.`;

  it.each([
    [
      'a state violation search',
      () =>
        makeService().searchWaterSystems(
          {
            state: 'MT',
            currentViolators: fakeViolatorLookup([{ pwsid: 'MT0000001', state: 'MT' }]).lookup,
          },
          createMockContext(),
        ),
      waterNarrowing('DMAP and ECHO'),
    ],
    [
      'a plain water-system search',
      () => makeService().searchWaterSystems({ state: 'MT' }, createMockContext()),
      waterNarrowing('DMAP'),
    ],
    [
      'a Superfund search',
      () => makeService().searchSuperfund({ state: 'MT' }, createMockContext()),
      'DMAP did not finish the Superfund site search within 50 seconds. Narrow it with radius_miles, zip_code, city, name, or npl_status, or call again later.',
    ],
    [
      'a TRI search',
      () => makeService().searchTriReleases({ state: 'MT' }, createMockContext()),
      'DMAP did not finish the TRI release search within 50 seconds. Narrow it with year, county, or chemical_name, or call again later.',
    ],
  ])(
    'settles %s against a hung DMAP as a Timeout naming how to narrow it',
    async (_, call, message) => {
      vi.useFakeTimers();
      stubFakeDmap({}, (_url, signal) => hang(signal));

      const settled = await settleWithin(call, 55_000);

      expect(settled).toMatchObject({
        code: JsonRpcErrorCode.Timeout,
        message,
        data: { reason: 'retry_deadline_exceeded', deadlineMs: 50_000 },
      });
    },
  );

  it('rejects with the cancellation when the caller aborts during the ZIP read', async () => {
    const controller = new AbortController();
    stubFakeDmap({ 'sdwis.water_system': zipSystems(5) }, abortWhileInFlight(controller));
    const { lookup, scopes } = fakeViolatorLookup([{ pwsid: pwsidOf(1) }]);

    await expect(
      makeService().searchWaterSystems(
        { zipCode: '59901', currentViolators: lookup, limit: 10 },
        createMockContext({ signal: controller.signal }),
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(scopes).toEqual([]);
  });
});

const ECHO_URL = 'https://echodata.epa.gov/echo/';
const echoUrls = (urls: string[]) => urls.filter((u) => u.startsWith(ECHO_URL));

/** A system ECHO reports with a current violation, under the `p_st` it files the system in. */
type EchoViolator = { pwsid: string; st: string; type?: string };

/**
 * Answer ECHO sdw_rest_services the way the live service answers a current-violation lookup
 * (2026-11-01): get_systems with `p_cs=H,M,O,P,S` and `p_st` (narrowed by `p_systyp`) or `p_pid`
 * answers QueryRows and a QueryID and echoes no parameters; get_qid pages that query's systems,
 * every row with CurrVioFlag "1".
 */
function echoSdwResponse(url: URL, violators: EchoViolator[], queries: Map<string, string[]>) {
  const p = url.searchParams;
  const endpoint = url.pathname.split('/').at(-1);
  if (endpoint === 'sdw_rest_services.get_systems') {
    if (p.get('p_cs') !== 'H,M,O,P,S') throw new Error(`Lookup without p_cs: ${url}`);
    const pids = p.get('p_pid')?.split(',');
    const found = violators
      .filter((v) =>
        pids
          ? pids.includes(v.pwsid)
          : v.st === p.get('p_st') && (!p.get('p_systyp') || v.type === p.get('p_systyp')),
      )
      .map((v) => v.pwsid);
    const qid = String(queries.size + 1);
    queries.set(qid, found);
    const rows = String(found.length);
    return Response.json({
      Results: { Message: 'Success', QueryRows: rows, CVRows: rows, QueryID: qid },
    });
  }
  if (endpoint === 'sdw_rest_services.get_qid') {
    const found = queries.get(p.get('qid') ?? '') ?? [];
    const pageno = Number(p.get('pageno'));
    const page = found.slice((pageno - 1) * 1000, pageno * 1000);
    return Response.json({
      Results: {
        PageNo: String(pageno),
        QueryRows: String(found.length),
        WaterSystems: page.map((id) => ({ PWSId: id, PWSName: id, CurrVioFlag: '1' })),
      },
    });
  }
  throw new Error(`Fake ECHO has no endpoint ${endpoint}`);
}

/**
 * Stub fetch with the fake DMAP over `tables` and the fake ECHO SDW lookup over `violators`,
 * recording every URL. `beforeResponse` can hold, fail, or answer any request first.
 */
function stubWaterUpstreams(
  tables: Record<string, DmapRow[]>,
  violators: EchoViolator[],
  beforeResponse?: (url: string, signal: AbortSignal | undefined) => Promise<unknown>,
): string[] {
  const urls: string[] = [];
  const queries = new Map<string, string[]>();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    urls.push(url);
    const held = await beforeResponse?.(url, init?.signal ?? undefined);
    if (held instanceof Response) return held;
    if (url.startsWith(ECHO_URL)) return echoSdwResponse(new URL(url), violators, queries);
    return Response.json(evaluateDmapUrl(url, tables));
  });
  return urls;
}

describe('epa_water_search_systems current violations from ECHO', () => {
  beforeEach(() => {
    initDmapService({} as AppConfig, {} as StorageService);
    initEchoService(
      { pkg: { name: 'epa-mcp-server', version: '0.0.0' } } as AppConfig,
      {} as StorageService,
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  /**
   * Live WA shapes (2026-11-01): WA5300484 and WA5300552 carry unresolved (K) SDWIS violations
   * ECHO reports as no current violation; WA5301483 has a current violation; 105300009 is a
   * system ECHO files under p_st=WA that is under EPA Region 10 primacy.
   */
  const waTables = {
    'sdwis.water_system': [
      waterSystem(0, { pwsid: 'WA5300484', pws_type_code: 'CWS' }),
      waterSystem(0, { pwsid: 'WA5300552', pws_type_code: 'CWS' }),
      waterSystem(0, { pwsid: 'WA5301483', pws_type_code: 'NTNCWS' }),
      { pwsid: '105300009', pws_name: 'Tribal System', primacy_agency_code: '10' },
    ],
    'sdwis.violation': ['WA5300484', 'WA5300552', 'WA5301483'].map((pwsid) => ({
      pwsid,
      primacy_agency_code: 'WA',
      compliance_status_code: 'K',
    })),
  };
  const waViolators: EchoViolator[] = [
    { pwsid: 'WA5301483', st: 'WA', type: 'NTNCWS' },
    { pwsid: '105300009', st: 'WA', type: 'CWS' },
  ];

  it('returns the systems ECHO flags, not every system SDWIS lists as unresolved', async () => {
    stubWaterUpstreams(waTables, waViolators);

    const call = await runToolContract(waterSearchSystemsTool, {
      state: 'WA',
      has_violation: true,
    });

    expect(call.isError).toBeFalsy();
    expect(call.structuredContent).toMatchObject({
      systems: [{ pwsid: 'WA5301483', hasViolation: true }],
      totalCount: 1,
      effectiveQuery: 'state=WA; has_violation=true, current SDWA violation per ECHO',
    });
    const text = textOf(call.content);
    expect(text).toContain('### System 0 ⚠️ CURRENT VIOLATION');
    expect(text).toContain('**Current Violation:** Yes');
    expect(text).not.toContain('WA5300484');
  });

  it('sends exactly the ECHO lookup parameters, p_systyp=NTNCWS for non-transient', async () => {
    const urls = stubWaterUpstreams(waTables, waViolators);

    const call = await runToolContract(waterSearchSystemsTool, {
      state: 'WA',
      has_violation: true,
      pws_type: 'non-transient',
    });

    expect(call.structuredContent).toMatchObject({ systems: [{ pwsid: 'WA5301483' }] });
    const [lookup, page] = echoUrls(urls).map((u) => new URL(u));
    expect(lookup!.pathname).toBe('/echo/sdw_rest_services.get_systems');
    expect(Object.fromEntries(lookup!.searchParams)).toEqual({
      output: 'JSON',
      responseset: '1000',
      p_cs: 'H,M,O,P,S',
      p_st: 'WA',
      p_systyp: 'NTNCWS',
    });
    expect(page!.pathname).toBe('/echo/sdw_rest_services.get_qid');
  });

  it('makes no ECHO request without has_violation', async () => {
    const urls = stubWaterUpstreams(waTables, waViolators);

    const call = await runToolContract(waterSearchSystemsTool, { state: 'WA' });

    expect(echoUrls(urls)).toEqual([]);
    expect(call.structuredContent).toMatchObject({ totalCount: 3 });
  });

  it('returns the systems a ZIP stores as ZIP+4 beside its five-digit ones', async () => {
    // Live 98104 (2026-11-01): WA5302462 is stored as 98104-3122, WA5359090 as 98104-2017.
    stubWaterUpstreams(
      {
        'sdwis.water_system': [
          waterSystem(0, { pwsid: 'WA5302462', zip_code: '98104-3122' }),
          waterSystem(0, { pwsid: 'WA5307390', zip_code: '98104' }),
          waterSystem(0, { pwsid: 'WA5359090', zip_code: '98104-2017' }),
          waterSystem(0, { pwsid: 'WA5377050', zip_code: '98134' }),
        ],
      },
      [],
    );

    const call = await runToolContract(waterSearchSystemsTool, { zip_code: '98104' });

    const { systems } = call.structuredContent as { systems: Array<{ pwsid: string }> };
    expect(systems.map((s) => s.pwsid)).toEqual(['WA5302462', 'WA5307390', 'WA5359090']);
  });

  it('returns only systems serving the county, for every spelling of its name', async () => {
    const tables = countyTables([
      waterSystem(1, { county_served: 'King' }),
      waterSystem(2, { county_served: 'Kingston' }),
      waterSystem(3, { county_served: 'Pierce,King' }),
    ]);
    stubWaterUpstreams(tables, []);

    for (const county of ['King', 'KING', 'king', 'King County']) {
      const call = await runToolContract(waterSearchSystemsTool, { state: 'WA', county });
      expect(call.structuredContent).toMatchObject({
        systems: [{ pwsid: pwsidOf(1) }, { pwsid: pwsidOf(3) }],
        totalCount: 2,
        effectiveQuery: 'state=WA; county=KING',
      });
    }
  });

  it("checks a ZIP's systems with one p_pid batch", async () => {
    const urls = stubWaterUpstreams(
      {
        'sdwis.water_system': [1, 2, 3].map((n) =>
          waterSystem(n, { pwsid: `MT000000${n}`, primacy_agency_code: 'MT', zip_code: '59901' }),
        ),
      },
      [
        { pwsid: 'MT0000002', st: 'MT' },
        { pwsid: 'MT0000009', st: 'MT' },
      ],
    );

    const call = await runToolContract(waterSearchSystemsTool, {
      zip_code: '59901',
      has_violation: true,
    });

    expect(call.structuredContent).toMatchObject({
      systems: [{ pwsid: 'MT0000002', hasViolation: true }],
      totalCount: 1,
    });
    const lookup = new URL(echoUrls(urls)[0]!);
    expect(lookup.searchParams.get('p_pid')).toBe('MT0000001,MT0000002,MT0000003');
    expect(lookup.searchParams.has('p_st')).toBe(false);
  });

  it('checks name + state + has_violation via ECHO p_pid batch instead of state violator list', async () => {
    const urls = stubWaterUpstreams(
      {
        'sdwis.water_system': [
          {
            pwsid: 'MI0002310',
            pws_name: 'FLINT, CITY OF',
            primacy_agency_code: 'MI',
            city_name: 'FLINT',
            zip_code: '48502',
            pws_type_code: 'CWS',
            primary_source_code: 'SWP',
            population_served_count: 81252,
            pws_activity_code: 'A',
          },
          {
            pwsid: 'MI0002320',
            pws_name: 'FLINT TOWNSHIP',
            primacy_agency_code: 'MI',
            city_name: 'FLINT',
            zip_code: '48532',
            pws_type_code: 'CWS',
            primary_source_code: 'SWP',
            population_served_count: 20142,
            pws_activity_code: 'N',
          },
        ],
      },
      [
        { pwsid: 'MI0002310', st: 'MI', type: 'CWS' },
        { pwsid: 'MI9999999', st: 'MI', type: 'CWS' },
      ],
    );

    const call = await runToolContract(waterSearchSystemsTool, {
      name: 'Flint',
      state: 'MI',
      has_violation: true,
    });

    expect(call.isError).toBeFalsy();
    expect(call.structuredContent).toMatchObject({
      systems: [{ pwsid: 'MI0002310', name: 'FLINT, CITY OF', hasViolation: true }],
      totalCount: 1,
      effectiveQuery:
        'state=MI; name contains Flint; has_violation=true, current SDWA violation per ECHO',
    });
    const text = textOf(call.content);
    expect(text).toContain('### FLINT, CITY OF ⚠️ CURRENT VIOLATION');
    expect(text).toContain('**PWSID:** MI0002310');
    const lookup = new URL(echoUrls(urls)[0]!);
    expect(lookup.searchParams.get('p_pid')).toBe('MI0002310,MI0002320');
    expect(lookup.searchParams.has('p_st')).toBe(false);
  });

  it('fails the call when ECHO fails, never reading as no violations', async () => {
    vi.useFakeTimers();
    stubWaterUpstreams(waTables, waViolators, async (url) =>
      url.startsWith(ECHO_URL) ? new Response('upstream busy', { status: 503 }) : undefined,
    );

    const pending = runToolContract(waterSearchSystemsTool, { state: 'WA', has_violation: true });
    await vi.advanceTimersByTimeAsync(55_000);
    const call = await pending;

    expect(call.isError).toBe(true);
    expect(call.structuredContent).toMatchObject({
      error: { code: JsonRpcErrorCode.ServiceUnavailable },
    });
    expect(call.structuredContent).not.toHaveProperty('systems');
  });

  it('shares one 50-second deadline across the DMAP read and every ECHO lookup', async () => {
    vi.useFakeTimers();
    // 1,000 ZIP systems: the DMAP read, then five 200-PWSID ECHO lookups of 12 s each — 60 s in
    // all, so only a deadline shared across both upstreams settles the call by 55 s.
    const urls = stubWaterUpstreams(
      {
        'sdwis.water_system': Array.from({ length: 1000 }, (_, i) =>
          waterSystem(i + 1, { zip_code: '59901' }),
        ),
      },
      [],
      (url, signal) =>
        url.startsWith(ECHO_URL) ? answerAfter(12_000, signal, () => undefined) : Promise.resolve(),
    );

    const pending = runToolContract(waterSearchSystemsTool, {
      zip_code: '59901',
      has_violation: true,
    });
    await vi.advanceTimersByTimeAsync(55_000);
    const call = await pending;

    expect(call.structuredContent).toMatchObject({
      error: {
        code: JsonRpcErrorCode.Timeout,
        data: { reason: 'retry_deadline_exceeded', deadlineMs: 50_000 },
      },
    });
    expect(textOf(call.content)).toContain(
      'DMAP and ECHO did not finish the water system search within 50 seconds',
    );
    expect(echoUrls(urls)).toHaveLength(5);
  });

  it('renders cancellation during an ECHO lookup as RequestCancelled', async () => {
    const controller = new AbortController();
    const abort = abortWhileInFlight(controller);
    stubWaterUpstreams(waTables, waViolators, (url, signal) =>
      url.startsWith(ECHO_URL) ? abort(url, signal) : Promise.resolve(),
    );

    const call = await runToolContract(
      waterSearchSystemsTool,
      { state: 'WA', has_violation: true },
      { context: { signal: controller.signal } },
    );

    expect(call.structuredContent).toMatchObject({
      error: { code: JsonRpcErrorCode.RequestCancelled },
    });
  });
});

/** A 200 response whose body stream fails after its first bytes, as a dropped connection does. */
function truncatedBody(): Response {
  return new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('[{"pwsid":'));
        controller.error(new TypeError('terminated'));
      },
    }),
  );
}

describe('DmapService.fetchTable retry classification', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const system = { pwsid: 'WA5377050', pws_name: 'SEATTLE PUBLIC UTILITIES' };

  it.each([
    ['a rejected fetch', () => Promise.reject(new TypeError('fetch failed'))],
    ['a body read that fails mid-stream', async () => truncatedBody()],
    ['an HTTP 503', async () => new Response('upstream busy', { status: 503 })],
    ['an HTTP 429', async () => new Response('slow down', { status: 429 })],
    [
      'an HTML page in place of JSON',
      async () => new Response('<!DOCTYPE html><html><body>Busy</body></html>'),
    ],
  ])('retries %s and returns the next attempt', async (_, firstAttempt) => {
    vi.useFakeTimers();
    let attempts = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
      attempts++;
      return attempts === 1 ? firstAttempt() : Promise.resolve(Response.json([system]));
    });

    const pending = makeService().searchWaterSystems({ state: 'WA' }, createMockContext());
    await vi.runAllTimersAsync();

    expect((await pending).items).toEqual([
      { pwsid: 'WA5377050', name: 'SEATTLE PUBLIC UTILITIES' },
    ]);
    expect(attempts).toBe(2);
  });

  it('fails a fully read malformed body once as a SerializationError carrying the parse error', async () => {
    vi.useFakeTimers();
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => new Response('{ broken'));

    const pending = makeService()
      .searchWaterSystems({ state: 'WA' }, createMockContext())
      .catch((error: unknown) => error);
    await vi.runAllTimersAsync();
    const error = await pending;

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(error).toMatchObject({
      code: JsonRpcErrorCode.SerializationError,
      message: 'EPA DMAP returned a response that is not JSON. Call again later.',
    });
    expect((error as Error).cause).toBeInstanceOf(SyntaxError);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('DmapService TRI tri.tri_form_r_ez (#96)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('queries tri.tri_form_r_ez in 1 request with EPA totals, range estimate, Form A, N150, and PII stripped', async () => {
    const hasaRow: DmapRow = {
      doc_ctrl_num: '1323221568304',
      tri_facility_id: '98632HSNCX341IN',
      facility_name: 'HASA INC',
      county_name: 'COWLITZ',
      state_abbr: 'WA',
      epa_registry_id: '110061199162',
      standardized_parent_company: 'HASA INC',
      tri_chem_id: '0007782505',
      cas_chem_name: 'Chlorine',
      reporting_year: '2023',
      form_type_ind: 'L',
      total_on_site_release: 5,
      total_off_site_release: 0,
      total_on_off_site_release: 5,
      air_total_release: 5,
      water_total_release: 0,
      land_total_release: 0,
      uninj_i_tot_rel: 0,
      uninj_iiv_tot_rel: 0,
      uninj_8795_tot_rel: 0,
      one_time_release_qty: null,
      one_time_release_qty_na: '1',
      fugitive_release_na: '0',
      stack_release_na: '0',
      water_release_na_1: '1',
      rcra_c_release_na: '1',
      oth_landf_release_na: '1',
      land_trea_release_na: '1',
      sub_surf_imp_release_na: '1',
      oth_surf_imp_release_na: '1',
      oth_disp_release_na: '1',
      uninj_i_release_na: '1',
      uninj_iiv_release_na: '1',
      stack_release_range_code: '1',
      ons_influent_conc_range_1: 'N',
      asgn_public_contact: 'SYNTHETIC CONTACT',
      asgn_public_contact_email: 'contact@example.com',
      asgn_public_phone: '5550100000',
      asgn_public_phone_ext: '100',
      public_contact_person: 'SYNTHETIC PUBLIC',
      public_contact_email: 'public@example.com',
      public_contact_phone: '5550100001',
      public_phone_ext: '101',
      certif_name: 'SYNTHETIC CERTIFIER',
      certif_official_title: 'MANAGER',
      certif_signature: 'E',
      certif_date_signed: '2024-05-06 14:25:59',
    };
    const formARow: DmapRow = {
      doc_ctrl_num: '1323223263637',
      tri_facility_id: '9890WYKMXX1EIST',
      facility_name: 'YAKIMA',
      county_name: 'YAKIMA',
      state_abbr: 'WA',
      epa_registry_id: '110072127753',
      standardized_parent_company: 'NORTHSTAR ENERGY LLC',
      tri_chem_id: '0001330207',
      cas_chem_name: 'Xylene (mixed isomers)',
      reporting_year: '2023',
      form_type_ind: 'S',
      total_on_site_release: 0,
      total_off_site_release: 0,
      total_on_off_site_release: 0,
      air_total_release: 0,
      water_total_release: 0,
      land_total_release: 0,
      uninj_i_tot_rel: 0,
      uninj_iiv_tot_rel: 0,
      uninj_8795_tot_rel: 0,
      one_time_release_qty: 0,
      one_time_release_qty_na: '0',
    };
    const urls = stubFakeDmap({ 'tri.tri_form_r_ez': [hasaRow, formARow] });

    const page = await makeService().searchTriReleases(
      { state: 'WA', year: 2023, includeReleaseBreakdown: true },
      createMockContext(),
    );

    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain('/tri.tri_form_r_ez/');
    expect(page.items).toEqual([
      {
        facilityId: '98632HSNCX341IN',
        facilityName: 'HASA INC',
        countyName: 'COWLITZ',
        registryId: '110061199162',
        parentCompany: 'HASA INC',
        chemicalName: 'Chlorine',
        chemicalId: '0007782505',
        casNumber: '7782-50-5',
        reportingYear: 2023,
        releasesToAirInLbs: 5,
        totalOnSiteReleasesInLbs: 5,
        offSiteReleasesInLbs: 0,
        totalReleasesInLbs: 5,
        includesRangeEstimate: true,
      },
      {
        facilityId: '9890WYKMXX1EIST',
        facilityName: 'YAKIMA',
        countyName: 'YAKIMA',
        registryId: '110072127753',
        parentCompany: 'NORTHSTAR ENERGY LLC',
        chemicalName: 'Xylene (mixed isomers)',
        chemicalId: '0001330207',
        casNumber: '1330-20-7',
        reportingYear: 2023,
        formType: 'A',
      },
    ]);
    const serialized = JSON.stringify(page.items);
    for (const pii of [
      'SYNTHETIC',
      'contact@example.com',
      'public@example.com',
      '5550100000',
      'certif_',
      'asgn_public',
      'public_contact',
    ]) {
      expect(serialized).not.toContain(pii);
    }
  });

  it('sets includesRangeEstimate for each of the 16 on-site range-code columns and never for the 18 waste-treatment columns', async () => {
    const onSiteRangeCols = [
      'fugitive_release_range_code',
      'stack_release_range_code',
      'water_release_range_code_1',
      'water_release_range_code_2',
      'water_release_range_code_3',
      'rcra_c_release_range_code',
      'oth_landf_release_range_code',
      'land_trea_release_range_code',
      'surf_release_range_code',
      'sub_surf_release_range_code',
      'oth_surf_release_range_code',
      'oth_disp_release_range_code',
      'landf_8795_release_range_code',
      'uninj_i_release_range_code',
      'uninj_iiv_release_range_code',
      'uninj_8795_release_range_code',
    ];
    const wasteTreatmentCols = [
      ...Array.from({ length: 9 }, (_, i) => `ons_efficiency_range_code_${i + 1}`),
      ...Array.from({ length: 9 }, (_, i) => `ons_influent_conc_range_${i + 1}`),
    ];

    const rows: DmapRow[] = [
      ...onSiteRangeCols.map((col, idx) =>
        triForm(`ON${String(idx).padStart(2, '0')}`, 'FACRANGE0000001', `Chem ${col}`, 2023, {
          total_on_site_release: 5,
          total_off_site_release: 0,
          total_on_off_site_release: 5,
          [col]: '1',
        }),
      ),
      triForm('WT00', 'FACRANGE0000001', 'Waste Treatment Only', 2023, {
        total_on_site_release: 100,
        total_off_site_release: 0,
        total_on_off_site_release: 100,
        ...Object.fromEntries(wasteTreatmentCols.map((col) => [col, 'E3'])),
      }),
    ];
    stubFakeDmap({ 'tri.tri_form_r_ez': rows });

    const { items } = await makeService().getTriReleases(
      { facilityId: 'FACRANGE0000001', limit: 30 },
      createMockContext(),
    );

    const onSiteItems = items.filter((r) => r.chemicalName.startsWith('Chem '));
    expect(onSiteItems).toHaveLength(16);
    expect(onSiteItems.every((r) => r.includesRangeEstimate === true)).toBe(true);
    const wtItem = items.find((r) => r.chemicalName === 'Waste Treatment Only');
    expect(wtItem).toBeDefined();
    expect(wtItem).not.toHaveProperty('includesRangeEstimate');
  });

  it('converts N150 using water_total_release and uninj_*_tot_rel (never water_release_1..3 or uninj_total_release)', async () => {
    const westlakeRow: DmapRow = {
      doc_ctrl_num: '1323221820754',
      tri_facility_id: '70734BRDNCLOUIS',
      facility_name: 'WESTLAKE VINYLS CO',
      county_name: 'ASCENSION PARISH',
      state_abbr: 'LA',
      tri_chem_id: 'N150',
      cas_chem_name: 'Dioxin and dioxin-like compounds',
      reporting_year: '2023',
      form_type_ind: 'L',
      total_on_site_release: 2.4870815,
      total_off_site_release: 167.1577143,
      total_on_off_site_release: 169.6447958,
      air_total_release: 1.9918255,
      water_total_release: 0.495256,
      // Poison pound values that must NEVER be read:
      water_release_1: 0,
      water_release_2: 0.0010909,
      water_release_3: 999,
      land_total_release: 0,
      uninj_i_tot_rel: 0,
      uninj_iiv_tot_rel: 0,
      uninj_8795_tot_rel: 0,
      uninj_total_release: 999,
      fugitive_release_na: '0',
      stack_release_na: '0',
      water_release_na_1: '0',
      water_release_na_2: '0',
      rcra_c_release_na: '1',
      uninj_i_release_na: '1',
      one_time_release_qty: 422.5127,
      one_time_release_qty_na: '0',
      ons_efficiency_range_code_1: 'E5',
    };
    const rubiconRow: DmapRow = {
      doc_ctrl_num: '1325224093536',
      tri_facility_id: '70734RBCNN9156H',
      facility_name: 'RUBICON LLC',
      county_name: 'ASCENSION PARISH',
      state_abbr: 'LA',
      tri_chem_id: 'N150',
      cas_chem_name: 'Dioxin and dioxin-like compounds',
      reporting_year: '2025',
      form_type_ind: 'L',
      total_on_site_release: 0.728953,
      total_off_site_release: 0,
      total_on_off_site_release: 0.728953,
      air_total_release: 0.66577,
      water_total_release: 0,
      land_total_release: 0.063183,
      uninj_i_tot_rel: 0.063183,
      uninj_iiv_tot_rel: 0,
      uninj_8795_tot_rel: 0,
      // Poison pound value that must NEVER be read:
      uninj_total_release: 0.0001392,
      fugitive_release_na: '0',
      water_release_na_1: '1',
      rcra_c_release_na: '1',
      uninj_i_release_na: '0',
      one_time_release_qty_na: '1',
    };
    stubFakeDmap({ 'tri.tri_form_r_ez': [westlakeRow, rubiconRow] });

    const { items } = await makeService().searchTriReleases(
      { state: 'LA', includeReleaseBreakdown: true },
      createMockContext(),
    );

    const rubicon = items.find((r) => r.facilityId === '70734RBCNN9156H')!;
    const westlake = items.find((r) => r.facilityId === '70734BRDNCLOUIS')!;

    expect(westlake).toMatchObject({
      reportedUnit: 'grams',
      totalOnSiteReleasesInLbs: Number((2.4870815 / 453.59237).toPrecision(12)),
      offSiteReleasesInLbs: Number((167.1577143 / 453.59237).toPrecision(12)),
      totalReleasesInLbs: Number((169.6447958 / 453.59237).toPrecision(12)),
      releasesToAirInLbs: Number((1.9918255 / 453.59237).toPrecision(12)),
      releasesToWaterInLbs: Number((0.495256 / 453.59237).toPrecision(12)),
      oneTimeReleaseInLbs: Number((422.5127 / 453.59237).toPrecision(12)),
    });
    expect(westlake).not.toHaveProperty('includesRangeEstimate');
    expect(westlake).not.toHaveProperty('releasesToLandInLbs');
    expect(westlake).not.toHaveProperty('releasesToUndergroundInjectionInLbs');

    expect(rubicon).toMatchObject({
      reportedUnit: 'grams',
      releasesToAirInLbs: Number((0.66577 / 453.59237).toPrecision(12)),
      releasesToUndergroundInjectionInLbs: Number((0.063183 / 453.59237).toPrecision(12)),
      totalOnSiteReleasesInLbs: Number((0.728953 / 453.59237).toPrecision(12)),
    });
    // land_total_release (0.063183) - uninj (0.063183) = 0 with all land NA = "1" -> omitted.
    expect(rubicon).not.toHaveProperty('releasesToLandInLbs');
  });

  it('subtracts underground injection from land_total_release and honors land *_release_na sparsity', async () => {
    const invOrange = triSearchRow(
      '1323221856750',
      'FACORANGE000001',
      'INV NYLON ORANGE',
      'TX',
      'ORANGE',
      'Ammonia',
      2023,
      {
        land_total_release: 82000,
        uninj_i_tot_rel: 82000,
        uninj_iiv_tot_rel: 0,
        uninj_8795_tot_rel: 0,
        uninj_i_release_na: '0',
        oth_disp_release_na: '0',
        rcra_c_release_na: '1',
        total_on_site_release: 82000,
        total_off_site_release: 0,
        total_on_off_site_release: 82000,
      },
    );
    const invVictoria = triSearchRow(
      '1323222069902',
      'FACVICTOR000001',
      'INV NYLON VICTORIA',
      'TX',
      'VICTORIA',
      'Ammonia',
      2023,
      {
        land_total_release: 27546,
        uninj_i_tot_rel: 27546,
        uninj_iiv_tot_rel: 0,
        uninj_8795_tot_rel: 0,
        uninj_i_release_na: '0',
        rcra_c_release_na: '1',
        oth_disp_release_na: '1',
        total_on_site_release: 27546,
        total_off_site_release: 0,
        total_on_off_site_release: 27546,
      },
    );
    stubFakeDmap({ 'tri.tri_form_r_ez': [invOrange, invVictoria] });

    const { items } = await makeService().searchTriReleases(
      { state: 'TX', year: 2023, includeReleaseBreakdown: true },
      createMockContext(),
    );

    expect(items[0]).toMatchObject({
      facilityId: 'FACORANGE000001',
      releasesToUndergroundInjectionInLbs: 82000,
      releasesToLandInLbs: 0,
    });
    expect(items[1]).toMatchObject({
      facilityId: 'FACVICTOR000001',
      releasesToUndergroundInjectionInLbs: 27546,
    });
    expect(items[1]).not.toHaveProperty('releasesToLandInLbs');
  });

  it('short-circuits Form A rows on getTriReleases even with zeroed quantities and range codes', async () => {
    stubFakeDmap({
      'tri.tri_form_r_ez': [
        {
          doc_ctrl_num: '1323223263637',
          tri_facility_id: '9890WYKMXX1EIST',
          tri_chem_id: '0001330207',
          cas_chem_name: 'Xylene (mixed isomers)',
          reporting_year: '2023',
          form_type_ind: 'S',
          total_on_site_release: 0,
          total_off_site_release: 0,
          total_on_off_site_release: 0,
          air_total_release: 0,
          water_total_release: 0,
          land_total_release: 0,
          uninj_i_tot_rel: 0,
          one_time_release_qty: 0,
          one_time_release_qty_na: '0',
          stack_release_range_code: '1',
          certif_name: 'SYNTHETIC CERTIFIER',
        },
      ],
    });

    const { items } = await makeService().getTriReleases(
      { facilityId: '9890WYKMXX1EIST', year: 2023 },
      createMockContext(),
    );

    expect(items).toEqual([
      {
        facilityId: '9890WYKMXX1EIST',
        chemicalName: 'Xylene (mixed isomers)',
        chemicalId: '0001330207',
        casNumber: '1330-20-7',
        reportingYear: 2023,
        formType: 'A',
      },
    ]);
  });

  describe('sort_by: total_releases ranking, N150 gating, and notice composition', () => {
    const rankingRows: DmapRow[] = [
      triSearchRow(
        'D-LOW',
        'TX0000000000001',
        'SMALL PLANT',
        'TX',
        'HARRIS',
        'Ethylene oxide',
        2023,
        {
          tri_chem_id: '0000075218',
          total_on_site_release: 100,
          total_off_site_release: 50,
          total_on_off_site_release: 150,
        },
      ),
      triSearchRow(
        'D-TOP-B',
        'TX0000000000002',
        'TIE PLANT B',
        'TX',
        'HARRIS',
        'Ethylene oxide',
        2023,
        {
          tri_chem_id: '0000075218',
          total_on_site_release: 7274,
          total_off_site_release: 2977.65,
          total_on_off_site_release: 10251.65,
        },
      ),
      triSearchRow(
        'D-TOP-A',
        'TX0000000000003',
        'TIE PLANT A',
        'TX',
        'HARRIS',
        'Lead compounds',
        2023,
        {
          tri_chem_id: 'N420',
          total_on_site_release: 10251.65,
          total_off_site_release: 0,
          total_on_off_site_release: 10251.65,
        },
      ),
      triSearchRow(
        'D-N150',
        'TX0000000000004',
        'DIOXIN PLANT',
        'TX',
        'HARRIS',
        'Dioxin and dioxin-like compounds',
        2023,
        {
          tri_chem_id: 'N150',
          total_on_site_release: 10,
          total_off_site_release: 50000,
          total_on_off_site_release: 50010,
        },
      ),
    ];

    it('ranks descending with doc_ctrl_num tiebreak, deterministic paging, and excludes N150 with notice when unfiltered', async () => {
      const urls = stubFakeDmap({ 'tri.tri_form_r_ez': rankingRows });
      const ctx1 = createMockContext();
      const ctx2 = createMockContext();

      const page1 = await makeService().searchTriReleases(
        { state: 'TX', year: 2023, sortBy: 'total_releases', limit: 2 },
        ctx1,
      );
      const page2 = await makeService().searchTriReleases(
        { state: 'TX', year: 2023, sortBy: 'total_releases', offset: 2, limit: 2 },
        ctx2,
      );

      expect(urls[0]).toContain(`/tri_chem_id/notEquals/N150${BY_TOTAL_RELEASES_SORT}/1:3/json`);
      expect(page1.items.map((r) => r.facilityId)).toEqual(['TX0000000000003', 'TX0000000000002']);
      expect(page1.nextOffset).toBe(2);
      expect(page2.items.map((r) => r.facilityId)).toEqual(['TX0000000000001']);
      expect(page2).not.toHaveProperty('nextOffset');
      expect(getEnrichment(ctx1).notice).toContain('N150');
    });

    it('excludes N150 with notice when chemical_name can mix dioxin with pound-reported chemicals ("compounds")', async () => {
      const urls = stubFakeDmap({ 'tri.tri_form_r_ez': rankingRows });
      const ctx = createMockContext();

      const { items } = await makeService().searchTriReleases(
        { state: 'TX', year: 2023, chemicalName: 'compounds', sortBy: 'total_releases' },
        ctx,
      );

      expect(urls[0]).toContain('/tri_chem_id/notEquals/N150');
      expect(items.map((r) => r.chemicalId)).toEqual(['N420']);
      expect(getEnrichment(ctx).notice).toContain('N150');
    });

    it.each([
      ['chemicalId N150', { chemicalId: 'N150' }],
      ['chemicalName dioxin', { chemicalName: 'dioxin' }],
      ['chemicalName dioxin-like', { chemicalName: 'dioxin-like' }],
      [
        'chemicalName Dioxin and dioxin-like compounds',
        { chemicalName: 'Dioxin and dioxin-like compounds' },
      ],
    ])('keeps N150 with no notEquals filter and no notice for %s', async (_, filter) => {
      const urls = stubFakeDmap({ 'tri.tri_form_r_ez': rankingRows });
      const ctx = createMockContext();

      const { items } = await makeService().searchTriReleases(
        { state: 'TX', year: 2023, sortBy: 'total_releases', ...filter },
        ctx,
      );

      expect(urls[0]).not.toContain('notEquals/N150');
      expect(urls[0]).toContain(BY_TOTAL_RELEASES_SORT);
      expect(items.map((r) => r.chemicalId)).toEqual(['N150']);
      expect(items[0]?.reportedUnit).toBe('grams');
      expect(getEnrichment(ctx)).not.toHaveProperty('notice');
    });

    it.each([
      ['non-N150 chemicalId', { chemicalId: '0000075218' }],
      ['chemicalName Ethylene oxide', { chemicalName: 'Ethylene oxide' }],
    ])('omits notEquals/N150 and emits no dioxin notice for %s', async (_, filter) => {
      const urls = stubFakeDmap({ 'tri.tri_form_r_ez': rankingRows });
      const ctx = createMockContext();

      const { items } = await makeService().searchTriReleases(
        { state: 'TX', year: 2023, sortBy: 'total_releases', ...filter },
        ctx,
      );

      expect(urls[0]).not.toContain('notEquals/N150');
      expect(urls[0]).toContain(BY_TOTAL_RELEASES_SORT);
      expect(items.map((r) => r.totalReleasesInLbs)).toEqual([10251.65, 150]);
      expect(getEnrichment(ctx)).not.toHaveProperty('notice');
    });

    it('composes place-scan notice and dioxin-exclusion notice into one notice on both tool surfaces', async () => {
      initDmapService({} as AppConfig, {} as StorageService);
      const rows = Array.from({ length: 300 }, (_, n) =>
        triSearchRow(
          `1323${String(n).padStart(9, '0')}`,
          '20744VRNTB2200W',
          'VARIANT PLANT',
          'MD',
          'PRINCE WILLIAM',
          'Lead',
          2023,
          {
            tri_chem_id: '0007439921',
            total_on_site_release: 300 - n,
            total_off_site_release: 0,
            total_on_off_site_release: 300 - n,
          },
        ),
      );
      stubFakeDmap({ 'tri.tri_form_r_ez': rows });

      const call = await runToolContract(triSearchReleasesTool, {
        state: 'MD',
        county: "Prince George's",
        year: 2023,
        sort_by: 'total_releases',
      });

      expect(call.isError).toBeFalsy();
      const structured = call.structuredContent as { notice?: string };
      expect(structured.notice).toContain('searched by a distinctive word');
      expect(structured.notice).toContain('Dioxin and dioxin-like compounds (N150) are excluded');
      const text = textOf(call.content);
      expect(text).toContain('searched by a distinctive word');
      expect(text).toContain('Dioxin and dioxin-like compounds (N150) are excluded');
    });
  });
});

describe('issues #88 and #89: DMAP accent/quote/dash folding and place-name variants', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("matches SEMS city Cañon City in NFC and NFD, Coeur d’Alene with curly apostrophe, and Campbell's Cleaners against stored curly apostrophe (#88)", async () => {
    const sites = [
      semsSite('CO0001', 'CANON CITY', 'CO'),
      semsSite('CO0002', 'CANON CITY', 'CO'),
      semsSite('ID0001', "COEUR D'ALENE", 'ID'),
      semsSite('ID0002', 'COEUR D ALENE', 'ID'),
      {
        site_id: 'NM0001',
        name: 'CAMPBELL\u2019S CLEANERS',
        city_name: 'ALBUQUERQUE',
        fk_ref_state_code: 'NM',
      },
      {
        site_id: 'NM0002',
        name: 'CAMPBELL\u2019S CLEANERS (FORMER)',
        city_name: 'ALBUQUERQUE',
        fk_ref_state_code: 'NM',
      },
    ];
    stubFakeDmap({ 'sems.envirofacts_site': sites });
    const service = makeService();

    const nfc = await service.searchSuperfund(
      { state: 'CO', city: 'Cañon City' },
      createMockContext(),
    );
    expect(nfc.items.map((s) => s.siteId)).toEqual(['CO0001', 'CO0002']);

    const nfd = await service.searchSuperfund(
      { state: 'CO', city: 'Can\u0303on City' },
      createMockContext(),
    );
    expect(nfd.items.map((s) => s.siteId)).toEqual(['CO0001', 'CO0002']);

    const coeur = await service.searchSuperfund(
      { state: 'ID', city: 'Coeur d\u2019Alene' },
      createMockContext(),
    );
    expect(coeur.items.map((s) => s.siteId)).toEqual(['ID0001', 'ID0002']);

    const campbell = await service.searchSuperfund(
      { name: "Campbell's Cleaners" },
      createMockContext(),
    );
    expect(campbell.items.map((s) => s.siteId)).toEqual(['NM0001', 'NM0002']);
  });

  it('matches TRI chemical_name with curly apostrophe and en-dash, and county with curly apostrophe or Latin accent (#88)', async () => {
    const rows = [
      triSearchRow(
        '1',
        '77001HSTNP100MA',
        'PLANT',
        'TX',
        'HARRIS',
        "4,4'-Methylenedianiline",
        2023,
      ),
      triSearchRow('2', '20743PRNCG1500W', 'MD PLANT', 'MD', "PRINCE GEORGE'S", 'Lead', 2023),
      triSearchRow('3', '00960BYMN1000PR', 'PR PLANT', 'PR', 'BAYAMON MUNICIPIO', 'Lead', 2023),
      triSearchRow(
        '4',
        '77001HSTNP100MA',
        'PLANT',
        'TX',
        'HARRIS',
        'Alcohols, C8-16, γ-ω-perfluoro',
        2023,
      ),
      triSearchRow(
        '5',
        '77001HSTNP100MA',
        'PLANT',
        'TX',
        'HARRIS',
        'Alcohols, C8-16, α-ω-perfluoro',
        2023,
      ),
      triSearchRow(
        '6',
        '77001HSTNP100MA',
        'PLANT',
        'TX',
        'HARRIS',
        'Alcohols, C8-16, g-w-perfluoro',
        2023,
      ),
    ];
    stubFakeDmap({ 'tri.tri_form_r_ez': rows });
    const service = makeService();

    const curlyChem = await service.searchTriReleases(
      { state: 'TX', year: 2023, chemicalName: '4,4\u2019-Methylenedianiline' },
      createMockContext(),
    );
    expect(curlyChem.items.map((r) => r.chemicalName)).toEqual(["4,4'-Methylenedianiline"]);

    const enDashChem = await service.searchTriReleases(
      { state: 'TX', year: 2023, chemicalName: "4,4'\u2013Methylenedianiline" },
      createMockContext(),
    );
    expect(enDashChem.items.map((r) => r.chemicalName)).toEqual(["4,4'-Methylenedianiline"]);

    const curlyCounty = await service.searchTriReleases(
      { state: 'MD', year: 2023, county: 'Prince George\u2019s' },
      createMockContext(),
    );
    expect(curlyCounty.items.map((r) => r.countyName)).toEqual(["PRINCE GEORGE'S"]);

    const bayamonNfc = await service.searchTriReleases(
      { state: 'PR', county: 'Bayamón' },
      createMockContext(),
    );
    expect(bayamonNfc.items.map((r) => r.countyName)).toEqual(['BAYAMON MUNICIPIO']);

    const bayamonNfd = await service.searchTriReleases(
      { state: 'PR', county: 'Bayamo\u0301n' },
      createMockContext(),
    );
    expect(bayamonNfd.items.map((r) => r.countyName)).toEqual(['BAYAMON MUNICIPIO']);

    const greek = await service.searchTriReleases(
      { state: 'TX', year: 2023, chemicalName: 'γ-ω-perfluoro' },
      createMockContext(),
    );
    expect(greek.items.map((r) => r.chemicalName)).toEqual(['Alcohols, C8-16, γ-ω-perfluoro']);
  });

  it('matches SDWIS county Doña Ana in NFC and NFD against stored Dona Ana (#88)', async () => {
    const systems = [
      waterSystem(1, { pwsid: 'NM3500107', primacy_agency_code: 'NM', county_served: 'Dona Ana' }),
      waterSystem(2, { pwsid: 'NM3500200', primacy_agency_code: 'NM', county_served: 'Sandoval' }),
    ];
    const urls = stubFakeDmap(countyTables(systems));
    const service = makeService();

    const nfc = await service.searchWaterSystems(
      { state: 'NM', county: 'Doña Ana' },
      createMockContext(),
    );
    expect(nfc.items.map((s) => s.pwsid)).toEqual(['NM3500107']);
    expect(urls[0]).toContain('/county_served/contains/Do_a%20Ana/');

    const nfd = await service.searchWaterSystems(
      { state: 'NM', county: 'Don\u0303a Ana' },
      createMockContext(),
    );
    expect(nfd.items.map((s) => s.pwsid)).toEqual(['NM3500107']);
  });

  it('matches St./Saint, Ste./Sainte, and camelCase/spacing county and city variants across TRI, SDWIS, and SEMS (#89)', async () => {
    const urls = stubFakeDmap({
      'tri.tri_form_r_ez': [
        triSearchRow('1', '63101MO1', 'MO PLANT', 'MO', 'ST LOUIS', 'Lead', 2023),
        triSearchRow('2', '63102MO2', 'CITY PLANT', 'MO', 'ST LOUIS (CITY)', 'Lead', 2023),
        triSearchRow('3', '60101IL1', 'DUPAGE PLANT', 'IL', 'DUPAGE', 'Lead', 2023),
        triSearchRow('4', '60102IL2', 'DU PAGE PLANT', 'IL', 'DU PAGE', 'Lead', 2023),
        triSearchRow('5', '60103IL3', 'PAGE PLANT', 'IL', 'PAGE', 'Lead', 2023),
      ],
      ...countyTables([
        waterSystem(1, { pwsid: 'MO0001', primacy_agency_code: 'MO', county_served: 'St. Louis' }),
        waterSystem(2, {
          pwsid: 'MO0002',
          primacy_agency_code: 'MO',
          county_served: 'Franklin,St. Louis',
        }),
        waterSystem(3, {
          pwsid: 'MO0003',
          primacy_agency_code: 'MO',
          county_served: 'St. Louis city',
        }),
        waterSystem(4, {
          pwsid: 'MO0004',
          primacy_agency_code: 'MO',
          county_served: 'Ste. Genevieve',
        }),
        waterSystem(5, { pwsid: 'IL0001', primacy_agency_code: 'IL', county_served: 'DuPage' }),
      ]),
      'sems.envirofacts_site': [
        semsSite('MO1', 'ST LOUIS', 'MO'),
        semsSite('MO2', 'ST. LOUIS', 'MO'),
        semsSite('MO3', 'ST.  LOUIS', 'MO'),
        semsSite('MO4', 'LOUISIANA', 'MO'),
        semsSite('MO5', 'EAST LOUIS', 'MO'),
        semsSite('IL1', 'EAST ST LOUIS', 'IL'),
        semsSite('IL2', 'EAST SAINT LOUIS', 'IL'),
        semsSite('IL3', 'ST. LOUIS', 'IL'),
        semsSite('AR1', 'WEST HELENA', 'AR'),
        semsSite('CA1', 'ST. HELENA', 'CA'),
        semsSite('MS1', 'DE SOTO', 'MS'),
        semsSite('MS2', 'DESOTO', 'MS'),
      ],
    });
    const service = makeService();

    // TRI St. Louis / Saint Louis
    for (const county of ['St. Louis', 'St Louis', 'Saint Louis']) {
      const res = await service.searchTriReleases({ state: 'MO', county }, createMockContext());
      expect(res.items.map((r) => r.countyName)).toEqual(['ST LOUIS', 'ST LOUIS (CITY)']);
    }

    // TRI DuPage / Du Page probe on Page and exclude unrelated Page
    for (const county of ['DuPage', 'Du Page']) {
      const before = urls.length;
      const res = await service.searchTriReleases({ state: 'IL', county }, createMockContext());
      expect(res.items.map((r) => r.countyName)).toEqual(['DUPAGE', 'DU PAGE']);
      expect(urls[before]).toContain('/county_name/contains/Page/');
    }

    // Water St. Louis / Saint Louis excludes St. Louis city
    for (const county of ['St. Louis', 'Saint Louis']) {
      const res = await service.searchWaterSystems({ state: 'MO', county }, createMockContext());
      expect(res.items.map((s) => s.pwsid)).toEqual(['MO0001', 'MO0002']);
    }

    // Water Ste. Genevieve / Sainte Genevieve
    for (const county of ['Ste. Genevieve', 'Sainte Genevieve']) {
      const res = await service.searchWaterSystems({ state: 'MO', county }, createMockContext());
      expect(res.items.map((s) => s.pwsid)).toEqual(['MO0004']);
    }

    // Water Du Page / DuPage
    for (const county of ['Du Page', 'DuPage']) {
      const res = await service.searchWaterSystems({ state: 'IL', county }, createMockContext());
      expect(res.items.map((s) => s.pwsid)).toEqual(['IL0001']);
    }

    // SEMS St. Louis / Saint Louis matches ST LOUIS, ST. LOUIS, ST.  LOUIS and excludes LOUISIANA & EAST LOUIS
    for (const city of ['St. Louis', 'Saint Louis']) {
      const res = await service.searchSuperfund({ state: 'MO', city }, createMockContext());
      expect(res.items.map((s) => s.siteId)).toEqual(['MO1', 'MO2', 'MO3']);
    }

    // Non-leading saint word East St. Louis matches variants and excludes ST. LOUIS
    const east = await service.searchSuperfund(
      { state: 'IL', city: 'East St. Louis' },
      createMockContext(),
    );
    expect(east.items.map((s) => s.siteId)).toEqual(['IL1', 'IL2']);

    // St. Helena excludes WEST HELENA
    const helena = await service.searchSuperfund({ city: 'St. Helena' }, createMockContext());
    expect(helena.items.map((s) => s.siteId)).toEqual(['CA1']);

    // De Soto matches both DE SOTO and DESOTO
    const soto = await service.searchSuperfund(
      { state: 'MS', city: 'De Soto' },
      createMockContext(),
    );
    expect(soto.items.map((s) => s.siteId)).toEqual(['MS1', 'MS2']);
  });

  it('extractPlaceProbe handles camelCase, separate-word prefixes, accents, short remainders, and negative cases', () => {
    expect(extractPlaceProbe('DuPage')).toEqual({ probe: 'Page', variantProbe: true });
    expect(extractPlaceProbe('Du Page')).toEqual({ probe: 'Page', variantProbe: true });
    expect(extractPlaceProbe('McLean')).toEqual({ probe: 'Lean', variantProbe: true });
    expect(extractPlaceProbe('DeKalb')).toEqual({ probe: 'Kalb', variantProbe: true });
    expect(extractPlaceProbe('DeWitt')).toEqual({ probe: 'Witt', variantProbe: true });
    expect(extractPlaceProbe('La Crosse')).toEqual({ probe: 'Crosse', variantProbe: true });
    expect(extractPlaceProbe('Le Sueur')).toEqual({ probe: 'Sueur', variantProbe: true });
    expect(extractPlaceProbe('De Soto')).toEqual({ probe: 'Soto', variantProbe: true });
    expect(extractPlaceProbe('St. Louis')).toEqual({
      probe: 'Louis',
      variantProbe: true,
      saintKind: 'st',
    });
    expect(extractPlaceProbe('Saint Louis')).toEqual({
      probe: 'Louis',
      variantProbe: true,
      saintKind: 'st',
    });
    expect(extractPlaceProbe('Ste. Genevieve')).toEqual({
      probe: 'Genevieve',
      variantProbe: true,
      saintKind: 'ste',
    });
    expect(extractPlaceProbe('St. François')).toEqual({
      probe: 'François',
      variantProbe: true,
      saintKind: 'st',
    });
    expect(extractPlaceProbe('La Cañada')).toEqual({ probe: 'Cañada', variantProbe: true });
    expect(extractPlaceProbe('East St. Louis')).toEqual({
      probe: 'Louis',
      variantProbe: true,
      saintKind: 'st',
    });
    expect(extractPlaceProbe('South St. Paul')).toEqual({
      probe: 'South',
      variantProbe: true,
      saintKind: 'st',
    });
    expect(extractPlaceProbe('St. Joe')).toEqual({
      probe: 'Joe',
      variantProbe: true,
      saintKind: 'st',
    });
    expect(extractPlaceProbe('McRae')).toEqual({ probe: 'McRae', variantProbe: false });
    // Negative cases: go upstream intact
    expect(extractPlaceProbe('Denton')).toEqual({ probe: 'Denton', variantProbe: false });
    expect(extractPlaceProbe('Stanton')).toEqual({ probe: 'Stanton', variantProbe: false });
    expect(extractPlaceProbe('Lansing')).toEqual({ probe: 'Lansing', variantProbe: false });
    expect(extractPlaceProbe('DEWITT')).toEqual({ probe: 'DEWITT', variantProbe: false });
    expect(extractPlaceProbe('Doña Ana')).toEqual({ probe: 'Doña Ana', variantProbe: false });
    expect(extractPlaceProbe('Cañon City')).toEqual({ probe: 'Cañon City', variantProbe: false });
    expect(extractPlaceProbe('FAIRBANKS NORTH STAR')).toEqual({
      probe: 'FAIRBANKS NORTH STAR',
      variantProbe: false,
    });
  });

  it('foldDmapText folds Latin accents, curly quotes, dashes, and spaces while keeping Greek and _/? distinct', () => {
    expect(foldDmapText('Can\u0303on   City')).toBe('canon city');
    expect(foldDmapText('“Campbell’s” – Cleaners')).toBe('"campbell\'s" - cleaners');
    expect(foldDmapText('γ-ω-perfluoro')).toBe('γ-ω-perfluoro');
    expect(foldDmapText('α-ω-perfluoro')).not.toBe(foldDmapText('γ-ω-perfluoro'));
    expect(foldDmapText('g-w-perfluoro')).not.toBe(foldDmapText('γ-ω-perfluoro'));
    expect(foldDmapText('C_12')).toBe('c_12');
    expect(foldDmapText('C?12')).toBe('c?12');
    expect(placeNameKey('Ste. Genevieve')).toBe('stegenevieve');
    expect(placeNameKey('Sainte Genevieve')).toBe('stegenevieve');
  });

  it('runs foldDmapText, placeNameKey, extractPlaceProbe, and placeVariantQualifier in linear CPU time', () => {
    expectLinearCpu(foldDmapText);
    expectLinearCpu(placeNameKey);
    expectLinearCpu(extractPlaceProbe);
    expectLinearCpu(placeVariantQualifier);
  }, 0);
});
