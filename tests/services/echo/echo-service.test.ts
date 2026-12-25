/**
 * @fileoverview Tests for EchoService — verifies the ECHO REST requests the service builds and
 * how it normalizes the responses, with `fetch` stubbed at the HTTP boundary. Guards the
 * proximity-search param key (p_radius, not p_radius_mi), the get_dfr facility lookup (#10),
 * the two-step case search (#11), the facility profile built from one get_dfr body plus the
 * best-effort p_frs status row (#31, #36, #37), ECHO's in-band error classification (#35), and
 * the one deadline each search shares across its requests, retries, and backoffs (#42).
 * The tool tests stub getEchoService() wholesale, so the built requests and raw-field mapping
 * are only observable here.
 * @module tests/services/echo/echo-service.test
 */

import type { AppConfig } from '@cyanheads/mcp-ts-core/config';
import { JsonRpcErrorCode, McpError } from '@cyanheads/mcp-ts-core/errors';
import type { StorageService } from '@cyanheads/mcp-ts-core/storage';
import {
  createMockContext,
  getEnrichment,
  type MockContextLogger,
} from '@cyanheads/mcp-ts-core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { callBudget } from '@/services/call-budget.js';
import {
  EchoService,
  foldEchoAccents,
  formatEchoPlaceParam,
  formatFacilityNameParam,
} from '@/services/echo/echo-service.js';
import type { EpaCaseReport, EpaCivilCaseReport } from '@/services/echo/types.js';
import { answerAfter, expectLinearCpu, hang, track } from '../../helpers.js';
import {
  CASE_INFO_03_2014_7010_INLINE,
  CASE_INFO_FACILITY_110000506079,
  CASE_INFO_FACILITY_110000506079_CR,
  CASE_INFO_LA_2020,
  CASE_INFO_WA_2024_CIVIL,
  CASE_INFO_WA_CRIMINAL,
  CASE_PAGE_LA_2020_SORT13_P1,
  CASE_PAGE_WA_2024_CIVIL,
  CASE_PAGE_WA_CRIMINAL,
  CASE_REPORT_03_2014_7010,
  CASE_REPORT_06_2001_0066,
  CASE_REPORT_10_2026_0276,
  CASE_REPORT_INVALID,
  CASE_REPORT_WA_100446,
  CRCASE_REPORT_200,
  CRCASE_REPORT_1053,
  CRCASE_REPORT_1105,
  CRCASE_REPORT_1270,
  CRCASE_REPORT_INVALID_999999,
  DFR_BOEING_110017848105,
  DFR_BOEING_COMPLIANCE_SECTIONS_110017848105,
  DFR_BOEING_NOTICES_110017848105,
  DFR_EFFLUENT_SERIES_S_R_AND_LIMIT_VIOLATION,
  DFR_EIS_ONLY_110000897646,
  DFR_EMPTY_MALFORMED_12345,
  DFR_FLINT_MI0002310,
  DFR_HPV_OPEN_110059763536,
  DFR_HPV_RESOLVED_110008170237,
  DFR_PERMITS_110008170237,
  DFR_PHILLIPS66_110007182360,
  DFR_RCRA_ONLY_110005318012,
  DFR_RCRA_VIOLATION_SHAPES_110000459995,
  DFR_RMP_ONLY_110000536661,
  DFR_SDWIS_WA5300484,
  DFR_SDWIS_WA5389080,
  DFR_THREE_TRI_IDS_110015969941,
  DFR_TRUNCATED_EMPTY_MULTIPLE_FRS,
  DFR_USNR_110070322017,
  FACILITY_INFO_BOEING_110017848105,
  FACILITY_INFO_RCRA_ONLY_110005318012,
  FACILITY_INFO_USNR_110070322017,
  FACILITY_SEARCH_AIR_98108,
  FACILITY_SEARCH_AIR_98108_PAGE,
  FACILITY_SEARCH_LA_NAICS_325,
  FACILITY_SEARCH_LA_NAICS_325_SORT138_P1,
  FACILITY_SEARCH_MN_BRACED_3M,
  FACILITY_SEARCH_NUCOR_WA,
  FACILITY_SEARCH_NUCOR_WA_PAGE,
  FACILITY_SEARCH_SDWA_98108_INLINE,
  INVALID_ID_110000350509,
  QUERY_ID_NOT_FOUND,
  SDW_PAGE_WA_NTNCWS_CURRENT,
  SDW_PAGE_ZIP_59901_CURRENT,
  SDW_SYSTEMS_WA_NTNCWS_CURRENT,
  SDW_SYSTEMS_ZIP_59901_CURRENT,
} from './echo-fixtures.js';

/** Minimal get_facility_info payload — the service reads Results.Facilities + Results.TotalCount. */
const facilityResponse = {
  Results: {
    Facilities: [{ RegistryID: '110000350509', FacName: 'BOEING COMMERCIAL AIRPLANES' }],
    TotalCount: '1',
  },
};

/** The ECHO endpoint a request URL targets (its last path segment). */
const endpointOf = (url: URL) => url.pathname.split('/').pop();

/**
 * ECHO echoes the parameters it honors in `Results.QueryParameters` on its search endpoints.
 * A stubbed search answer that sets no QueryParameters echoes every parameter sent, as ECHO
 * does for a request whose filters it all honors.
 */
function withEcho(url: URL, body: unknown): unknown {
  const results = (body as { Results?: Record<string, unknown> } | undefined)?.Results;
  if (!/get_(facility|case)_info$/.test(url.pathname) || !results || results.QueryParameters) {
    return body;
  }
  const echoed = [...url.searchParams].map(([QP, QV]) => ({ QP, QV }));
  return { ...(body as object), Results: { ...results, QueryParameters: echoed } };
}

/** Stub the global fetch, capturing every requested URL and answering with `respond(url)`. */
function stubFetch(respond: (url: URL) => unknown): URL[] {
  const urls: URL[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const url = new URL(String(input));
    urls.push(url);
    return Promise.resolve(
      new Response(JSON.stringify(withEcho(url, respond(url))), { status: 200 }),
    );
  });
  return urls;
}

/** The `qcolumns` the facility search requests: the ECHO columns its rows map. */
const SEARCH_QCOLUMNS = '1,2,3,4,5,6,7,19,20,28,37,38,43,62,70,83,93,100,101,102,103,138';

/** The package identity the framework reads from package.json into AppConfig.pkg. */
const PACKAGE = { name: '@cyanheads/epa-mcp-server', version: '9.8.7' };

const newService = () => new EchoService({ pkg: PACKAGE } as AppConfig, {} as StorageService);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('EchoService request identity', () => {
  it('sends a User-Agent naming the package and its version from config', async () => {
    const userAgents: Array<string | null> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      userAgents.push(new Headers(init?.headers).get('User-Agent'));
      return Promise.resolve(
        new Response(JSON.stringify(withEcho(new URL(String(input)), facilityResponse)), {
          status: 200,
        }),
      );
    });

    await newService().searchFacilities({ zipCodes: ['98108'] }, createMockContext());

    expect(userAgents).toEqual(['@cyanheads/epa-mcp-server/9.8.7']);
  });
});

describe('EchoService.searchFacilities', () => {
  let service: EchoService;

  beforeEach(() => {
    // The constructor ignores config/storage and reads only getServerConfig().echoBaseUrl,
    // which defaults to the public ECHO host when the env var is unset.
    service = newService();
  });

  it('builds the proximity query with p_radius (not p_radius_mi)', async () => {
    const urls = stubFetch(() => facilityResponse);

    await service.searchFacilities(
      { latitude: 47.917, longitude: -122.248, radiusMiles: 10 },
      createMockContext(),
    );

    expect(urls).toHaveLength(1);
    const params = urls[0]!.searchParams;
    expect(endpointOf(urls[0]!)).toBe('echo_rest_services.get_facility_info');
    expect(params.get('p_radius')).toBe('10');
    expect(params.has('p_radius_mi')).toBe(false);
    expect(params.get('p_lat')).toBe('47.917');
    expect(params.get('p_long')).toBe('-122.248');
  });

  it('logs endpoint labels for discovery and pages without request URLs', async () => {
    const urls = stubFetch((url) => {
      const discovery = /get_(facility|case)_info$/.test(url.pathname);
      return {
        Results: discovery
          ? { QueryID: '841', QueryRows: '1' }
          : { ...facilityResponse.Results, Cases: [{ CaseNumber: 'CASE-1' }] },
      };
    });
    const ctx = createMockContext();
    await service.searchFacilities({ states: ['WA'] }, ctx);
    await service.searchViolations({ states: ['WA'] }, ctx);

    const calls = (ctx.log as MockContextLogger).calls;
    const logs = JSON.stringify(calls);
    expect(urls).toHaveLength(4);
    for (const url of urls) {
      expect(logs).not.toContain(url.toString());
      expect(logs).not.toContain(url.search.slice(1));
    }
    const logData = calls.map((call) => call.data as { endpoint?: string; queryId?: string });
    expect(logData.map((data) => data.endpoint)).toEqual([
      'echo_rest_services.get_facility_info',
      'echo_rest_services.get_qid',
      'case_rest_services.get_case_info',
      'case_rest_services.get_qid',
    ]);
    const pageLogs = logData.filter((data) => data.endpoint?.endsWith('.get_qid'));
    expect(pageLogs.map((data) => data.queryId)).toEqual(['841', '841']);
  });

  it('forwards latitude/longitude of 0 alongside p_radius', async () => {
    const urls = stubFetch(() => facilityResponse);

    await service.searchFacilities(
      { latitude: 0, longitude: 0, radiusMiles: 25 },
      createMockContext(),
    );

    const params = urls[0]!.searchParams;
    expect(params.get('p_lat')).toBe('0');
    expect(params.get('p_long')).toBe('0');
    expect(params.get('p_radius')).toBe('25');
    expect(params.has('p_radius_mi')).toBe(false);
  });

  it('regression #38: builds geographic queries with p_st and p_ct, no radius param', async () => {
    const urls = stubFetch(() => facilityResponse);

    await service.searchFacilities(
      { zipCodes: ['98204'], states: ['WA'], city: 'EVERETT' },
      createMockContext(),
    );

    const params = urls[0]!.searchParams;
    expect(params.get('p_zip')).toBe('98204');
    expect(params.get('p_st')).toBe('WA');
    expect(params.get('p_ct')).toBe('EVERETT');
    expect(params.has('p_state')).toBe(false);
    expect(params.has('p_city')).toBe(false);
    expect(params.has('p_radius')).toBe(false);
    expect(params.has('p_lat')).toBe(false);
    expect(params.has('p_long')).toBe(false);
  });

  it('regression #73: sends a state or ZIP list as one comma-joined p_st or p_zip, beside the other filters', async () => {
    const urls = stubFetch(() => facilityResponse);

    await service.searchFacilities(
      {
        states: ['WA', 'OR'],
        zipCodes: ['98660', '97217'],
        county: 'CLARK',
        latitude: 45.628,
        longitude: -122.674,
        radiusMiles: 5,
      },
      createMockContext(),
    );

    const params = urls[0]!.searchParams;
    expect(params.getAll('p_st')).toEqual(['WA,OR']);
    expect(params.getAll('p_zip')).toEqual(['98660,97217']);
    expect(params.get('p_co')).toBe('CLARK');
    expect(params.get('p_radius')).toBe('5');
  });

  it('regression #78: asks ECHO for 25 facilities when no limit is given, and for limit rows otherwise', async () => {
    const urls = stubFetch(() => facilityResponse);

    await service.searchFacilities({ states: ['WA'] }, createMockContext());
    await service.searchFacilities({ states: ['WA'], limit: 2500 }, createMockContext());

    expect(urls.map((url) => url.searchParams.get('responseset'))).toEqual(['25', '2500']);
  });

  it('regression #38: has_violation sends p_cs=3 and active_only p_act=Y', async () => {
    const urls = stubFetch(() => facilityResponse);

    await service.searchFacilities(
      { zipCodes: ['98108'], hasViolation: true, activeOnly: true },
      createMockContext(),
    );

    const params = urls[0]!.searchParams;
    expect(params.get('p_cs')).toBe('3');
    expect(params.get('p_act')).toBe('Y');
    expect(params.has('p_sv_flag')).toBe(false);
  });

  it.each([
    ['CAA', 'A'],
    ['CWA', 'W'],
    ['RCRA', 'R'],
    ['TRI', 'T'],
    ['SDWA', 'S'],
  ] as const)(
    'regression #38: program %s sends ECHO media code p_med=%s',
    async (program, code) => {
      const urls = stubFetch(() => facilityResponse);

      await service.searchFacilities({ zipCodes: ['98108'], program }, createMockContext());

      expect(urls[0]!.searchParams.get('p_med')).toBe(code);
      expect(urls[0]!.searchParams.has('p_naa')).toBe(false);
    },
  );

  it('sends no p_cs, p_med, or p_act without those filters', async () => {
    const urls = stubFetch(() => facilityResponse);

    await service.searchFacilities({ zipCodes: ['98108'] }, createMockContext());

    const keys = [...urls[0]!.searchParams.keys()].sort();
    expect(keys).toEqual(['output', 'p_zip', 'qcolumns', 'responseset']);
  });

  it('regression #38: maps rows from the columns it requests on both requests', async () => {
    const urls = stubFetch((url) =>
      endpointOf(url) === 'echo_rest_services.get_facility_info'
        ? FACILITY_SEARCH_AIR_98108
        : FACILITY_SEARCH_AIR_98108_PAGE,
    );

    const result = await service.searchFacilities(
      { zipCodes: ['98108'], program: 'CAA', limit: 3 },
      createMockContext(),
    );

    expect(urls.map(endpointOf)).toEqual([
      'echo_rest_services.get_facility_info',
      'echo_rest_services.get_qid',
    ]);
    expect(urls.map((url) => url.searchParams.get('qcolumns'))).toEqual([
      SEARCH_QCOLUMNS,
      SEARCH_QCOLUMNS,
    ]);
    expect(result.totalCount).toBe(26);
    expect(result.nextOffset).toBe(3);
    expect(result.items).toEqual([
      {
        registryId: '110000489481',
        name: 'ACE GALVANIZING INC 96TH',
        street: '429 S 96TH',
        city: 'SEATTLE',
        state: 'WA',
        zip: '98108',
        county: 'KING',
        fipsCode: '53033',
        latitude: 47.516933,
        longitude: -122.328652,
        complianceStatus: 'Violation Identified',
        programs: { air: true, water: true, rcra: true, tri: true, sdwa: false },
        triFacilityIds: ['98108CCLVN429SO'],
        triReleasesTransfersInLbs: 178807,
        inspectionCount: 5,
        totalPenaltiesInDollars: 0,
      },
      {
        registryId: '110001916927',
        name: 'AERO LAC INC',
        street: '420 S 96TH ST',
        city: 'SEATTLE',
        state: 'WA',
        zip: '98108',
        county: 'KING',
        fipsCode: '53033',
        latitude: 47.51832,
        longitude: -122.327944,
        complianceStatus: 'No Violation Identified',
        programs: { air: true, water: false, rcra: true, tri: false, sdwa: false },
        triFacilityIds: [],
        inspectionCount: 1,
        totalPenaltiesInDollars: 0,
      },
      {
        registryId: '110000489579',
        name: 'ART BRASS PLATING INC SEATTLE',
        street: '5516 3RD AVE S',
        city: 'SEATTLE',
        state: 'WA',
        zip: '98108',
        county: 'KING',
        fipsCode: '53033',
        latitude: 47.552916,
        longitude: -122.330352,
        complianceStatus: 'No Violation Identified',
        programs: { air: true, water: false, rcra: true, tri: true, sdwa: false },
        triFacilityIds: ['98108RTBRS55163'],
        inspectionCount: 7,
        totalPenaltiesInDollars: 5000,
      },
    ]);
  });

  it('regression #38: reads a one-row match ECHO returns inline without paging', async () => {
    const urls = stubFetch(() => FACILITY_SEARCH_SDWA_98108_INLINE);

    const result = await service.searchFacilities(
      { zipCodes: ['98108'], program: 'SDWA', limit: 3 },
      createMockContext(),
    );

    expect(urls).toHaveLength(1);
    expect(result.totalCount).toBe(1);
    expect(result).not.toHaveProperty('nextOffset');
    expect(result.items).toEqual([
      expect.objectContaining({
        registryId: '110052458023',
        programs: { air: false, water: false, rcra: false, tri: false, sdwa: true },
        latitude: 47.56249,
        longitude: -122.32412,
      }),
    ]);
  });

  it('returns an empty page without paging when nothing matches', async () => {
    const urls = stubFetch(() => ({
      Results: { Message: 'Success', QueryID: '779', QueryRows: '0' },
    }));

    const result = await service.searchFacilities(
      { zipCodes: ['98108'], hasViolation: true, program: 'SDWA' },
      createMockContext(),
    );

    expect(urls).toHaveLength(1);
    expect(result).toEqual({ items: [], totalCount: 0 });
  });

  it('regression #38: fails without paging when ECHO drops a sent filter', async () => {
    // ECHO answers an unrecognized parameter by leaving it out of QueryParameters.
    const urls = stubFetch(() => ({
      Results: {
        Message: 'Success',
        QueryID: '87',
        QueryRows: '101808',
        QueryParameters: [
          { QP: 'output', QV: 'JSON' },
          { QP: 'p_st', QV: 'WA' },
          { QP: 'responseset', QV: '50' },
        ],
      },
    }));

    const error = await service
      .searchFacilities({ states: ['WA'], city: 'SEATTLE' }, createMockContext())
      .catch((e: unknown) => e);

    expect(urls).toHaveLength(1);
    expect(error).toMatchObject({
      code: JsonRpcErrorCode.InternalError,
      message: expect.stringContaining('p_ct'),
      data: { droppedParameters: ['p_ct'], retryable: false },
    });
  });

  it('pages through a bounded response set and preserves the full match count', async () => {
    const urls = stubFetch((url) =>
      endpointOf(url) === 'echo_rest_services.get_facility_info'
        ? { Results: { QueryID: '841', QueryRows: '330' } }
        : {
            Results: {
              Facilities: [
                { RegistryID: '110005351555', FacName: 'First facility' },
                { RegistryID: '110005351556', FacName: 'Second facility' },
              ],
              QueryRows: '330',
              PageNo: '1',
            },
          },
    );

    const result = await service.searchFacilities(
      { zipCodes: ['98101'], limit: 1 },
      createMockContext(),
    );

    expect(result.items).toEqual([
      expect.objectContaining({ registryId: '110005351555', name: 'First facility' }),
    ]);
    expect(result.totalCount).toBe(330);
    expect(result.nextOffset).toBe(1);
    expect(urls).toHaveLength(2);
    expect(urls[0]!.searchParams.get('responseset')).toBe('1');
    expect(urls[0]!.searchParams.has('p_limit')).toBe(false);
    expect(endpointOf(urls[1]!)).toBe('echo_rest_services.get_qid');
    expect(urls[1]!.searchParams.get('qid')).toBe('841');
    expect(urls[1]!.searchParams.get('pageno')).toBe('1');
  });
});

/** 147 rows standing in for the WA `p_fn=BOEING` search, in ECHO's get_qid order. */
const BOEING_ROWS = Array.from({ length: 147 }, (_, i) => ({
  RegistryID: String(110070000000 + i),
  FacName: `BOEING FACILITY ${i}`,
}));

/**
 * Answers a search as ECHO does for a large match: discovery reports QueryRows and returns no rows,
 * and get_qid page n holds rows (n - 1) × responseset onward, responseset taken from discovery.
 */
function servePagedSearch(
  discoveryEndpoint: string,
  queryId: string,
  rowsKey: 'Facilities' | 'Cases',
  rows: ReadonlyArray<Record<string, string>>,
): URL[] {
  let pageSize = 0;
  return stubFetch((url) => {
    if (endpointOf(url) === discoveryEndpoint) {
      pageSize = Number(url.searchParams.get('responseset'));
      return { Results: { Message: 'Success', QueryID: queryId, QueryRows: String(rows.length) } };
    }
    const pageno = Number(url.searchParams.get('pageno'));
    return {
      Results: {
        QueryID: queryId,
        PageNo: String(pageno),
        [rowsKey]: rows.slice((pageno - 1) * pageSize, pageno * pageSize),
      },
    };
  });
}

/** A facility search large enough to page. */
const serveSearch = (rows: ReadonlyArray<Record<string, string>>): URL[] =>
  servePagedSearch('echo_rest_services.get_facility_info', '224', 'Facilities', rows);

describe('regression #53: EchoService.searchFacilities pages by offset', () => {
  const idsOf = (page: { items: Array<{ registryId: string }> }) =>
    page.items.map((facility) => facility.registryId);
  const rowIds = (from: number, to: number) =>
    BOEING_ROWS.slice(from, to).map((row) => row.RegistryID);
  const search = (offset: number, limit = 50) =>
    newService().searchFacilities(
      { states: ['WA'], facilityName: 'BOEING', limit, offset },
      createMockContext(),
    );

  it('reads the get_qid page an aligned offset starts, discovery sized to the limit', async () => {
    const urls = serveSearch(BOEING_ROWS);

    const page = await search(50);

    expect(urls.map(endpointOf)).toEqual([
      'echo_rest_services.get_facility_info',
      'echo_rest_services.get_qid',
    ]);
    expect(urls[0]!.searchParams.get('responseset')).toBe('50');
    expect(urls[1]!.searchParams.get('qid')).toBe('224');
    expect(urls[1]!.searchParams.get('pageno')).toBe('2');
    expect(idsOf(page)).toEqual(rowIds(50, 100));
    expect(page).toMatchObject({ totalCount: 147, nextOffset: 100 });
  });

  it('reads the two pages an unaligned offset spans and returns limit rows from it', async () => {
    const urls = serveSearch(BOEING_ROWS);

    const page = await search(25);

    expect(urls.slice(1).map((url) => url.searchParams.get('pageno'))).toEqual(['1', '2']);
    expect(idsOf(page)).toEqual(rowIds(25, 75));
    expect(page).toMatchObject({ totalCount: 147, nextOffset: 75 });
  });

  it('reads one page for an unaligned offset on the last page, with no next offset', async () => {
    const urls = serveSearch(BOEING_ROWS);

    const page = await search(125);

    expect(urls.slice(1).map((url) => url.searchParams.get('pageno'))).toEqual(['3']);
    expect(idsOf(page)).toEqual(rowIds(125, 147));
    expect(page).not.toHaveProperty('nextOffset');
  });

  it('runs discovery afresh on every call, carrying no query ID from one call to the next', async () => {
    const urls = serveSearch(BOEING_ROWS);
    const service = newService();

    for (const offset of [0, 50]) {
      await service.searchFacilities(
        { states: ['WA'], facilityName: 'BOEING', limit: 50, offset },
        createMockContext(),
      );
    }

    expect(urls.map(endpointOf)).toEqual([
      'echo_rest_services.get_facility_info',
      'echo_rest_services.get_qid',
      'echo_rest_services.get_facility_info',
      'echo_rest_services.get_qid',
    ]);
  });

  it('reads the rows discovery sends inline as page 1 of an unaligned offset, and get_qid for the page after', async () => {
    const rows = BOEING_ROWS.slice(0, 3);
    const urls = stubFetch((url) => {
      if (endpointOf(url) === 'echo_rest_services.get_facility_info') {
        return { Results: { QueryID: '224', QueryRows: '3', Facilities: rows.slice(0, 2) } };
      }
      const pageno = Number(url.searchParams.get('pageno'));
      return { Results: { QueryID: '224', Facilities: rows.slice((pageno - 1) * 2, pageno * 2) } };
    });

    const page = await search(1, 2);

    expect(urls.slice(1).map((url) => url.searchParams.get('pageno'))).toEqual(['2']);
    expect(idsOf(page)).toEqual(rowIds(1, 3));
    expect(page.totalCount).toBe(3);
    expect(page).not.toHaveProperty('nextOffset');
  });

  it.each([
    [50, 3],
    [40, 4],
    [100, 2],
  ])(
    'walks every row once at limit %i across %i pages, the last carrying no next offset',
    async (limit, pages) => {
      serveSearch(BOEING_ROWS);
      const seen: string[] = [];
      let calls = 0;
      for (let offset: number | undefined = 0; offset !== undefined; calls++) {
        const page = await search(offset, limit);
        seen.push(...idsOf(page));
        offset = page.nextOffset;
      }
      expect(calls).toBe(pages);
      expect(seen).toEqual(rowIds(0, 147));
    },
  );

  it.each([147, 150])(
    'answers offset %i, past the end, with an empty page and no get_qid request',
    async (offset) => {
      const urls = serveSearch(BOEING_ROWS);

      const page = await search(offset);

      expect(urls).toHaveLength(1);
      expect(page).toEqual({ items: [], totalCount: 147 });
    },
  );

  it('fails instead of ending the list when ECHO serves an empty page short of its match', async () => {
    const urls = stubFetch((url) =>
      endpointOf(url) === 'echo_rest_services.get_facility_info'
        ? { Results: { QueryID: '224', QueryRows: '147' } }
        : { Results: { QueryID: '224', PageNo: '2', Facilities: [] } },
    );

    const error = await search(50).catch((e: unknown) => e);

    expect(urls).toHaveLength(2);
    expect(error).toMatchObject({
      code: JsonRpcErrorCode.ServiceUnavailable,
      message: expect.stringContaining('matched 147 rows but returned none from row 51'),
    });
  });

  it('fails when ECHO reports matches without a query ID', async () => {
    stubFetch(() => ({ Results: { QueryRows: '147' } }));

    const error = await search(0).catch((e: unknown) => e);

    expect(error).toMatchObject({
      code: JsonRpcErrorCode.ServiceUnavailable,
      message: 'ECHO facility search returned matches without a query ID.',
    });
  });

  it('pages a proximity search the same way', async () => {
    const urls = serveSearch(BOEING_ROWS);

    const page = await newService().searchFacilities(
      { latitude: 47.53, longitude: -122.3, radiusMiles: 5, limit: 50, offset: 100 },
      createMockContext(),
    );

    expect(urls[0]!.searchParams.get('p_radius')).toBe('5');
    expect(urls[0]!.searchParams.get('responseset')).toBe('50');
    expect(urls[1]!.searchParams.get('pageno')).toBe('3');
    expect(idsOf(page)).toEqual(rowIds(100, 147));
  });
});

describe('regression #61: facility name, county, FIPS, and NAICS filters', () => {
  it('sends facility_name as p_fn, county as p_co, and naics as p_ncs, as given', async () => {
    const urls = stubFetch(() => facilityResponse);

    await newService().searchFacilities(
      { states: ['WA'], county: 'KING', facilityName: 'BOEING PLANT', naics: '3364' },
      createMockContext(),
    );

    const params = urls[0]!.searchParams;
    expect([...params.keys()].sort()).toEqual([
      'output',
      'p_co',
      'p_fn',
      'p_ncs',
      'p_st',
      'qcolumns',
      'responseset',
    ]);
    expect([params.get('p_co'), params.get('p_fn'), params.get('p_ncs')]).toEqual([
      'KING',
      'BOEING PLANT',
      '3364',
    ]);
  });

  it('sends county_fips as p_fips, alone', async () => {
    const urls = stubFetch(() => facilityResponse);

    await newService().searchFacilities({ countyFips: '53033' }, createMockContext());

    expect(urls[0]!.searchParams.get('p_fips')).toBe('53033');
    expect([...urls[0]!.searchParams.keys()].sort()).toEqual([
      'output',
      'p_fips',
      'qcolumns',
      'responseset',
    ]);
  });

  it('splits space-separated TRIIDs into triFacilityIds; null TRIIDs read as none', async () => {
    stubFetch((url) =>
      endpointOf(url) === 'echo_rest_services.get_facility_info'
        ? FACILITY_SEARCH_NUCOR_WA
        : FACILITY_SEARCH_NUCOR_WA_PAGE,
    );

    const page = await newService().searchFacilities(
      { states: ['WA'], facilityName: 'NUCOR', limit: 5 },
      createMockContext(),
    );

    const [harris, nucor] = page.items;
    expect(harris).toMatchObject({
      registryId: '110042146638',
      name: 'HARRIS REBAR AUBURN',
      triFacilityIds: [],
      programs: { tri: false },
    });
    expect(nucor).toMatchObject({
      registryId: '110015969941',
      triFacilityIds: ['98106HCKTT2424S', '98106SLMNB2424S', '98106STTLS2414S'],
      programs: { tri: true },
      triReleasesTransfersInLbs: 5830668,
    });
  });
});

describe('EchoService.getFacility', () => {
  it('regression #10: looks the Registry ID up through get_dfr, never get_facility_info p_id', async () => {
    const urls = stubFetch((url) =>
      endpointOf(url) === 'dfr_rest_services.get_dfr'
        ? {
            Results: {
              RegistryID: '110005351555',
              Permits: [
                { EPASystem: 'FRS', FacilityName: 'NUMERIC ID FACILITY', FacilityState: 'WA' },
                { EPASystem: 'ICIS-Air', Statute: 'CAA' },
              ],
            },
          }
        : {},
    );

    const profile = await newService().getFacility('110005351555', createMockContext());

    expect(endpointOf(urls[0]!)).toBe('dfr_rest_services.get_dfr');
    expect(urls[0]!.searchParams.get('p_id')).toBe('110005351555');
    // get_facility_info takes program IDs in p_id; the status lookup (#36) uses p_frs.
    const facilityInfo = urls.filter(
      (url) => endpointOf(url) === 'echo_rest_services.get_facility_info',
    );
    expect(facilityInfo.map((url) => url.searchParams.has('p_id'))).toEqual([false]);
    expect(profile).toMatchObject({
      registryId: '110005351555',
      name: 'NUMERIC ID FACILITY',
      state: 'WA',
      programs: { air: true, water: false, rcra: false, tri: false, sdwa: false },
    });
  });

  it('reads name, address, and coordinates from the FRS permit record, else SpatialMetadata', async () => {
    // The FRS record and SpatialMetadata carry the same coordinates, so each case removes one.
    const { SpatialMetadata: _spatial, ...withoutSpatial } = DFR_BOEING_110017848105.Results;
    stubFetch((url) =>
      endpointOf(url) === 'dfr_rest_services.get_dfr' ? { Results: withoutSpatial } : {},
    );

    const profile = await newService().getFacility('110017848105', createMockContext());

    expect(profile).toMatchObject({
      registryId: '110017848105',
      name: 'BOEING NORTH BOEING FIELD',
      street: '7500 E MARGINAL WAY S',
      city: 'SEATTLE',
      state: 'WA',
      zip: '98108',
      latitude: 47.531169,
      longitude: -122.310812,
    });

    vi.restoreAllMocks();
    const frsWithoutCoordinates = {
      Results: {
        ...DFR_BOEING_110017848105.Results,
        Permits: DFR_BOEING_110017848105.Results.Permits.map((permit) =>
          permit.EPASystem === 'FRS' ? { ...permit, Latitude: null, Longitude: null } : permit,
        ),
      },
    };
    stubFetch((url) =>
      endpointOf(url) === 'dfr_rest_services.get_dfr' ? frsWithoutCoordinates : {},
    );

    const fallback = await newService().getFacility('110017848105', createMockContext());

    expect(fallback).toMatchObject({ latitude: 47.531169, longitude: -122.310812 });
  });

  it('resolves a TRI facility ID passed as p_id to its Registry ID', async () => {
    const urls = stubFetch((url) =>
      endpointOf(url) === 'dfr_rest_services.get_dfr' ? DFR_USNR_110070322017 : {},
    );

    const profile = await newService().getFacility('9867WSNRWD1981S', createMockContext());

    expect(urls[0]!.searchParams.get('p_id')).toBe('9867WSNRWD1981S');
    expect(profile).toMatchObject({ registryId: '110070322017', name: 'USNR WOODLAND DIVISION' });
  });
});

describe('EchoService.fetchJson retry classification', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Runs `call` to completion under fake timers, returning its rejection. */
  async function settle(call: Promise<unknown>): Promise<unknown> {
    const outcome = call.then(
      () => {
        throw new Error('expected a rejection');
      },
      (error: unknown) => error,
    );
    await vi.runAllTimersAsync();
    return outcome;
  }

  it('retries an unrecognized ErrorMessage body four times as ServiceUnavailable', async () => {
    const urls = stubFetch(() => ({ Results: { Error: { ErrorMessage: 'Unavailable' } } }));

    const error = await settle(
      newService().searchFacilities({ zipCodes: ['98108'] }, createMockContext()),
    );

    expect(urls).toHaveLength(4);
    expect(error).toMatchObject({
      code: JsonRpcErrorCode.ServiceUnavailable,
      message: 'ECHO API error: Unavailable (failed after 4 attempts)',
    });
  });

  it('regression #59: retries an unrecognized top-level get_case_report Error, never reading it as case_not_found', async () => {
    const urls = stubFetch(() => ({ Error: { ErrorMessage: 'Unavailable' } }));

    const error = await settle(newService().getCase('03-2014-7010', createMockContext()));

    expect(urls.map(endpointOf)).toEqual(Array(4).fill('case_rest_services.get_case_report'));
    expect(error).toMatchObject({
      code: JsonRpcErrorCode.ServiceUnavailable,
      message: 'ECHO API error: Unavailable (failed after 4 attempts)',
    });
  });

  it('retries an HTTP 503 four times', async () => {
    const urls: URL[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      urls.push(new URL(String(input)));
      return Promise.resolve(new Response('Service Unavailable', { status: 503 }));
    });

    const error = await settle(newService().getFacility('110017848105', createMockContext()));

    expect(urls.map(endpointOf)).toEqual(Array(4).fill('dfr_rest_services.get_dfr'));
    expect(error).toMatchObject({ code: JsonRpcErrorCode.ServiceUnavailable });
  });

  it('regression #72: a malformed JSON body fails after one request as SerializationError', async () => {
    const urls: URL[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      urls.push(new URL(String(input)));
      return Promise.resolve(new Response('{ broken', { status: 200 }));
    });

    const error = await settle(
      newService().searchFacilities({ states: ['WA'], limit: 1 }, createMockContext()),
    );

    expect(urls).toHaveLength(1);
    expect(error).toBeInstanceOf(McpError);
    expect(error).toMatchObject({
      code: JsonRpcErrorCode.SerializationError,
      message: 'ECHO returned a response that is not JSON.',
    });
    expect((error as McpError).cause).toBeInstanceOf(SyntaxError);
  });

  describe('regression #72: transport and HTTP failures still retry', () => {
    /** A 200 whose body stream fails after its first chunk. */
    const truncatedBody = () =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('{"Results":'));
            controller.error(new TypeError('terminated'));
          },
        }),
        { status: 200 },
      );

    it.each([
      ['a rejected fetch', () => Promise.reject(new TypeError('fetch failed'))],
      ['a body read that fails mid-stream', () => Promise.resolve(truncatedBody())],
      ['an HTTP 503', () => Promise.resolve(new Response('Unavailable', { status: 503 }))],
      ['an HTTP 429', () => Promise.resolve(new Response('Too Many', { status: 429 }))],
      [
        'an HTML page instead of JSON',
        () => Promise.resolve(new Response('<!DOCTYPE html><html></html>', { status: 200 })),
      ],
    ] as const)('%s is attempted four times', async (_label, respond) => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(respond);

      await settle(
        newService().searchFacilities({ states: ['WA'], limit: 1 }, createMockContext()),
      );

      expect(fetchSpy).toHaveBeenCalledTimes(4);
    });
  });

  it('regression #35: an invalid-ID body fails after one request as facility_not_found', async () => {
    const urls = stubFetch(() => INVALID_ID_110000350509);

    const error = await settle(newService().getFacility('110000350509', createMockContext()));

    expect(urls).toHaveLength(1);
    expect(error).toMatchObject({
      code: JsonRpcErrorCode.NotFound,
      message: 'No facility found for ID "110000350509".',
      data: { reason: 'facility_not_found', registryId: '110000350509' },
    });
  });

  it('classifies an invalid-ID message spanning a line break, after one request', async () => {
    // Live, 2026-10-16, ECHO drops a newline from the p_id it echoes; the match must not rely on it.
    const urls = stubFetch(() => ({
      Results: { Error: { ErrorMessage: 'ID 110000\n350509 is invalid.' } },
    }));

    const error = await settle(newService().getFacility('110000\n350509', createMockContext()));

    expect(urls).toHaveLength(1);
    expect(error).toMatchObject({
      code: JsonRpcErrorCode.NotFound,
      data: { reason: 'facility_not_found' },
    });
  });

  it('regression #35: a get_dfr body without a RegistryID fails after one request as facility_not_found', async () => {
    const urls = stubFetch(() => ({ Results: { Message: 'Success' } }));

    const error = await settle(newService().getFacility('ABCXYZ', createMockContext()));

    expect(urls).toHaveLength(1);
    expect(error).toMatchObject({
      code: JsonRpcErrorCode.NotFound,
      data: { reason: 'facility_not_found', registryId: 'ABCXYZ' },
    });
  });

  describe('regression #90: unknown short numeric ID malformed get_dfr sentinel', () => {
    it.each(['12345', '54321', '77507', '123456', '9999999'])(
      'maps the trailing-comma MultipleFRSFacilities sentinel for %s to facility_not_found in one request',
      async (id) => {
        const urls: URL[] = [];
        vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
          urls.push(new URL(String(input)));
          return Promise.resolve(new Response(DFR_EMPTY_MALFORMED_12345, { status: 200 }));
        });

        const error = await settle(newService().getFacility(id, createMockContext()));

        expect(urls.map(endpointOf)).toEqual(['dfr_rest_services.get_dfr']);
        expect(error).toMatchObject({
          code: JsonRpcErrorCode.NotFound,
          message: `No facility found for ID "${id}".`,
          data: { reason: 'facility_not_found', registryId: id },
        });
      },
    );

    it('keeps a truncated get_dfr body starting with empty MultipleFRSFacilities as SerializationError', async () => {
      const urls: URL[] = [];
      vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
        urls.push(new URL(String(input)));
        return Promise.resolve(new Response(DFR_TRUNCATED_EMPTY_MULTIPLE_FRS, { status: 200 }));
      });

      const error = await settle(newService().getFacility('12345', createMockContext()));

      expect(urls.map(endpointOf)).toEqual(['dfr_rest_services.get_dfr']);
      expect(error).toMatchObject({
        code: JsonRpcErrorCode.SerializationError,
        message: 'ECHO returned a response that is not JSON.',
      });
    });

    it('keeps non-DFR endpoints returning the same malformed sentinel as SerializationError', async () => {
      const urls: URL[] = [];
      vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
        urls.push(new URL(String(input)));
        return Promise.resolve(new Response(DFR_EMPTY_MALFORMED_12345, { status: 200 }));
      });

      const error = await settle(
        newService().searchFacilities({ states: ['WA'], limit: 1 }, createMockContext()),
      );

      expect(urls.map(endpointOf)).toEqual(['echo_rest_services.get_facility_info']);
      expect(error).toMatchObject({
        code: JsonRpcErrorCode.SerializationError,
        message: 'ECHO returned a response that is not JSON.',
      });
    });

    it('still resolves a valid short numeric ID (38047) to its full facility profile', async () => {
      vi.useRealTimers();
      const urls = stubFacility(DFR_PHILLIPS66_110007182360);

      const profile = await newService().getFacility('38047', createMockContext());

      expect(urls.map(endpointOf)).toEqual([
        'dfr_rest_services.get_dfr',
        'echo_rest_services.get_facility_info',
      ]);
      expect(profile.registryId).toBe('110007182360');
      expect(profile.name).toBe('PHILLIPS 66 CO - SWEENY REFINERY');
    });

    it('matches the malformed sentinel across arbitrary whitespace, never when extra content follows', async () => {
      const urls: URL[] = [];
      vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
        urls.push(new URL(String(input)));
        return Promise.resolve(
          new Response(
            '  {\r\n\t"Results" : { "Message" : "Success" , "MultipleFRSFacilities" : { } , } }\r\n',
            { status: 200 },
          ),
        );
      });

      const notFoundErr = await settle(newService().getFacility('12345', createMockContext()));
      expect(urls).toHaveLength(1);
      expect(notFoundErr).toMatchObject({
        code: JsonRpcErrorCode.NotFound,
        data: { reason: 'facility_not_found', registryId: '12345' },
      });

      vi.restoreAllMocks();
      const extraUrls: URL[] = [];
      vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
        extraUrls.push(new URL(String(input)));
        return Promise.resolve(
          new Response(
            '{"Results":{"Message":"Success","MultipleFRSFacilities":{},"RegistryID":"1100"',
            { status: 200 },
          ),
        );
      });

      const serErr = await settle(newService().getFacility('12345', createMockContext()));
      expect(extraUrls).toHaveLength(1);
      expect(serErr).toMatchObject({ code: JsonRpcErrorCode.SerializationError });
    });
  });

  it('regression #35: a QueryID-not-found body is not retried', async () => {
    const urls = stubFetch((url) =>
      endpointOf(url) === 'case_rest_services.get_case_info'
        ? { Results: { QueryID: '999999999', QueryRows: '3' } }
        : QUERY_ID_NOT_FOUND,
    );

    const error = await settle(
      newService().searchViolations({ states: ['WA'] }, createMockContext()),
    );

    expect(urls.map(endpointOf)).toEqual([
      'case_rest_services.get_case_info',
      'case_rest_services.get_qid',
    ]);
    expect(error).toMatchObject({
      code: JsonRpcErrorCode.ServiceUnavailable,
      message: 'ECHO API error: QueryID 999999999 not found in ECHO.',
      data: { retryable: false },
    });
  });
});

/** Answers get_dfr with `dfr` and the p_frs facility lookup with `info`; anything else gets `{}`. */
function stubFacility(dfr: unknown, info: unknown = { Results: { Facilities: [] } }): URL[] {
  return stubFetch((url) => {
    const endpoint = endpointOf(url);
    if (endpoint === 'dfr_rest_services.get_dfr') return dfr;
    if (endpoint === 'echo_rest_services.get_facility_info') return info;
    return {};
  });
}

describe('EchoService.getFacility profile from one get_dfr body', () => {
  it('regression #37: requests only get_dfr and the p_frs lookup for the resolved Registry ID', async () => {
    const urls = stubFacility(DFR_USNR_110070322017, FACILITY_INFO_USNR_110070322017);

    await newService().getFacility('9867WSNRWD1981S', createMockContext());

    expect(urls.map(endpointOf)).toEqual([
      'dfr_rest_services.get_dfr',
      'echo_rest_services.get_facility_info',
    ]);
    expect(urls[1]!.searchParams.get('p_frs')).toBe('110070322017');
    expect([...urls[1]!.searchParams.keys()].sort()).toEqual(['output', 'p_frs']);
  });

  it('regression #37: maps per-program summaries, inspections, and formal actions from get_dfr', async () => {
    stubFacility(DFR_BOEING_110017848105, FACILITY_INFO_BOEING_110017848105);

    const profile = await newService().getFacility('110017848105', createMockContext());

    expect(profile.programCompliance).toEqual([
      {
        statute: 'CAA',
        currentStatus: 'No Violation Identified',
        quartersInNoncompliance: 0,
        quartersInSignificantNoncompliance: 0,
        inspections: 5,
        lastInspectionDate: '07/08/2026',
        informalActions: 7,
        formalActions: 2,
        totalPenaltiesInDollars: 1750,
        threeYearPeriodStart: '10/01/2023',
        fiveYearPeriodStart: '10/10/2021',
        periodEnd: '09/30/2026',
      },
      {
        statute: 'CWA',
        currentStatus: 'Significant/Category I Noncompliance',
        quartersInNoncompliance: 12,
        quartersInSignificantNoncompliance: 5,
        inspections: 4,
        lastInspectionDate: '09/03/2025',
        formalActions: 2,
        totalPenaltiesInDollars: 0,
        threeYearPeriodStart: '07/01/2023',
        fiveYearPeriodStart: '10/10/2021',
        periodEnd: '06/30/2026',
      },
      {
        statute: 'RCRA',
        currentStatus: 'No Violation Identified',
        quartersInNoncompliance: 2,
        quartersInSignificantNoncompliance: 0,
        inspections: 2,
        lastInspectionDate: '03/27/2025',
        informalActions: 3,
        threeYearPeriodStart: '10/01/2023',
        fiveYearPeriodStart: '10/10/2021',
        periodEnd: '09/30/2026',
      },
    ]);

    // Newest first across statutes; the RCRA rows carry ECHO's finding text.
    expect(profile.inspections.map((i) => `${i.activityDate} ${i.statute}`)).toEqual([
      '07/15/2026 CAA',
      '07/08/2026 CAA',
      '09/03/2025 CWA',
      '03/27/2025 RCRA',
      '03/27/2024 RCRA',
      '08/29/2023 CWA',
    ]);
    expect(profile.inspections[3]).toEqual({
      activityType: 'Compliance Evaluation Inspection',
      activityDate: '03/27/2025',
      description: 'Violations Or Compliance Issues Were Found',
      statute: 'RCRA',
      sourceId: 'WAD009256819',
      leadAgency: 'State',
    });

    expect(profile.formalActions).toEqual([
      {
        caseId: 'WA-794715',
        settlementDate: '06/08/2026',
        penaltyAssessedInDollars: 0,
        actionType: 'State CWA Non Penalty AO',
        actionDate: '06/08/2026',
        statute: 'CWA',
        sourceId: 'WAR315626',
        leadAgency: 'State',
      },
      {
        caseId: 'WA-793990',
        settlementDate: '04/23/2025',
        penaltyAssessedInDollars: 0,
        actionType: 'State CWA Non Penalty AO',
        actionDate: '04/23/2025',
        statute: 'CWA',
        sourceId: 'WAR314396',
        leadAgency: 'State',
      },
      {
        caseId: 'WAPSCAF000000000000000416',
        settlementDate: '06/16/2022',
        penaltyAssessedInDollars: 1000,
        actionType: 'Administrative Order',
        actionDate: '06/16/2022',
        statute: 'CAA',
        sourceId: 'WAPSC0005303321147',
        leadAgency: 'Local',
      },
      {
        caseId: 'WAPSCAF000000000000000400',
        settlementDate: '02/14/2022',
        penaltyAssessedInDollars: 750,
        actionType: 'Administrative Order',
        actionDate: '02/14/2022',
        statute: 'CAA',
        sourceId: 'WAPSC0005303321147',
        leadAgency: 'Local',
      },
    ]);

    // Three ICIS-Air sources and eleven NPDES permits: one status per program, no single ID.
    expect(profile.airCompliance).toEqual({
      status: 'No Violation Identified',
      statusDate: '09/30/2026',
    });
    expect(profile.waterCompliance).toEqual({ status: 'Significant/Category I Noncompliance' });
    expect(profile.compliance).toEqual({ quartersInViolation: 12 });
  });

  it('regression #37: names the program ID and permit when the facility has exactly one', async () => {
    stubFacility(DFR_THREE_TRI_IDS_110015969941);

    const profile = await newService().getFacility('110015969941', createMockContext());

    expect(profile.airCompliance).toEqual({
      programId: 'WAPSC0005303300006',
      status: 'No Violation Identified',
      statusDate: '09/30/2026',
    });
    expect(profile.waterCompliance).toEqual({
      status: 'Violation Identified',
      permitId: 'WA0031305',
    });
  });

  it('regression #37: joins RCRA formal actions to their settlements without a case ID', async () => {
    stubFacility(DFR_RCRA_ONLY_110005318012, FACILITY_INFO_RCRA_ONLY_110005318012);

    const profile = await newService().getFacility('110005318012', createMockContext());

    expect(profile.formalActions).toEqual([
      {
        settlementDate: '02/12/2026',
        actionType: 'FINAL PENALTY',
        actionDate: '02/12/2026',
        statute: 'RCRA',
        sourceId: 'WAD027470111',
        leadAgency: 'State',
      },
      {
        settlementDate: '08/18/2025',
        actionType: 'INITIAL 3008(A) COMPLIANCE',
        actionDate: '08/18/2025',
        statute: 'RCRA',
        sourceId: 'WAD027470111',
        leadAgency: 'State',
      },
    ]);
    expect(profile.inspections).toHaveLength(4);
    expect(profile.inspections[0]).toMatchObject({
      activityType: 'Non-Financial Record Review',
      activityDate: '10/22/2025',
    });
  });

  it('joins a case whose issue date is the 01/01/0001 placeholder, and same-day cases by penalty', async () => {
    // Values from get_dfr?p_id=110000502901; cases listed in the reverse of their actions' order.
    const action = (ActionDate: string, PenaltyAmount: string) => ({
      Statute: 'CAA',
      SourceID: 'TX0000004820100027',
      ActionType: 'Administrative Order',
      LeadAgency: 'State',
      ActionDate,
      PenaltyAmount,
    });
    const settled = (
      CaseID: string,
      IssueDate: string,
      SettlementDate: string,
      penalty: string,
    ) => ({
      StatuteCode: 'CAA',
      SourceID: 'AIR/TX0000004820100027',
      CaseID,
      IssueDate,
      Settlements: {
        Settlement: [{ SettlementDate, FederalPenalty: '$0', StateLocalPenalty: penalty }],
      },
    });
    stubFacility({
      Results: {
        RegistryID: '110000502901',
        Permits: [{ EPASystem: 'FRS', FacilityName: 'EXXONMOBIL BAYTOWN REFINERY' }],
        FormalActions: {
          Action: [
            action('06/23/2026', '$25,000'),
            action('06/17/2022', '$26,250'),
            action('06/17/2022', '$50,000'),
          ],
        },
        CaseFormalActions: {
          Action: [
            settled('TX000A100602172021216', '06/17/2022', '06/17/2022', '$50,000'),
            settled('TX000A777606642020059', '06/17/2022', '06/17/2022', '$26,250'),
            settled('TX000A231311392025258', '01/01/0001', '06/23/2026', '$25,000'),
          ],
        },
      },
    });

    const profile = await newService().getFacility('110000502901', createMockContext());

    expect(
      profile.formalActions.map((a) => [a.actionDate, a.penaltyAssessedInDollars, a.caseId]),
    ).toEqual([
      ['06/23/2026', 25000, 'TX000A231311392025258'],
      ['06/17/2022', 26250, 'TX000A777606642020059'],
      ['06/17/2022', 50000, 'TX000A100602172021216'],
    ]);
  });

  it('regression #78: keeps the newest 25 compliance monitoring records and counts them all', async () => {
    const Inspection = Array.from({ length: 150 }, (_, i) => ({
      Statute: 'CAA',
      SourceID: 'TX0000004824500018',
      ActivityType: i === 0 ? 'Information Request' : 'Compliance Investigation',
      InspectionType: i === 0 ? 'Formal' : 'Investigation',
      LeadAgency: 'State',
      Date: `01/${String((i % 28) + 1).padStart(2, '0')}/${2022 + Math.floor(i / 28)}`,
    }));
    stubFacility({
      Results: {
        RegistryID: '110041990913',
        Permits: [{ EPASystem: 'FRS', FacilityName: 'EXXONMOBIL BEAUMONT REFINERY' }],
        ComplianceHistory: { Inspection },
      },
    });

    const profile = await newService().getFacility('110041990913', createMockContext());

    expect(profile.inspectionsTotal).toBe(150);
    expect(profile.inspections).toHaveLength(25);
    expect(profile.inspectionsNextOffset).toBe(25);
    expect(profile.inspections[0]!.activityDate).toBe('01/10/2027');
    expect(profile.inspections.at(-1)!.activityDate).toBe('01/14/2026');
    expect(profile.inspections).not.toContainEqual(
      expect.objectContaining({ category: 'Information Request' }),
    );
    expect(profile.inspections[0]).toMatchObject({
      category: 'Compliance Investigation',
      activityType: 'Investigation',
    });
  });

  it('regression #36: keys program flags on Permits[].EPASystem', async () => {
    stubFacility(DFR_BOEING_110017848105);
    const boeing = await newService().getFacility('110017848105', createMockContext());
    expect(boeing.programs).toEqual({ air: true, water: true, rcra: true, tri: true, sdwa: false });

    vi.restoreAllMocks();
    stubFacility(DFR_EIS_ONLY_110000897646);
    const eisOnly = await newService().getFacility('110000897646', createMockContext());
    expect(eisOnly.programs.air).toBe(false);
    expect(eisOnly.airCompliance).toBeUndefined();

    vi.restoreAllMocks();
    stubFacility(DFR_RMP_ONLY_110000536661);
    const rmpOnly = await newService().getFacility('110000536661', createMockContext());
    expect(rmpOnly.programs.air).toBe(false);

    vi.restoreAllMocks();
    stubFacility({
      Results: {
        RegistryID: '110000000001',
        Permits: [
          { EPASystem: 'FRS', FacilityName: 'WATER SYSTEM' },
          { EPASystem: 'SDWIS', Statute: 'SDWA', SourceID: 'WA5300000' },
        ],
      },
    });
    const sdwis = await newService().getFacility('110000000001', createMockContext());
    expect(sdwis.programs).toEqual({
      air: false,
      water: false,
      rcra: false,
      tri: false,
      sdwa: true,
    });
  });

  it('regression #36: sets the TRI total and year from the latest TRIHistory year', async () => {
    stubFacility(DFR_USNR_110070322017, FACILITY_INFO_USNR_110070322017);

    const profile = await newService().getFacility('110070322017', createMockContext());

    expect(profile).toMatchObject({
      programs: { tri: true },
      triReleasesTransfersInLbs: 75223,
      triReleasesTransfersYear: 2024,
    });
    // The p_frs row exists but ECHO assigns a TRI-only facility no compliance status.
    expect(profile).not.toHaveProperty('complianceStatus');
    expect(profile).not.toHaveProperty('compliance');
  });

  it('regression #36: sums TRIHistory rows that share the latest year', async () => {
    const [source] = DFR_USNR_110070322017.Results.TRIHistory.Sources;
    const secondOperator = {
      ReleaseYear: source!.ReleaseYear.map((row) => ({
        ...row,
        SourceID: '9867WSPRTR1981S',
        TotalReleasesTransfers: '1,000',
      })),
    };
    stubFacility({
      Results: {
        ...DFR_USNR_110070322017.Results,
        TRIHistory: { Sources: [source, secondOperator] },
      },
    });

    const profile = await newService().getFacility('110070322017', createMockContext());

    expect(profile.triReleasesTransfersInLbs).toBe(76223);
    expect(profile.triReleasesTransfersYear).toBe(2024);
  });

  it('regression #36: sets complianceStatus from the p_frs row; RCRA-only carries no TRI data', async () => {
    stubFacility(DFR_RCRA_ONLY_110005318012, FACILITY_INFO_RCRA_ONLY_110005318012);

    const profile = await newService().getFacility('110005318012', createMockContext());

    expect(profile.complianceStatus).toBe('Significant Violation');
    expect(profile.compliance).toEqual({ quartersInViolation: 7 });
    expect(profile.programs.tri).toBe(false);
    expect(profile).not.toHaveProperty('triReleasesTransfersInLbs');
    expect(profile).not.toHaveProperty('triReleasesTransfersYear');
  });

  it('regression #40: sets county and fipsCode from the first Permits[] entry that carries them', async () => {
    // The FRS entry carries null for both; ICIS, TRI, and RCRAInfo entries carry them.
    stubFacility(DFR_BOEING_110017848105, FACILITY_INFO_BOEING_110017848105);
    const boeing = await newService().getFacility('110017848105', createMockContext());
    expect(boeing).toMatchObject({ county: 'King County', fipsCode: '53033' });

    vi.restoreAllMocks();
    // The p_frs row has no county for this TRI-only facility; its TRI entry does.
    stubFacility(DFR_USNR_110070322017, FACILITY_INFO_USNR_110070322017);
    const usnr = await newService().getFacility('110070322017', createMockContext());
    expect(usnr).toMatchObject({ county: 'Cowlitz County', fipsCode: '53015' });

    vi.restoreAllMocks();
    // Same values whether or not the best-effort p_frs lookup succeeds.
    stubFacility(DFR_RCRA_ONLY_110005318012);
    const withoutStatusRow = await newService().getFacility('110005318012', createMockContext());
    expect(withoutStatusRow).toMatchObject({ county: 'King County', fipsCode: '53033' });
  });

  it('regression #40: falls back to the p_frs row when no Permits[] entry carries them', async () => {
    stubFacility(DFR_EIS_ONLY_110000897646, {
      Results: {
        Facilities: [
          {
            RegistryID: '110000897646',
            FacCounty: 'KING',
            FacFIPSCode: null,
            FacDerivedStctyFIPS: '53033',
          },
        ],
      },
    });
    const profile = await newService().getFacility('110000897646', createMockContext());
    expect(profile).toMatchObject({ county: 'KING', fipsCode: '53033' });

    vi.restoreAllMocks();
    stubFacility(DFR_EIS_ONLY_110000897646);
    const none = await newService().getFacility('110000897646', createMockContext());
    expect(none).not.toHaveProperty('county');
    expect(none).not.toHaveProperty('fipsCode');
  });

  it('regression #31: lists TRI facility IDs most recently reported first', async () => {
    stubFacility(DFR_THREE_TRI_IDS_110015969941);
    const multi = await newService().getFacility('110015969941', createMockContext());
    expect(multi.triFacilityIds).toEqual(['98106SLMNB2424S', '98106HCKTT2424S', '98106STTLS2414S']);
    expect(multi.programs.tri).toBe(true);

    vi.restoreAllMocks();
    stubFacility(DFR_USNR_110070322017);
    const single = await newService().getFacility('110070322017', createMockContext());
    expect(single.triFacilityIds).toEqual(['9867WSNRWD1981S']);

    vi.restoreAllMocks();
    stubFacility(DFR_RCRA_ONLY_110005318012);
    const none = await newService().getFacility('110005318012', createMockContext());
    expect(none.triFacilityIds).toEqual([]);
    expect(none.programs.tri).toBe(false);
  });

  it('regression #61: lists the NAICS codes its sources record, each once, ascending by code', async () => {
    stubFacility(DFR_THREE_TRI_IDS_110015969941);

    const profile = await newService().getFacility('110015969941', createMockContext());

    expect(profile.naics).toEqual([
      { code: '2123', description: 'Nonmetallic Mineral Mining and Quarrying' },
      { code: '23721', description: 'Land Subdivision' },
      { code: '331110', description: 'Iron and Steel Mills and Ferroalloy Manufacturing' },
      { code: '331111', description: 'Iron and Steel Mills' },
      { code: '331221', description: 'Rolled Steel Shape Manufacturing' },
      { code: '332618', description: 'Other Fabricated Wire Product Manufacturing' },
    ]);
  });

  it('regression #61: an absent NAICS section is no codes; a code missing its description takes another source’s', async () => {
    stubFacility(DFR_USNR_110070322017);
    expect((await newService().getFacility('110070322017', createMockContext())).naics).toEqual([]);

    vi.restoreAllMocks();
    stubFacility({
      Results: {
        ...DFR_USNR_110070322017.Results,
        NAICS: {
          Sources: [
            { NAICSCodes: [{ EPASystem: 'TRI', NAICSCode: '321113', NAICSDesc: null }] },
            { NAICSCodes: [{ EPASystem: 'EIS', NAICSCode: null, NAICSDesc: 'No code' }] },
            { NAICSCodes: [{ EPASystem: 'FRS', NAICSCode: '321113', NAICSDesc: 'Sawmills' }] },
            {},
          ],
        },
      },
    });
    expect((await newService().getFacility('110070322017', createMockContext())).naics).toEqual([
      { code: '321113', description: 'Sawmills' },
    ]);
  });
});

describe('regression #53: compliance monitoring records page locally', () => {
  /** 150 records on distinct dates, newest last, as get_dfr can list them. */
  const Inspection = Array.from({ length: 150 }, (_, i) => ({
    Statute: 'CAA',
    SourceID: 'TX0000004824500018',
    ActivityType: 'Compliance Investigation',
    InspectionType: 'Investigation',
    LeadAgency: 'State',
    Date: `01/${String((i % 28) + 1).padStart(2, '0')}/${2022 + Math.floor(i / 28)}`,
  }));
  /** Their dates newest first: the order every page reads from. */
  const newestFirst = [...Inspection].reverse().map((record) => record.Date);
  const report = (records: unknown[]) => ({
    Results: {
      RegistryID: '110041990913',
      Permits: [{ EPASystem: 'FRS', FacilityName: 'EXXONMOBIL BEAUMONT REFINERY' }],
      ComplianceHistory: { Inspection: records },
    },
  });
  const pageOf = (limit: number, offset: number) =>
    newService().getFacility('110041990913', createMockContext(), {
      inspections: { limit, offset },
    });

  it('returns the page at the offset with the offset that continues it', async () => {
    stubFacility(report(Inspection));

    const profile = await pageOf(40, 80);

    expect(profile.inspections.map((record) => record.activityDate)).toEqual(
      newestFirst.slice(80, 120),
    );
    expect(profile.inspectionsTotal).toBe(150);
    expect(profile.inspectionsNextOffset).toBe(120);
  });

  it('walks every record once, then answers past the end with an empty page and the total', async () => {
    stubFacility(report(Inspection));
    const seen: Array<string | undefined> = [];
    for (let offset: number | undefined = 0; offset !== undefined; ) {
      const profile = await pageOf(40, offset);
      seen.push(...profile.inspections.map((record) => record.activityDate));
      if (profile.inspectionsNextOffset === undefined) {
        expect(profile.inspections).toHaveLength(30);
      }
      offset = profile.inspectionsNextOffset;
    }
    expect(seen).toEqual(newestFirst);

    const past = await pageOf(40, 150);
    expect(past.inspections).toEqual([]);
    expect(past.inspectionsTotal).toBe(150);
    expect(past).not.toHaveProperty('inspectionsNextOffset');
  });

  it('orders same-day records by content, whatever order ECHO lists them in', async () => {
    const sameDay = ['WA0031305', 'WAD988487583', 'WAPSC0005303300006', 'WA0000360107'].flatMap(
      (SourceID) =>
        ['CWA', 'RCRA'].map((Statute) => ({
          Statute,
          SourceID,
          InspectionType: 'Evaluation',
          LeadAgency: 'State',
          Date: '07/14/2026',
        })),
    );
    const pages = async (records: unknown[]) => {
      stubFacility(report(records));
      const first = await pageOf(3, 0);
      const second = await pageOf(3, 3);
      vi.restoreAllMocks();
      return [...first.inspections, ...second.inspections].map((r) => `${r.statute} ${r.sourceId}`);
    };

    const listed = await pages(sameDay);
    const reversed = await pages([...sameDay].reverse());

    expect(listed).toEqual(reversed);
    expect(listed).toEqual([
      'CWA WA0000360107',
      'CWA WA0031305',
      'CWA WAD988487583',
      'CWA WAPSC0005303300006',
      'RCRA WA0000360107',
      'RCRA WA0031305',
    ]);
  });
});

describe('EchoService.getFacility best-effort compliance status lookup', () => {
  /** The disclosure a profile built without the p_frs row carries. */
  const STATUS_LOOKUP_NOTICE =
    "ECHO's facility search request failed, so this profile has no complianceStatus or compliance.quartersInViolation. Every other field comes from ECHO's detailed facility report; calling again may fill them.";

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('regression #36: a failing p_frs lookup is retried once, then the profile returns without it', async () => {
    const urls: URL[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = new URL(String(input));
      urls.push(url);
      return Promise.resolve(
        endpointOf(url) === 'dfr_rest_services.get_dfr'
          ? new Response(JSON.stringify(DFR_BOEING_110017848105), { status: 200 })
          : new Response('We could not process your query', { status: 500 }),
      );
    });
    const ctx = createMockContext();

    const pending = newService().getFacility('110017848105', ctx);
    await vi.runAllTimersAsync();
    const profile = await pending;

    expect(urls.map(endpointOf)).toEqual([
      'dfr_rest_services.get_dfr',
      'echo_rest_services.get_facility_info',
      'echo_rest_services.get_facility_info',
    ]);
    expect(profile).toMatchObject({
      registryId: '110017848105',
      name: 'BOEING NORTH BOEING FIELD',
      programs: { air: true, water: true, rcra: true, tri: true, sdwa: false },
      triFacilityIds: ['98108THBNG7500E'],
    });
    expect(profile.programCompliance).toHaveLength(3);
    expect(profile).not.toHaveProperty('complianceStatus');
    expect(profile).not.toHaveProperty('compliance');
    expect(getEnrichment(ctx)).toEqual({ notice: STATUS_LOOKUP_NOTICE });
  });

  it('abandons a hung p_frs lookup at its deadline and returns the profile', async () => {
    const urls: URL[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = new URL(String(input));
      urls.push(url);
      if (endpointOf(url) === 'dfr_rest_services.get_dfr') {
        return Promise.resolve(new Response(JSON.stringify(DFR_BOEING_110017848105)));
      }
      return hang(init?.signal);
    });
    const ctx = createMockContext();

    const call = track(newService().getFacility('110017848105', ctx));
    await vi.advanceTimersByTimeAsync(9_999);
    expect(call.settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    expect(call.error).toBeUndefined();
    const profile = call.value as { registryId: string };
    expect(urls.map(endpointOf)).toEqual([
      'dfr_rest_services.get_dfr',
      'echo_rest_services.get_facility_info',
    ]);
    expect(profile.registryId).toBe('110017848105');
    expect(profile).not.toHaveProperty('complianceStatus');
    expect(getEnrichment(ctx)).toEqual({ notice: STATUS_LOOKUP_NOTICE });
  });

  it('gives the p_frs lookup a zero budget, never a negative timer, when get_dfr ends past 50 s', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      if (endpointOf(new URL(String(input))) === 'dfr_rest_services.get_dfr') {
        return answerAfter(49_990, init?.signal, () => {
          // Reading a very large report carries the call 40 ms past its 50 s budget.
          vi.setSystemTime(Date.now() + 40);
          return new Response(JSON.stringify(DFR_BOEING_110017848105));
        });
      }
      return hang(init?.signal);
    });
    const timers = vi.spyOn(globalThis, 'setTimeout');
    const ctx = createMockContext();

    const call = track(newService().getFacility('110017848105', ctx));
    await vi.advanceTimersByTimeAsync(49_990);
    await vi.advanceTimersByTimeAsync(100);
    const negativeDelays = timers.mock.calls.flatMap(([, ms]) =>
      typeof ms === 'number' && ms < 0 ? [ms] : [],
    );
    timers.mockRestore();

    expect(negativeDelays).toEqual([]);
    expect(call.error).toBeUndefined();
    expect((call.value as { registryId: string }).registryId).toBe('110017848105');
    expect(getEnrichment(ctx)).toEqual({ notice: STATUS_LOOKUP_NOTICE });
  });

  it('propagates caller cancellation during the p_frs lookup instead of degrading', async () => {
    const controller = new AbortController();
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      if (endpointOf(new URL(String(input))) === 'dfr_rest_services.get_dfr') {
        return Promise.resolve(new Response(JSON.stringify(DFR_BOEING_110017848105)));
      }
      controller.abort(new DOMException('Client cancelled', 'AbortError'));
      return Promise.reject(init?.signal?.reason);
    });
    const ctx = createMockContext({ signal: controller.signal });

    const outcome = newService()
      .getFacility('110017848105', ctx)
      .then(
        () => 'resolved',
        (error: unknown) => error,
      );
    await vi.runAllTimersAsync();

    expect(await outcome).toMatchObject({ name: 'AbortError' });
    expect(getEnrichment(ctx)).not.toHaveProperty('notice');
  });
});

describe('EchoService.searchViolations', () => {
  it('uses ECHO response-set pagination and preserves the full match count', async () => {
    const urls = stubFetch((url) =>
      endpointOf(url) === 'case_rest_services.get_case_info'
        ? { Results: { QueryID: '328', QueryRows: '6166' } }
        : {
            Results: {
              Cases: [
                { CaseNumber: 'CASE-1', CaseName: 'First case' },
                { CaseNumber: 'CASE-2', CaseName: 'Second case' },
              ],
              PageNo: '1',
            },
          },
    );

    const result = await newService().searchViolations(
      { states: ['WA'], limit: 1 },
      createMockContext(),
    );

    expect(result.items).toEqual([{ caseId: 'CASE-1', caseName: 'First case' }]);
    expect(result.totalCount).toBe(6166);
    expect(urls[0]!.searchParams.get('responseset')).toBe('1');
    expect(urls[0]!.searchParams.has('p_limit')).toBe(false);
    expect(urls[1]!.searchParams.get('pageno')).toBe('1');
    expect(urls[1]!.searchParams.has('p_limit')).toBe(false);
  });

  it('regression #11: reads cases from get_qid using the QueryID from get_case_info', async () => {
    const urls = stubFetch((url) =>
      endpointOf(url) === 'case_rest_services.get_case_info'
        ? // A large match: discovery reports the count and QueryID and carries no rows.
          { Results: { QueryID: '328', QueryRows: '1' } }
        : { Results: { Cases: [{ CaseNumber: 'FROM-GET-QID' }] } },
    );

    const result = await newService().searchViolations({ states: ['WA'] }, createMockContext());

    expect(urls.map(endpointOf)).toEqual([
      'case_rest_services.get_case_info',
      'case_rest_services.get_qid',
    ]);
    expect(urls[0]!.searchParams.get('p_state')).toBe('WA');
    expect(urls[1]!.searchParams.get('qid')).toBe('328');
    expect(result).toEqual({ items: [{ caseId: 'FROM-GET-QID' }], totalCount: 1 });
  });

  it('regression #60: reads the rows of a small match from discovery, mapping status, outcome, money, lead, and section', async () => {
    // The recorded body echoes p_case_number; without its QueryParameters, stubFetch echoes p_state.
    const { QueryParameters: _recordedEcho, ...inline } = CASE_INFO_03_2014_7010_INLINE.Results;
    const urls = stubFetch(() => ({ Results: inline }));

    const result = await newService().searchViolations({ states: ['WA'] }, createMockContext());

    expect(urls.map(endpointOf)).toEqual(['case_rest_services.get_case_info']);
    expect(result).toEqual({
      items: [
        {
          caseId: '03-2014-7010',
          caseName:
            'HOME INSURANCE COMPANY (SHARON STEEL CORP FARRELL WORKS DISPOSAL AREA)(NC)(LEAD)',
          caseType: 'Judicial',
          caseStatus: 'Final Order Entered',
          programsViolated: 'CERCLA',
          primarySection: '107A',
          leadAgency: 'EPA',
          penaltyAssessedInDollars: 0,
          stateLocalPenaltyInDollars: 0,
          costRecoveryInDollars: 27044146,
          complianceActionCostInDollars: 0,
          supplementalProjectCostInDollars: 0,
          filedDate: '09/05/2018',
          settlementDate: '03/26/2019',
        },
      ],
      totalCount: 1,
    });
  });

  it('regression #60: a criminal row carries its lead and section but no status, outcome, closed date, or money', async () => {
    stubFetch((url) =>
      endpointOf(url) === 'case_rest_services.get_case_info'
        ? CASE_INFO_WA_CRIMINAL
        : CASE_PAGE_WA_CRIMINAL,
    );

    const result = await newService().searchViolations(
      { states: ['WA'], caseType: 'criminal', limit: 2 },
      createMockContext(),
    );

    expect(result.totalCount).toBe(114);
    expect(result.items).toEqual([
      {
        caseId: 'CR_1270',
        caseName: 'Ilias Ntais, Irika Maritime SA',
        caseType: 'Criminal',
        programsViolated: 'MARPOL',
        primarySection: '33 U.S.C. 1908(a)',
        leadAgency: 'EPA',
        filedDate: '11/03/2006',
        settlementDate: '01/23/2007',
      },
      {
        caseId: 'CR_1383',
        caseName: 'Donn Herron',
        caseType: 'Criminal',
        programsViolated: 'TITLE 18',
        primarySection: '18 U.S.C. 1001',
        leadAgency: 'EPA',
        filedDate: '06/03/2003',
        settlementDate: '10/15/2003',
      },
    ]);
  });

  it('regression #60: a closed case with an outcome maps DateClosed and EnfOutcome', async () => {
    stubFetch((url) =>
      endpointOf(url) === 'case_rest_services.get_case_info'
        ? { Results: { QueryID: '501', QueryRows: '1' } }
        : {
            Results: {
              Cases: [
                {
                  CaseNumber: '10-2019-0101',
                  CaseStatusDesc: 'Closed',
                  EnfOutcome: 'Final Order With Penalty',
                  DateClosed: '06/30/2020',
                  Lead: 'State',
                  StateLocPenaltyAmt: '$12,500.00',
                  SEPCost: '$1,750.50',
                },
              ],
            },
          },
    );

    const result = await newService().searchViolations({ states: ['WA'] }, createMockContext());

    expect(result.items).toEqual([
      {
        caseId: '10-2019-0101',
        caseStatus: 'Closed',
        enforcementOutcome: 'Final Order With Penalty',
        closedDate: '06/30/2020',
        leadAgency: 'State',
        stateLocalPenaltyInDollars: 12500,
        supplementalProjectCostInDollars: 1750.5,
      },
    ]);
  });

  it('regression #28: sends p_fac_zip and p_law, never p_zip or p_act', async () => {
    const urls = stubFetch(() => ({ Results: { QueryID: '466', QueryRows: '0' } }));

    await newService().searchViolations(
      { states: ['WA'], zipCodes: ['98108'], program: 'CERCLA' },
      createMockContext(),
    );

    const params = urls[0]!.searchParams;
    expect(params.get('p_state')).toBe('WA');
    expect(params.get('p_fac_zip')).toBe('98108');
    expect(params.get('p_law')).toBe('CERCLA');
    expect(params.has('p_zip')).toBe(false);
    expect(params.has('p_act')).toBe(false);
  });

  it('regression #73: sends a state or ZIP list as one comma-joined p_state or p_fac_zip', async () => {
    const urls = stubFetch(() => ({ Results: { QueryID: '466', QueryRows: '0' } }));

    await newService().searchViolations(
      { states: ['RI', 'DE'], zipCodes: ['98108', '97201'] },
      createMockContext(),
    );

    const params = urls[0]!.searchParams;
    expect(params.getAll('p_state')).toEqual(['RI,DE']);
    expect(params.getAll('p_fac_zip')).toEqual(['98108,97201']);
    expect(urls[0]!.search).toContain('p_state=RI%2CDE');
  });

  it('regression #78: asks ECHO for 25 cases when no limit is given', async () => {
    const urls = stubFetch(() => ({ Results: { QueryID: '466', QueryRows: '0' } }));

    await newService().searchViolations({ states: ['WA'] }, createMockContext());

    expect(urls[0]!.searchParams.get('responseset')).toBe('25');
  });

  it.each([
    ['civil', 'CI'],
    ['criminal', 'CR'],
    ['all', null],
  ] as const)(
    'regression #28: case_type %s sends p_civil_criminal_indicator=%s',
    async (caseType, code) => {
      const urls = stubFetch(() => ({ Results: { QueryID: '447', QueryRows: '0' } }));

      await newService().searchViolations({ states: ['WA'], caseType }, createMockContext());

      expect(urls[0]!.searchParams.get('p_civil_criminal_indicator')).toBe(code);
      expect(urls[0]!.searchParams.has('p_case_category')).toBe(false);
    },
  );

  describe('regression #28: filing-date bounds', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-10-16T12:00:00Z'));
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it.each([
      [
        'both bounds',
        { dateFiledStart: '2024-01-01', dateFiledEnd: '2024-12-31' },
        ['01/01/2024', '12/31/2024'],
      ],
      ['a start bound only', { dateFiledStart: '2024-01-01' }, ['01/01/2024', '10/16/2026']],
      ['an end bound only', { dateFiledEnd: '2023-12-31' }, ['01/01/1900', '12/31/2023']],
      [
        'a range reaching past 1900 and today',
        { dateFiledStart: '1850-01-01', dateFiledEnd: '2030-12-31' },
        ['01/01/1900', '10/16/2026'],
      ],
    ])('%s sends both MM/DD/YYYY ends and p_milestone', async (_label, dates, [from, to]) => {
      const urls = stubFetch(() => ({ Results: { QueryID: '410', QueryRows: '0' } }));

      const result = await newService().searchViolations(
        { states: ['WA'], ...dates },
        createMockContext(),
      );

      const params = urls[0]!.searchParams;
      expect(params.get('p_from_date')).toBe(from);
      expect(params.get('p_to_date')).toBe(to);
      expect(params.get('p_milestone')).toBe('CMF,CPOA');
      expect(params.has('p_date_filed_from')).toBe(false);
      expect(params.has('p_date_filed_to')).toBe(false);
      // regression #70: the range as sent, in YYYY-MM-DD, for the tool's query echo.
      const iso = (date: string) => `${date.slice(6)}-${date.slice(0, 2)}-${date.slice(3, 5)}`;
      expect(result.filedDateRange).toEqual({ start: iso(from!), end: iso(to!) });
    });

    it('sends no date or milestone parameter without a date bound', async () => {
      const urls = stubFetch(() => ({ Results: { QueryID: '380', QueryRows: '0' } }));

      const result = await newService().searchViolations({ states: ['WA'] }, createMockContext());

      const params = urls[0]!.searchParams;
      expect(params.has('p_from_date')).toBe(false);
      expect(params.has('p_to_date')).toBe(false);
      expect(params.has('p_milestone')).toBe(false);
      expect(result).not.toHaveProperty('filedDateRange');
    });

    /**
     * Live, 2026-10-16: ECHO answers an inverted range (p_from_date 01/01/2030, p_to_date
     * 10/16/2026; or 01/01/1900 to 12/31/1899) with HTTP 200 and
     * `{"Results":{"Error":{"ErrorMessage":"From_date must be earlier than or equal to to_date."}}}`,
     * which the in-band error path would retry four times as an outage.
     */
    it.each([
      ['a start after today', { dateFiledStart: '2030-01-01' }],
      ['an end before 1900', { dateFiledEnd: '1899-12-31' }],
      ['a range wholly before 1900', { dateFiledStart: '1850-01-01', dateFiledEnd: '1880-12-31' }],
    ])('answers %s with no cases and no request', async (_label, dates) => {
      const urls = stubFetch(() => ({
        Results: {
          Error: { ErrorMessage: 'From_date must be earlier than or equal to to_date.' },
        },
      }));

      const result = await newService().searchViolations(
        { states: ['WA'], ...dates },
        createMockContext(),
      );

      expect(result).toMatchObject({ items: [], totalCount: 0 });
      expect(urls).toHaveLength(0);
    });
  });

  it('regression #28: maps a date-bounded civil search from real ECHO bodies', async () => {
    const urls = stubFetch((url) =>
      endpointOf(url) === 'case_rest_services.get_case_info'
        ? CASE_INFO_WA_2024_CIVIL
        : CASE_PAGE_WA_2024_CIVIL,
    );

    const result = await newService().searchViolations(
      {
        states: ['WA'],
        caseType: 'civil',
        dateFiledStart: '2024-01-01',
        dateFiledEnd: '2024-12-31',
        limit: 2,
      },
      createMockContext(),
    );

    expect(urls.map(endpointOf)).toEqual([
      'case_rest_services.get_case_info',
      'case_rest_services.get_qid',
    ]);
    expect(result.totalCount).toBe(87);
    expect(result.nextOffset).toBe(2);
    // regression #60: the fixture rows carry status, outcome, lead, and section columns.
    expect(result.items).toEqual([
      {
        caseId: '05-2024-0043',
        caseName: 'Blue Falls USA LLC (NOW)',
        caseType: 'Administrative - Formal',
        caseStatus: 'Final Order Issued',
        enforcementOutcome: 'Final Order No Penalty',
        leadAgency: 'EPA',
        programsViolated: 'FIFRA',
        primarySection: '12A2N',
        penaltyAssessedInDollars: 0,
        settlementDate: '05/01/2024',
        filedDate: '05/01/2024',
      },
      {
        caseId: '09-2024-0631',
        caseName: 'Amazon services HFC Denial Letter',
        caseType: 'Administrative - Formal',
        caseStatus: 'Final Order Issued',
        enforcementOutcome: 'Final Order No Penalty',
        leadAgency: 'EPA',
        programsViolated: 'AIM',
        primarySection: 'PART84',
        penaltyAssessedInDollars: 0,
        settlementDate: '09/05/2024',
        filedDate: '09/05/2024',
      },
    ]);
  });

  it('regression #28: fails without paging when ECHO drops a sent filter', async () => {
    // ECHO echoes defaults it was not sent (p_name_type) and drops parameters it does not know.
    const urls = stubFetch(() => ({
      Results: {
        Message: 'Success',
        QueryID: '466',
        QueryRows: '312945',
        QueryParameters: [
          { QP: 'output', QV: 'JSON' },
          { QP: 'p_name_type', QV: 'ANY' },
          { QP: 'mapset', QV: '2000' },
        ],
      },
    }));

    const error = await newService()
      .searchViolations({ zipCodes: ['98108'] }, createMockContext())
      .catch((e: unknown) => e);

    expect(urls).toHaveLength(1);
    expect(error).toMatchObject({
      code: JsonRpcErrorCode.InternalError,
      message: expect.stringContaining('p_fac_zip'),
      data: { droppedParameters: ['p_fac_zip'], retryable: false },
    });
  });

  it('accepts an echo that lists defaults it was not sent and values it reformatted', async () => {
    // Names only: ECHO reports p_radius=0.5 as ".5" and adds p_name_type/mapset on its own.
    const urls = stubFetch(() => ({
      Results: {
        QueryID: '410',
        QueryRows: '0',
        QueryParameters: [
          { QP: 'p_state', QV: 'WA' },
          { QP: 'p_name_type', QV: 'ANY' },
          { QP: 'p_civil_criminal_indicator', QV: 'XX' },
        ],
      },
    }));

    const result = await newService().searchViolations(
      { states: ['WA'], caseType: 'civil' },
      createMockContext(),
    );

    expect(urls).toHaveLength(1);
    expect(result).toEqual({ items: [], totalCount: 0 });
  });

  it('regression #60: sends program EPCRA as p_law', async () => {
    const urls = stubFetch(() => ({ Results: { QueryID: '25', QueryRows: '0' } }));

    await newService().searchViolations({ states: ['WA'], program: 'EPCRA' }, createMockContext());

    expect(urls[0]!.searchParams.get('p_law')).toBe('EPCRA');
  });

  it('regression #11: maps the real get_qid fields onto the case shape', async () => {
    stubFetch((url) =>
      endpointOf(url) === 'case_rest_services.get_case_info'
        ? { Results: { QueryID: '328', QueryRows: '1' } }
        : {
            Results: {
              Cases: [
                {
                  CaseNumber: '03-2014-7010',
                  CaseName: 'SOME CASE',
                  CaseCategoryDesc: 'Judicial',
                  PrimaryLaw: 'CERCLA',
                  FedPenalty: '$27,044,146.00',
                  DateFiled: '2014-03-01',
                  SettlementDate: '2015-06-30',
                },
              ],
            },
          },
    );

    const result = await newService().searchViolations({ states: ['WA'] }, createMockContext());

    expect(result.items).toEqual([
      {
        caseId: '03-2014-7010',
        caseName: 'SOME CASE',
        caseType: 'Judicial',
        programsViolated: 'CERCLA',
        penaltyAssessedInDollars: 27044146,
        filedDate: '2014-03-01',
        settlementDate: '2015-06-30',
      },
    ]);
  });
});

/** 230 case rows standing in for a TX search, in ECHO's get_qid order. */
const TX_CASE_ROWS = Array.from({ length: 230 }, (_, i) => ({
  CaseNumber: `06-2020-${String(i).padStart(4, '0')}`,
}));

/** A case search large enough to page. */
const serveCaseSearch = (rows: ReadonlyArray<Record<string, string>>): URL[] =>
  servePagedSearch('case_rest_services.get_case_info', '633', 'Cases', rows);

describe('regression #53: EchoService.searchViolations pages by offset', () => {
  const idsOf = (page: { items: Array<{ caseId?: string }> }) =>
    page.items.map((row) => row.caseId);
  const rowIds = (from: number, to: number) =>
    TX_CASE_ROWS.slice(from, to).map((row) => row.CaseNumber);
  const search = (offset: number, limit = 100) =>
    newService().searchViolations({ states: ['TX'], limit, offset }, createMockContext());

  it('reads the get_qid page an aligned offset starts, discovery sized to the limit', async () => {
    const urls = serveCaseSearch(TX_CASE_ROWS);

    const page = await search(100);

    expect(urls.map(endpointOf)).toEqual([
      'case_rest_services.get_case_info',
      'case_rest_services.get_qid',
    ]);
    expect(urls[0]!.searchParams.get('responseset')).toBe('100');
    expect(urls[1]!.searchParams.get('pageno')).toBe('2');
    expect(idsOf(page)).toEqual(rowIds(100, 200));
    expect(page).toMatchObject({ totalCount: 230, nextOffset: 200 });
  });

  it('reads the two pages an unaligned offset spans; the last page carries no next offset', async () => {
    const urls = serveCaseSearch(TX_CASE_ROWS);

    const page = await search(150);

    expect(urls.slice(1).map((url) => url.searchParams.get('pageno'))).toEqual(['2', '3']);
    expect(idsOf(page)).toEqual(rowIds(150, 230));
    expect(page.totalCount).toBe(230);
    expect(page).not.toHaveProperty('nextOffset');
  });

  it('answers an offset past the end with an empty page, the match count, and no get_qid request', async () => {
    const urls = serveCaseSearch(TX_CASE_ROWS);

    const page = await search(300);

    expect(urls).toHaveLength(1);
    expect(page).toEqual({ items: [], totalCount: 230 });
  });
});

describe('regression #59: EchoService.getCase', () => {
  const civil = (report: EpaCaseReport): EpaCivilCaseReport => {
    if (report.caseType === 'Criminal') throw new Error('Expected civil case report');
    return report;
  };
  const facilityIds = (report: EpaCivilCaseReport) =>
    report.facilities.map((facility) => facility.registryId);

  it('reads one get_case_report and merges the Facilities rows of each Registry ID', async () => {
    const urls = stubFetch(() => CASE_REPORT_03_2014_7010);

    const report = civil(await newService().getCase('03-2014-7010', createMockContext()));

    expect(urls).toHaveLength(1);
    expect(endpointOf(urls[0]!)).toBe('case_rest_services.get_case_report');
    expect(urls[0]!.searchParams.get('p_id')).toBe('03-2014-7010');
    expect(urls[0]!.searchParams.get('output')).toBe('JSON');
    expect(facilityIds(report)).toEqual([
      '110009259729',
      '110009281767',
      '110013802572',
      '110015665528',
      '110025329829',
      '110033144817',
      '110070408553',
    ]);
    expect(report.facilities[0]).toEqual({
      registryId: '110009259729',
      name: 'LOWER DUWAMISH WATERWAY',
      street: 'RK 2.5 TO RK 10.8',
      city: 'SEATTLE',
      state: 'WA',
      zip: '98168',
      naicsCodes: ['331111'],
      sicCodes: [],
      programIds: [
        { system: 'ICIS', id: '41027' },
        { system: 'SEMS', id: 'WA0002329803' },
      ],
      noLongerExists: false,
    });
    // The first row's address wins; the NAICS code comes from the second row.
    expect(report.facilities[3]).toMatchObject({
      registryId: '110015665528',
      street: '400 N RICHEY ST',
      naicsCodes: ['331111'],
      programIds: [
        { system: 'SEMS', id: 'TXN000607093' },
        { system: 'ICIS', id: '1000005122' },
      ],
    });
    expect(report.facilities[4]).toMatchObject({ registryId: '110025329829', state: 'PA' });
  });

  it('maps the case, its defendants, laws, milestones, pollutants, and conclusions', async () => {
    stubFetch(() => CASE_REPORT_03_2014_7010);

    const report = civil(await newService().getCase('03-2014-7010', createMockContext()));
    const { facilities, summary, ...rest } = report;

    expect(facilities).toHaveLength(7);
    expect(summary).toMatch(/^On March 26, 2019, after a period of public comment/);
    expect(rest).toEqual({
      caseId: '03-2014-7010',
      caseName: 'HOME INSURANCE COMPANY (SHARON STEEL CORP FARRELL WORKS DISPOSAL AREA)(NC)(LEAD)',
      caseCategoryCode: 'JDC',
      enforcementType: 'Bankruptcy',
      caseStatus: 'Final Order Entered',
      caseStatusDate: '03/26/2019',
      leadAgency: 'EPA',
      reliefSought: 'Cost Recovery',
      courtDocketNumber: '18-195',
      dojDocketNumber: '90-11-3-06663/2',
      penaltyAssessedInDollars: 0,
      stateLocalPenaltyInDollars: 0,
      penaltyCollectedInDollars: 0,
      supplementalProjectCostInDollars: 0,
      complianceActionCostInDollars: 0,
      costRecoveryInDollars: 27044146,
      lawsAndSections: [
        { law: 'CERCLA', sections: '107A: Cost Recovery', programs: 'Cost Recovery/Financial' },
      ],
      defendants: [
        { name: 'HOME INSURANCE COMPANY', namedInComplaint: true, namedInSettlement: true },
      ],
      milestones: [
        { event: 'Referred To Headquarters', date: '09/26/2014' },
        { event: 'Referred To Dept Of Justice', date: '09/29/2014' },
        { event: 'Enforcement Action Data Entered', date: '09/30/2014' },
        { event: 'Complaint Filed With Court', date: '09/05/2018' },
        { event: 'Final Order Entered', date: '03/26/2019' },
        { event: 'Final Order Lodged', date: '03/26/2019' },
      ],
      pollutants: [
        { name: 'Arsenic', casNumber: '7440382' },
        { name: 'Barium', casNumber: '7440393' },
        { name: 'Cadmium', casNumber: '7440439' },
        { name: 'Chromium', casNumber: '7440473' },
        { name: 'Lead', casNumber: '7439921' },
      ],
      enforcementConclusions: [
        {
          conclusionId: '3600139220',
          conclusionNumber: '1',
          type: 'Consent Decree or Court Order Resolving a Civil Judicial Action',
          name: 'HOME INSURANCE COMPANY (SHARON STEEL CORP FARRELL WORKS DISPOSAL AREA)',
          registryIds: [
            '110009259729',
            '110009281767',
            '110013802572',
            '110015665528',
            '110025329829',
            '110033144817',
            '110070408553',
          ],
          enteredDate: '03/26/2019',
          lodgedDate: '03/26/2019',
          penaltyAssessedInDollars: 0,
          complianceActionCostInDollars: 0,
          costRecoveryInDollars: 27044146,
          complyingActions: [],
          pollutantReductions: [],
          supplementalProjects: [],
        },
      ],
    });
  });

  it('maps an administrative case: two defendants, complying actions, and a pollutant reduction', async () => {
    stubFetch(() => CASE_REPORT_10_2026_0276);

    const report = civil(await newService().getCase('10-2026-0276', createMockContext()));

    expect(facilityIds(report)).toEqual(['110071860973']);
    expect(report.facilities[0]).toMatchObject({
      naicsCodes: ['486110'],
      sicCodes: ['4612'],
      street: ',',
    });
    expect(report.defendants.map((defendant) => defendant.name)).toEqual([
      'BP Pipelines (North America) Inc.',
      'Olympic Pipe Line Company LLC',
    ]);
    expect(report).toMatchObject({
      caseCategoryCode: 'AFR',
      enforcementOutcome: 'Final Order No Penalty',
      violations: 'Oil Spill Violation Under CWA/OPA',
      complianceActionCostInDollars: 843500,
    });
    expect(report).not.toHaveProperty('courtDocketNumber');
    const [conclusion] = report.enforcementConclusions;
    expect(conclusion!.complyingActions).toHaveLength(7);
    expect(conclusion!.complyingActions[0]).toEqual({
      type: 'WEM',
      description: 'Environmental Management Review',
      category: 'Work Practices',
    });
    expect(conclusion!.pollutantReductions).toEqual([
      {
        pollutant: 'Gasoline',
        annualAmount: 21168,
        units: 'gal',
        media: 'Land',
        source: 'complying action',
      },
    ]);
  });

  it('maps a state-led case with no defendants, leaving its compliance schedules out', async () => {
    stubFetch(() => CASE_REPORT_WA_100446);

    const report = civil(await newService().getCase('WA-100446', createMockContext()));

    expect(facilityIds(report)).toEqual(['110015554425']);
    expect(report.facilities[0]).toMatchObject({ zip: '98593-0178', naicsCodes: [] });
    expect(report).toMatchObject({ leadAgency: 'State', defendants: [], pollutants: [] });
    expect(report).not.toHaveProperty('summary');
    expect(JSON.stringify(report)).not.toContain('Implement Corrective Actions');
  });

  it('maps Supplemental Environmental Projects with their cost', async () => {
    stubFetch(() => CASE_REPORT_06_2001_0066);

    const report = civil(await newService().getCase('06-2001-0066', createMockContext()));

    expect(report.facilities.map((facility) => facility.sicCodes)).toEqual([['2813'], ['2813']]);
    expect(report.pollutants).toEqual([{ name: 'HCFC [hydrochlorofluorocarbons]' }]);
    expect(report.enforcementConclusions[0]).toMatchObject({
      registryIds: expect.arrayContaining(['110000449818', '110013431152']),
      penaltyAssessedInDollars: 4500000,
      supplementalProjectCostInDollars: 500000,
      closedDate: '05/01/2017',
      terminationDate: '05/01/2017',
      supplementalProjects: [
        {
          category: 'EPP',
          description: 'Emergency Planning and Preparedness',
          text: 'Donate and deed property to Fire Protection District No. Two of Ward Four of Calcasieu Parish for construction of a new two-bay fire and emergency response station.',
          costInDollars: 78000,
        },
        {
          category: 'PRD',
          description: 'Pollution Reduction',
          text: 'Donate and deed parcel of land to be used as  green space  to Calcasieu Parish.  Land located in EJ community will not be developed for industrial use.',
          costInDollars: 422000,
        },
      ],
    });
    expect(report.enforcementConclusions[0]!.registryIds).toHaveLength(10);
  });

  it.each([
    ['an unknown case number', '99-9999-9999', CASE_REPORT_INVALID],
    [
      'a blank case number',
      '',
      { Error: { ErrorMessage: 'Case Number or Activity Id  is invalid.' } },
    ],
  ])('fails %s after one request as case_not_found', async (_label, caseId, body) => {
    const urls = stubFetch(() => body);

    const error = await newService()
      .getCase(caseId, createMockContext())
      .catch((e: unknown) => e);

    expect(urls).toHaveLength(1);
    expect(error).toBeInstanceOf(McpError);
    expect(error).toMatchObject({
      code: JsonRpcErrorCode.NotFound,
      data: { reason: 'case_not_found', caseId },
    });
  });

  describe('deadline', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('a hung get_case_report ends as a Timeout at 50 s', async () => {
      const urls: URL[] = [];
      vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
        urls.push(new URL(String(input)));
        return hang(init?.signal);
      });

      const call = track(newService().getCase('03-2014-7010', createMockContext()));
      await vi.advanceTimersByTimeAsync(49_999);
      expect(call.settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);

      expect(call.error).toMatchObject({
        code: JsonRpcErrorCode.Timeout,
        data: { reason: 'retry_deadline_exceeded', deadlineMs: 50_000 },
      });
      expect(urls.map(endpointOf)).toEqual(['case_rest_services.get_case_report']);
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});

describe('issue #98: EchoService.getCase criminal cases', () => {
  it.each(['CR_1270', 'cr_1270'])(
    'routes %s to get_crcase_report in one request and maps defendants, proceedings, and location',
    async (inputId) => {
      const urls = stubFetch(() => CRCASE_REPORT_1270);

      const report = await newService().getCase(inputId, createMockContext());

      expect(urls).toHaveLength(1);
      expect(endpointOf(urls[0]!)).toBe('case_rest_services.get_crcase_report');
      expect(urls[0]!.searchParams.get('p_id')).toBe('1270');
      expect(urls[0]!.searchParams.get('output')).toBe('JSON');
      expect(report).toEqual({
        caseId: 'CR_1270',
        caseType: 'Criminal',
        fiscalYear: 2007,
        statutes: 'MARPOL Protocol - Prevention of Pollution from Ships',
        citations: '33 U.S.C. 1908(a)',
        summary: CRCASE_REPORT_1270.Results.CRCaseInformation.CaseSummary,
        defendants: [
          {
            name: 'Ilias Ntais',
            defendantType: 'Principal Defendant',
            district: 'W.D.',
            state: 'WA',
            docketNumber: 'CR06-5661RBL',
          },
          {
            name: 'Irika Maritime SA',
            defendantType: 'Defendant',
            district: 'W.D.',
            state: 'WA',
            docketNumber: 'CR06-5661RBL',
          },
        ],
        proceedings: [
          {
            date: '11/03/2006',
            description: CRCASE_REPORT_1270.Results.CRDetails[0]!.DetailDesc,
            citations: '33 U.S.C. 1908(a)',
          },
          {
            date: '12/12/2006',
            description: CRCASE_REPORT_1270.Results.CRDetails[1]!.DetailDesc,
          },
          {
            date: '01/23/2007',
            description: CRCASE_REPORT_1270.Results.CRDetails[2]!.DetailDesc,
          },
        ],
        locations: [
          {
            state: 'WA',
            epaRegion: '10',
            latitude: 45.6435,
            longitude: -122.7023,
          },
        ],
      });
      expect(report).not.toHaveProperty('facilities');
      expect(report).not.toHaveProperty('lawsAndSections');
      expect(report).not.toHaveProperty('pollutants');
      expect(report).not.toHaveProperty('milestones');
      expect(report).not.toHaveProperty('enforcementConclusions');
    },
  );

  it('maps CR_200: empty defendants, drops all-null location, omits statutes, parses 1986 dates', async () => {
    stubFetch(() => CRCASE_REPORT_200);

    const report = await newService().getCase('CR_200', createMockContext());

    expect(report).toMatchObject({
      caseId: 'CR_200',
      caseType: 'Criminal',
      fiscalYear: 1986,
      citations: '33 U.S.C. 1344, 33 U.S.C. 1346, 33 U.S.C. 1319(c)(1)(A), 18 U.S.C. 1001',
      defendants: [],
      locations: [],
    });
    expect(report).not.toHaveProperty('statutes');
    expect(
      (report as { proceedings?: Array<{ date?: string }> }).proceedings?.map((p) => p.date),
    ).toEqual(['05/08/1986', '08/01/1986', '08/07/1986']);
  });

  it('maps CR_1053: omits null citations and converts 1999→2000 dates', async () => {
    stubFetch(() => CRCASE_REPORT_1053);

    const report = await newService().getCase('CR_1053', createMockContext());

    expect(report).toMatchObject({
      caseId: 'CR_1053',
      caseType: 'Criminal',
      fiscalYear: 2000,
      statutes: 'Clean Water Act',
    });
    expect(report).not.toHaveProperty('citations');
    expect(
      (report as { proceedings?: Array<{ date?: string }> }).proceedings?.map((p) => p.date),
    ).toEqual(['12/09/1999', '07/14/2000']);
  });

  it('maps CR_1105: returns 2 locations (LA, MS) and dates crossing 1998→2001', async () => {
    stubFetch(() => CRCASE_REPORT_1105);

    const report = await newService().getCase('CR_1105', createMockContext());

    expect(report).toMatchObject({
      caseId: 'CR_1105',
      caseType: 'Criminal',
      fiscalYear: 2000,
      locations: [
        { state: 'LA', epaRegion: '06', latitude: 32.35244, longitude: -90.8777 },
        { state: 'MS', epaRegion: '04', latitude: 32.35244, longitude: -90.8777 },
      ],
    });
    expect(
      (report as { proceedings?: Array<{ date?: string }> }).proceedings?.map((p) => p.date),
    ).toEqual(['08/27/1998', '02/22/1999', '02/23/1999', '07/08/1999', '10/25/1999', '03/01/2001']);
  });

  it('pivots two-digit years at the current UTC year, keeps non-DD-MON-YY verbatim, falls back to suffix for caseId, and keeps 0 coordinates', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-06-15T00:00:00Z'));
      stubFetch(() => ({
        Results: {
          Message: 'Success',
          CRCaseInformation: {
            CaseIdentifier: null,
            FiscalYear: '2026',
            Statutes: null,
            Citations: null,
            CaseSummary: null,
          },
          CRDefendants: [],
          CRDetails: [
            { DetailDate: '15-JUN-26', DetailDesc: 'current year', DetailCitations: null },
            { DetailDate: '15-JUN-27', DetailDesc: 'above current year', DetailCitations: null },
            { DetailDate: '11/03/2006', DetailDesc: 'already slash', DetailCitations: null },
            { DetailDate: '03-FOO-06', DetailDesc: 'bad month', DetailCitations: null },
            { DetailDate: '32-JAN-06', DetailDesc: 'bad day', DetailCitations: null },
            { DetailDate: null, DetailDesc: 'no date', DetailCitations: null },
          ],
          Locations: [
            {
              City: null,
              State: null,
              County: null,
              Zip: null,
              EPARegion: null,
              Latitude: '0',
              Longitude: '0',
            },
          ],
        },
      }));

      const report = await newService().getCase('cr_42', createMockContext());

      expect(report).toMatchObject({
        caseId: 'CR_42',
        caseType: 'Criminal',
        fiscalYear: 2026,
        locations: [{ latitude: 0, longitude: 0 }],
      });
      expect(
        (report as { proceedings?: Array<{ date?: string; description?: string }> }).proceedings,
      ).toEqual([
        { date: '06/15/2026', description: 'current year' },
        { date: '06/15/1927', description: 'above current year' },
        { date: '11/03/2006', description: 'already slash' },
        { date: '03-FOO-06', description: 'bad month' },
        { date: '32-JAN-06', description: 'bad day' },
        { description: 'no date' },
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(['CR_', 'cr_', 'CR_abc', 'CR_0', 'CR_00', 'CR_-1', 'CR_1.5', 'CR_01270'])(
    'rejects invalid criminal case ID %j locally as case_not_found with 0 upstream requests',
    async (caseId) => {
      const urls = stubFetch(() => CRCASE_REPORT_1270);

      const error = await newService()
        .getCase(caseId, createMockContext())
        .catch((e: unknown) => e);

      expect(urls).toHaveLength(0);
      expect(error).toBeInstanceOf(McpError);
      expect(error).toMatchObject({
        code: JsonRpcErrorCode.NotFound,
        data: { reason: 'case_not_found', caseId },
      });
      expect((error as McpError).message).not.toContain('civil');
    },
  );

  it('fails CR_999999 after 1 request (zero retries) as case_not_found', async () => {
    const urls = stubFetch(() => CRCASE_REPORT_INVALID_999999);

    const error = await newService()
      .getCase('CR_999999', createMockContext())
      .catch((e: unknown) => e);

    expect(urls).toHaveLength(1);
    expect(endpointOf(urls[0]!)).toBe('case_rest_services.get_crcase_report');
    expect(urls[0]!.searchParams.get('p_id')).toBe('999999');
    expect(error).toBeInstanceOf(McpError);
    expect(error).toMatchObject({
      code: JsonRpcErrorCode.NotFound,
      data: { reason: 'case_not_found', caseId: 'CR_999999' },
    });
    expect((error as McpError).message).not.toContain('civil');
  });

  it.each([
    [
      'empty CRCaseInformation object',
      { Results: { CRCaseInformation: {}, CRDefendants: [], CRDetails: [], Locations: [] } },
    ],
    [
      'all-null CRCaseInformation fields with empty lists',
      {
        Results: {
          CRCaseInformation: {
            CaseIdentifier: null,
            FiscalYear: null,
            Statutes: null,
            Citations: null,
            CaseSummary: null,
          },
          CRDefendants: [],
          CRDetails: [],
          Locations: [],
        },
      },
    ],
  ])('throws case_not_found when get_crcase_report returns %s', async (_label, body) => {
    const urls = stubFetch(() => body);

    const error = await newService()
      .getCase('CR_9003', createMockContext())
      .catch((e: unknown) => e);

    expect(urls).toHaveLength(1);
    expect(error).toBeInstanceOf(McpError);
    expect(error).toMatchObject({
      code: JsonRpcErrorCode.NotFound,
      data: { reason: 'case_not_found', caseId: 'CR_9003' },
    });
  });

  describe('retries and deadline on get_crcase_report', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('retries an unrecognized top-level get_crcase_report Error four times as ServiceUnavailable', async () => {
      const urls = stubFetch(() => ({ Error: { ErrorMessage: 'Unavailable' } }));

      const call = track(newService().getCase('CR_1270', createMockContext()));
      await vi.runAllTimersAsync();

      expect(urls.map(endpointOf)).toEqual(Array(4).fill('case_rest_services.get_crcase_report'));
      expect(call.error).toMatchObject({
        code: JsonRpcErrorCode.ServiceUnavailable,
        message: 'ECHO API error: Unavailable (failed after 4 attempts)',
      });
    });

    it('a hung get_crcase_report ends as a Timeout at 50 s', async () => {
      const urls: URL[] = [];
      vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
        urls.push(new URL(String(input)));
        return hang(init?.signal);
      });

      const call = track(newService().getCase('CR_1270', createMockContext()));
      await vi.advanceTimersByTimeAsync(49_999);
      expect(call.settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);

      expect(call.error).toMatchObject({
        code: JsonRpcErrorCode.Timeout,
        data: { reason: 'retry_deadline_exceeded', deadlineMs: 50_000 },
      });
      expect(urls.map(endpointOf)).toEqual(['case_rest_services.get_crcase_report']);
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});

/** An ECHO JSON answer, echoing the parameters a search endpoint was sent. */
const echoJson = (url: URL, body: unknown, status = 200) =>
  new Response(JSON.stringify(withEcho(url, body)), { status });

describe('regression #42: one deadline per ECHO search call', () => {
  const airSearch = { zipCodes: ['98108'], program: 'CAA', limit: 3 } as const;
  const civilSearch = {
    states: ['WA'],
    caseType: 'civil',
    dateFiledStart: '2024-01-01',
    dateFiledEnd: '2024-12-31',
    limit: 2,
  } as const;

  /** Routes each request to `discovery` or `page` by endpoint, recording every URL. */
  function stubSearch(
    discovery: (url: URL, signal?: AbortSignal | null) => Promise<Response>,
    page: (url: URL, signal?: AbortSignal | null) => Promise<Response>,
  ): URL[] {
    const urls: URL[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = new URL(String(input));
      urls.push(url);
      return /get_(facility|case)_info$/.test(url.pathname)
        ? discovery(url, init?.signal)
        : page(url, init?.signal);
    });
    return urls;
  }

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('a facility search whose get_qid page hangs ends as a Timeout 58 s after the call began', async () => {
    const urls = stubSearch(
      (url, signal) => answerAfter(30_000, signal, () => echoJson(url, FACILITY_SEARCH_AIR_98108)),
      (_url, signal) => hang(signal),
    );

    const call = track(newService().searchFacilities(airSearch, createMockContext()));
    await vi.advanceTimersByTimeAsync(57_999);
    expect(call.settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    expect(call.error).toMatchObject({
      code: JsonRpcErrorCode.Timeout,
      message: expect.stringMatching(
        /^ECHO did not finish the facility search within 58 seconds\. Narrow it/,
      ),
      data: { reason: 'retry_deadline_exceeded', deadlineMs: 58_000 },
    });
    expect(urls.map(endpointOf)).toEqual([
      'echo_rest_services.get_facility_info',
      'echo_rest_services.get_qid',
    ]);
  });

  it.each([
    [
      'facility',
      () =>
        newService().searchFacilities(
          { zipCodes: Array.from({ length: 200 }, (_, i) => String(98001 + i)), limit: 1 },
          createMockContext(),
        ),
    ],
    [
      'case',
      () =>
        newService().searchViolations(
          { states: ['CA', 'TX', 'FL', 'NY', 'PA'], limit: 1 },
          createMockContext(),
        ),
    ],
  ])(
    'a timed-out %s search names a shorter state or zip_code list among its remedies',
    async (_, search) => {
      stubSearch(
        (_url, signal) => hang(signal),
        (_url, signal) => hang(signal),
      );

      const call = track(search());
      await vi.advanceTimersByTimeAsync(58_000);

      expect(call.error).toMatchObject({
        code: JsonRpcErrorCode.Timeout,
        message: expect.stringContaining(
          'a shorter state or zip_code list (split a long one across calls)',
        ),
      });
    },
  );

  it('a hung facility discovery request ends as a Timeout at 58 s after one request', async () => {
    const urls = stubSearch(
      (_url, signal) => hang(signal),
      (_url, signal) => hang(signal),
    );

    const call = track(newService().searchFacilities(airSearch, createMockContext()));
    await vi.advanceTimersByTimeAsync(57_999);
    expect(call.settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    expect(call.error).toMatchObject({
      code: JsonRpcErrorCode.Timeout,
      data: { reason: 'retry_deadline_exceeded', deadlineMs: 58_000 },
    });
    expect(urls.map(endpointOf)).toEqual(['echo_rest_services.get_facility_info']);
  });

  it('bounds the retry ladder: slow 503s stop at 58 s instead of running four attempts', async () => {
    const urls = stubSearch(
      (_url, signal) =>
        answerAfter(20_000, signal, () => new Response('Service Unavailable', { status: 503 })),
      (_url, signal) => hang(signal),
    );

    const call = track(newService().searchFacilities(airSearch, createMockContext()));
    await vi.advanceTimersByTimeAsync(58_000);

    expect(call.error).toMatchObject({
      code: JsonRpcErrorCode.Timeout,
      data: { reason: 'retry_deadline_exceeded' },
    });
    // 20 s + ~1 s backoff + 20 s + ~2 s backoff puts the third attempt in flight at the deadline.
    expect(urls.map(endpointOf)).toEqual(Array(3).fill('echo_rest_services.get_facility_info'));
  });

  it('returns a search whose two requests finish inside the shared budget', async () => {
    stubSearch(
      (url, signal) => answerAfter(45_000, signal, () => echoJson(url, FACILITY_SEARCH_AIR_98108)),
      (url, signal) =>
        answerAfter(9_000, signal, () => echoJson(url, FACILITY_SEARCH_AIR_98108_PAGE)),
    );

    const call = track(newService().searchFacilities(airSearch, createMockContext()));
    await vi.advanceTimersByTimeAsync(54_000);

    expect(call.error).toBeUndefined();
    expect(call.value).toMatchObject({ totalCount: 26 });
    expect((call.value as { items: unknown[] }).items).toHaveLength(3);
  });

  it('answers a search as slow as the measured p_ct=Los Angeles one (45.6 s + 11.1 s)', async () => {
    stubSearch(
      (url, signal) => answerAfter(45_600, signal, () => echoJson(url, FACILITY_SEARCH_AIR_98108)),
      (url, signal) =>
        answerAfter(11_100, signal, () => echoJson(url, FACILITY_SEARCH_AIR_98108_PAGE)),
    );

    const call = track(newService().searchFacilities(airSearch, createMockContext()));
    await vi.advanceTimersByTimeAsync(56_700);

    expect(call.error).toBeUndefined();
    expect(call.value).toMatchObject({ totalCount: 26 });
    expect((call.value as { items: unknown[] }).items).toHaveLength(3);
  });

  it('regression #53: reads the two pages of an unaligned offset at once, inside the same budget', async () => {
    const urls = stubSearch(
      (url, signal) => answerAfter(45_600, signal, () => echoJson(url, FACILITY_SEARCH_AIR_98108)),
      (url, signal) =>
        answerAfter(11_100, signal, () => echoJson(url, FACILITY_SEARCH_AIR_98108_PAGE)),
    );

    const call = track(
      newService().searchFacilities({ ...airSearch, offset: 1 }, createMockContext()),
    );
    await vi.advanceTimersByTimeAsync(56_700);

    expect(call.error).toBeUndefined();
    expect(urls.slice(1).map((url) => url.searchParams.get('pageno'))).toEqual(['1', '2']);
    expect(call.value).toMatchObject({ totalCount: 26, nextOffset: 4 });
  });

  it('regression #53: a hung second page of an unaligned offset ends as one Timeout at 58 s', async () => {
    const urls = stubSearch(
      (url, signal) => answerAfter(30_000, signal, () => echoJson(url, FACILITY_SEARCH_AIR_98108)),
      (url, signal) =>
        url.searchParams.get('pageno') === '1'
          ? answerAfter(1_000, signal, () => echoJson(url, FACILITY_SEARCH_AIR_98108_PAGE))
          : hang(signal),
    );

    const call = track(
      newService().searchFacilities({ ...airSearch, offset: 1 }, createMockContext()),
    );
    await vi.advanceTimersByTimeAsync(57_999);
    expect(call.settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    expect(call.error).toMatchObject({
      code: JsonRpcErrorCode.Timeout,
      data: { reason: 'retry_deadline_exceeded', deadlineMs: 58_000 },
    });
    expect(urls).toHaveLength(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a case search whose get_qid page hangs ends as a Timeout 58 s after the call began', async () => {
    const urls = stubSearch(
      (url, signal) => answerAfter(40_000, signal, () => echoJson(url, CASE_INFO_WA_2024_CIVIL)),
      (_url, signal) => hang(signal),
    );

    const call = track(newService().searchViolations(civilSearch, createMockContext()));
    await vi.advanceTimersByTimeAsync(57_999);
    expect(call.settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    expect(call.error).toMatchObject({
      code: JsonRpcErrorCode.Timeout,
      message: expect.stringMatching(
        /^ECHO did not finish the case search within 58 seconds\. Narrow it/,
      ),
      data: { reason: 'retry_deadline_exceeded', deadlineMs: 58_000 },
    });
    expect(urls.map(endpointOf)).toEqual([
      'case_rest_services.get_case_info',
      'case_rest_services.get_qid',
    ]);
  });

  it('getFacility keeps its own 50 s budget: a hung get_dfr ends as a Timeout at 50 s', async () => {
    const urls: URL[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      urls.push(new URL(String(input)));
      return hang(init?.signal);
    });

    const call = track(newService().getFacility('110017848105', createMockContext()));
    await vi.advanceTimersByTimeAsync(49_999);
    expect(call.settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    expect(call.error).toMatchObject({
      code: JsonRpcErrorCode.Timeout,
      data: { reason: 'retry_deadline_exceeded', deadlineMs: 50_000 },
    });
    expect(urls.map(endpointOf)).toEqual(['dfr_rest_services.get_dfr']);
  });

  it.each([
    {
      search: 'facility search',
      run: (ctx: ReturnType<typeof createMockContext>) =>
        newService().searchFacilities(airSearch, ctx),
      discoveryBody: FACILITY_SEARCH_AIR_98108,
    },
    {
      search: 'case search',
      run: (ctx: ReturnType<typeof createMockContext>) =>
        newService().searchViolations(civilSearch, ctx),
      discoveryBody: CASE_INFO_WA_2024_CIVIL,
    },
  ])(
    'caller cancellation during a hung $search get_qid surfaces as the abort, not a Timeout',
    async ({ run, discoveryBody }) => {
      stubSearch(
        (url) => Promise.resolve(echoJson(url, discoveryBody)),
        (_url, signal) => hang(signal),
      );
      const controller = new AbortController();

      const call = track(run(createMockContext({ signal: controller.signal })));
      await vi.advanceTimersByTimeAsync(10_000);
      controller.abort(new DOMException('Client cancelled', 'AbortError'));
      await vi.advanceTimersByTimeAsync(0);

      expect(call.error).toMatchObject({ name: 'AbortError', message: 'Client cancelled' });
      expect(call.error).not.toBeInstanceOf(McpError);
    },
  );
});

describe('regression #62: drinking-water violations from the get_dfr report', () => {
  /** WA5300484's violation IDs in profile order: newest compliance period, then descending ID. */
  const WA5300484_ORDER = [
    '3410601',
    '3387042',
    '3386334',
    '25829961005',
    '3385819',
    '3288537',
    '3261192',
    '3238253',
    '3227730',
    '3171863',
    '3141089',
    '3085545',
    '3085544',
    '3027837',
    '3000617',
    '2849133',
    '2849132',
  ];
  const slice = (limit: number, offset = 0) => ({ drinkingWaterViolations: { limit, offset } });
  const ids = (profile: { drinkingWaterViolations: Array<{ violationId?: string }> }) =>
    profile.drinkingWaterViolations.map((v) => v.violationId);

  it('a PWSID resolves through get_dfr with the same two requests a Registry ID makes', async () => {
    const byPwsid = stubFacility(DFR_SDWIS_WA5300484);
    const profile = await newService().getFacility('WA5300484', createMockContext());
    vi.restoreAllMocks();
    const byRegistryId = stubFacility(DFR_SDWIS_WA5300484);
    await newService().getFacility('110012873658', createMockContext());

    for (const [urls, id] of [
      [byPwsid, 'WA5300484'],
      [byRegistryId, '110012873658'],
    ] as const) {
      expect(urls.map(endpointOf)).toEqual([
        'dfr_rest_services.get_dfr',
        'echo_rest_services.get_facility_info',
      ]);
      expect([...urls[0]!.searchParams]).toEqual([
        ['output', 'JSON'],
        ['p_id', id],
      ]);
      expect([...urls[1]!.searchParams]).toEqual([
        ['output', 'JSON'],
        ['p_frs', '110012873658'],
      ]);
    }
    expect(profile).toMatchObject({
      registryId: '110012873658',
      name: 'TOWNSHIP 29 WATER ASSOCIATION FACILITY',
      programs: { air: false, water: false, rcra: false, tri: false, sdwa: true },
    });
  });

  it('maps every field ECHO records, an enforcement action included', async () => {
    stubFacility(DFR_SDWIS_WA5300484);

    const profile = await newService().getFacility('WA5300484', createMockContext(), slice(17));

    expect(profile.drinkingWaterViolationsTotal).toBe(17);
    expect(profile).not.toHaveProperty('drinkingWaterViolationsNextOffset');
    expect(profile.drinkingWaterViolations[0]).toEqual({
      sourceId: 'WA5300484',
      violationId: '3410601',
      compliancePeriodBeginDate: '01/01/2026',
      compliancePeriodEndDate: '03/31/2026',
      federalRule: 'Stage 2 Disinfectants and Disinfection Byproducts Rule',
      contaminantName: 'TTHM',
      violationCategoryCode: 'MCL',
      violationCategory: 'Maximum Contaminant Level Violation',
      violationMeasure: '148.37 UG/L',
      federalMcl: '0.080 mg/L',
      status: 'Archived',
      resolvedDate: '03/31/2026',
      enforcementActions: [
        {
          date: '02/23/2023',
          type: 'Formal',
          description: 'State Administrative/Compliance Order without penalty issued',
          agency: 'State',
        },
      ],
    });
    // A monitoring violation carries no measure or MCL, and ECHO links no action to this one.
    expect(profile.drinkingWaterViolations[1]).toEqual({
      sourceId: 'WA5300484',
      violationId: '3387042',
      compliancePeriodBeginDate: '01/01/2026',
      compliancePeriodEndDate: '03/31/2026',
      federalRule: 'Stage 2 Disinfectants and Disinfection Byproducts Rule',
      contaminantName: 'TTHM',
      violationCategoryCode: 'MR',
      violationCategory: 'Monitoring and Reporting',
      status: 'Archived',
      resolvedDate: '03/31/2026',
    });
  });

  it('sorts newest compliance period first, breaking ties by descending ViolationID', async () => {
    stubFacility(DFR_SDWIS_WA5300484);
    const wa5300484 = await newService().getFacility('WA5300484', createMockContext(), slice(17));
    vi.restoreAllMocks();
    stubFacility(DFR_SDWIS_WA5389080);
    const wa5389080 = await newService().getFacility('WA5389080', createMockContext(), slice(12));

    expect(ids(wa5300484)).toEqual(WA5300484_ORDER);
    // The fixture lists the Unaddressed rows before the newer Archived ones.
    expect(ids(wa5389080)).toEqual([
      '3410828',
      '3407387',
      '26027632326',
      '2679696',
      '2561067',
      '2504723',
      '2254751',
      '2296784',
      '2136425',
      '2182580',
      '2018225',
      '2079479',
    ]);
  });

  it('pages every violation once across offsets, then returns an empty last page', async () => {
    stubFacility(DFR_SDWIS_WA5300484);
    const service = newService();
    const pages = [];
    for (const offset of [0, 5, 10, 15, 17, 40]) {
      pages.push(await service.getFacility('WA5300484', createMockContext(), slice(5, offset)));
    }

    expect(pages.map(ids)).toEqual([
      WA5300484_ORDER.slice(0, 5),
      WA5300484_ORDER.slice(5, 10),
      WA5300484_ORDER.slice(10, 15),
      WA5300484_ORDER.slice(15),
      [],
      [],
    ]);
    expect(pages.map((p) => p.drinkingWaterViolationsNextOffset)).toEqual([
      5,
      10,
      15,
      undefined,
      undefined,
      undefined,
    ]);
    expect(pages.map((p) => p.drinkingWaterViolationsTotal)).toEqual([17, 17, 17, 17, 17, 17]);
  });

  it('regression #78: returns the first 25 by default', async () => {
    const [row] = DFR_SDWIS_WA5389080.Results.ViolationsEnforcementActions.Sources[0]!.Violations;
    const many = Array.from({ length: 60 }, (_, i) => ({ ...row, ViolationID: String(1000 + i) }));
    stubFacility({
      Results: {
        ...DFR_SDWIS_WA5389080.Results,
        ViolationsEnforcementActions: { Sources: [{ Violations: many }] },
      },
    });

    const profile = await newService().getFacility('WA5389080', createMockContext());

    expect(profile.drinkingWaterViolations).toHaveLength(25);
    expect(profile.drinkingWaterViolations[0]?.violationId).toBe('1059');
    expect(profile.drinkingWaterViolations.at(-1)?.violationId).toBe('1035');
    expect(profile.drinkingWaterViolationsNextOffset).toBe(25);
    expect(profile.drinkingWaterViolationsTotal).toBe(60);
  });

  it('omits an open period, a missing resolution, measure, MCL, and empty actions; nothing is defaulted', async () => {
    stubFacility(DFR_SDWIS_WA5389080);

    const profile = await newService().getFacility('WA5389080', createMockContext(), slice(4));

    expect(profile.drinkingWaterViolations[3]).toEqual({
      sourceId: 'WA5389080',
      violationId: '2679696',
      compliancePeriodBeginDate: '01/01/2026',
      federalRule: 'Lead and Copper Rule',
      contaminantName: 'Lead and Copper Rule',
      violationCategoryCode: 'MR',
      violationCategory: 'Monitoring and Reporting',
      status: 'Unaddressed',
    });
  });

  it('maps a state MCL as ECHO writes it, beside the federal one', async () => {
    const { Sources } = DFR_SDWIS_WA5300484.Results.ViolationsEnforcementActions;
    stubFacility({
      Results: {
        ...DFR_SDWIS_WA5300484.Results,
        ViolationsEnforcementActions: {
          Sources: Sources.map((source) => ({
            ...source,
            Violations: source.Violations.map((violation) =>
              violation.ViolationID === '3410601'
                ? { ...violation, StateMCL: '0.060 mg/L' }
                : violation,
            ),
          })),
        },
      },
    });

    const profile = await newService().getFacility('WA5300484', createMockContext(), slice(1));

    expect(profile.drinkingWaterViolations[0]).toMatchObject({
      violationId: '3410601',
      stateMcl: '0.060 mg/L',
      federalMcl: '0.080 mg/L',
    });
  });

  it.each([
    ['carries no ViolationsEnforcementActions section', DFR_BOEING_110017848105],
    [
      'carries the empty section ECHO sends for a non-SDWIS facility',
      {
        Results: { ...DFR_BOEING_110017848105.Results, ViolationsEnforcementActions: {} },
      },
    ],
  ])('a facility whose report %s lists none', async (_label, body) => {
    stubFacility(body);

    const profile = await newService().getFacility('110017848105', createMockContext());

    expect(profile.drinkingWaterViolations).toEqual([]);
    expect(profile.drinkingWaterViolationsTotal).toBe(0);
    expect(profile).not.toHaveProperty('drinkingWaterViolationsNextOffset');
  });
});

describe('regression #75: effluent exceedances, RCRA violations, HPVs, and program IDs', () => {
  const { Header } = DFR_BOEING_COMPLIANCE_SECTIONS_110017848105.CWAEffluentComplianceEXP;
  const [copper] =
    DFR_BOEING_COMPLIANCE_SECTIONS_110017848105.CWAEffluentComplianceEXP.Sources[0]!.Parameters;
  const [rcraRow] =
    DFR_BOEING_COMPLIANCE_SECTIONS_110017848105.RCRACompliance.Sources[0]!.Violations;
  /** Boeing's report with its compliance sections replaced by `sections`. */
  const report = (sections: Record<string, unknown>) => ({
    Results: {
      ...DFR_BOEING_110017848105.Results,
      ...DFR_BOEING_COMPLIANCE_SECTIONS_110017848105,
      ...sections,
    },
  });
  const effluentReport = (rows: unknown[]) =>
    report({ CWAEffluentComplianceEXP: { Header, Sources: [{ Parameters: rows }] } });
  const rcraReport = (rows: unknown[]) =>
    report({ RCRACompliance: { Sources: [{ Violations: rows }] } });
  const profileOf = (slices: Parameters<EchoService['getFacility']>[2] = {}) =>
    newService().getFacility('110017848105', createMockContext(), slices);

  it("maps Boeing Plant 2's Copper exceedance, 7 RCRA violations, no HPVs, and 20 program IDs", async () => {
    stubFacility(report({}));

    const profile = await profileOf();

    expect(profile.effluentExceedances).toEqual([
      {
        permitId: 'WAR314396',
        parameterCode: '01042',
        parameterName: 'Copper, total [as Cu]',
        outfall: 'P33 - 01',
        monitoringLocation: 'See Comments',
        measurementType: 'NMth',
        quarters: [{ start: '10/01/2025', end: '12/31/2025', value: '1061%' }],
      },
    ]);
    expect(profile.effluentExceedancesTotal).toBe(1);
    expect(profile).not.toHaveProperty('effluentExceedancesNextOffset');
    expect(profile.rcraViolationsTotal).toBe(7);
    expect(profile.rcraViolations[0]).toEqual({
      handlerId: 'WAD009256819',
      violationType: '262.A',
      violation: 'Generators - General',
      agency: 'WA',
      determinedDate: '03/27/2025',
      returnedToComplianceDate: '05/23/2025',
      reportUrl:
        'https://echo.epa.gov/violation-report?p_id=WAD009256819&p_viol_activity_location=WA&p_viol_seq=5002&p_viol_determined_by_agency=S',
    });
    // A violation determined and returned in one quarter arrives as one range cell.
    expect(profile.rcraViolations.at(-1)).toMatchObject({
      violationType: 'XXS',
      determinedDate: '03/27/2025',
      returnedToComplianceDate: '03/27/2025',
    });
    expect(profile.highPriorityViolations).toEqual([]);
    expect(profile.programIds).toHaveLength(20);
    expect(profile.programIds.map((p) => p.id)).not.toContain('110017848105');
    expect(profile.programIds.slice(0, 4)).toEqual([
      { system: 'ICIS', id: '600019551' },
      { system: 'ICIS', id: '39469' },
      {
        system: 'ICIS-Air',
        id: 'WAPSC0005303321147',
        statute: 'CAA',
        status: 'Operating',
        universe: 'Major Emissions',
      },
      {
        system: 'ICIS-Air',
        id: 'WAPSC0005303300156',
        statute: 'CAA',
        status: 'Permanently Closed',
        universe: 'Major Emissions',
      },
    ]);
  });

  it('relays each quarter value and S or R status verbatim, oldest quarter first', async () => {
    stubFacility(effluentReport(DFR_EFFLUENT_SERIES_S_R_AND_LIMIT_VIOLATION));

    const [limitViolation, switchesToS] = (await profileOf()).effluentExceedances;

    expect(switchesToS!.quarters.map((q) => `${q.start} ${q.value} ${q.status}`)).toEqual([
      '07/01/2023 7532% R',
      '10/01/2023 16216% R',
      '01/01/2024 12005% R',
      '04/01/2024 269% R',
      '10/01/2024 50% R',
      '04/01/2025 1299% S',
      '07/01/2025 114% S',
      '10/01/2025 140% S',
      '01/01/2026 3% S',
      '04/01/2026 343% S',
    ]);
    expect(limitViolation).toMatchObject({ permitId: 'CO0049056', measurementType: 'Neither' });
    expect(limitViolation!.quarters).toHaveLength(12);
    expect(limitViolation!.quarters[11]).toEqual({
      start: '04/01/2026',
      end: '06/30/2026',
      value: 'LIMIT VIOLATION',
    });
  });

  it('dates the 13th quarter to the refresh date, and leaves quarter dates out without a Header', async () => {
    const open = { ...copper, Qtr10Value: null, Qtr13Value: '5%', Qtr13Status: 'R' };
    stubFacility(effluentReport([open]));
    const dated = (await profileOf()).effluentExceedances[0]!.quarters;
    vi.restoreAllMocks();
    stubFacility(report({ CWAEffluentComplianceEXP: { Sources: [{ Parameters: [open] }] } }));
    const undated = (await profileOf()).effluentExceedances[0]!.quarters;

    expect(dated).toEqual([{ start: '07/01/2026', end: '11/13/2026', value: '5%', status: 'R' }]);
    expect(undated).toEqual([{ value: '5%', status: 'R' }]);
  });

  describe('effluent pages', () => {
    /**
     * 32 series, every combination of two permits, outfalls, parameter codes, monitoring
     * locations, and measurement types, so each key breaks the ties the keys before it leave.
     * The permit varies fastest, so this listing is not in sort order. Each series carries two
     * quarters, so a page re-slices nested lists.
     */
    const ordered = ['001 - A', '002 - A'].flatMap((DischargePoint) =>
      ['00400', '01042'].flatMap((ParameterCode) =>
        ['Effluent Gross', 'Raw Sewage Influent'].flatMap((MonitoringLocation) =>
          ['Mthly', 'NMth'].flatMap((MeasurementType) =>
            ['WA0000001', 'WA0000002'].map((SourceID) => ({
              ...copper,
              SourceID,
              DischargePoint,
              ParameterCode,
              MonitoringLocation,
              MeasurementType,
              Qtr2Value: '12%',
              Qtr2Status: 'R',
            })),
          ),
        ),
      ),
    );
    const keyOf = (s: {
      permitId?: string;
      outfall?: string;
      parameterCode?: string;
      monitoringLocation?: string;
      measurementType?: string;
    }) =>
      [s.permitId, s.outfall, s.parameterCode, s.monitoringLocation, s.measurementType].join('|');
    /** Their keys in the order every page reads from: permit first, then the rest as built. */
    const expectedKeys = ['WA0000001', 'WA0000002'].flatMap((permit) =>
      ordered
        .filter((row) => row.SourceID === permit)
        .map((row) =>
          [
            row.SourceID,
            row.DischargePoint,
            row.ParameterCode,
            row.MonitoringLocation,
            row.MeasurementType,
          ].join('|'),
        ),
    );

    it('pages 10 series by default, and orders them by key whatever order ECHO lists them in', async () => {
      stubFacility(effluentReport(ordered));
      const listed = await profileOf();
      vi.restoreAllMocks();
      stubFacility(effluentReport([...ordered].reverse()));
      const reversed = await profileOf();

      for (const profile of [listed, reversed]) {
        expect(profile.effluentExceedances.map(keyOf)).toEqual(expectedKeys.slice(0, 10));
        expect(profile.effluentExceedancesTotal).toBe(32);
        expect(profile.effluentExceedancesNextOffset).toBe(10);
      }
      expect(listed.effluentExceedances[0]!.quarters).toEqual([
        { start: '10/01/2023', end: '12/31/2023', value: '12%', status: 'R' },
        { start: '10/01/2025', end: '12/31/2025', value: '1061%' },
      ]);
    });

    it('walks every series once with its quarters, then answers past the end with the total', async () => {
      stubFacility(effluentReport([...ordered].reverse()));
      const seen: string[] = [];
      const nextOffsets: Array<number | undefined> = [];
      let quarters = 0;
      for (let offset: number | undefined = 0; offset !== undefined; ) {
        const profile = await profileOf({ effluentExceedances: { limit: 10, offset } });
        seen.push(...profile.effluentExceedances.map(keyOf));
        quarters += profile.effluentExceedances.flatMap((s) => s.quarters).length;
        offset = profile.effluentExceedancesNextOffset;
        nextOffsets.push(offset);
      }
      expect(seen).toEqual(expectedKeys);
      expect(quarters).toBe(64);
      expect(nextOffsets).toEqual([10, 20, 30, undefined]);

      const past = await profileOf({ effluentExceedances: { limit: 10, offset: 32 } });
      expect(past.effluentExceedances).toEqual([]);
      expect(past.effluentExceedancesTotal).toBe(32);
      expect(past).not.toHaveProperty('effluentExceedancesNextOffset');
    });

    it('a limit past the list returns the whole list', async () => {
      stubFacility(effluentReport(ordered));

      const profile = await profileOf({ effluentExceedances: { limit: 1000, offset: 0 } });

      expect(profile.effluentExceedances.map(keyOf)).toEqual(expectedKeys);
      expect(profile).not.toHaveProperty('effluentExceedancesNextOffset');
    });
  });

  it('reads RCRA determined and return-to-compliance dates from every cell shape', async () => {
    stubFacility(rcraReport(DFR_RCRA_VIOLATION_SHAPES_110000459995));
    const listed = (await profileOf()).rcraViolations;
    vi.restoreAllMocks();
    stubFacility(rcraReport([...DFR_RCRA_VIOLATION_SHAPES_110000459995].reverse()));
    const reversed = (await profileOf()).rcraViolations;

    const dates = (v: (typeof listed)[number]) =>
      `${v.reportUrl?.match(/seq=(\d+)/)?.[1]} ${v.determinedDate} → ${v.returnedToComplianceDate}`;
    // Newest determination first; the two 06/04/2024 rows order by report URL (seq 22 before 25).
    expect(listed.map(dates)).toEqual([
      '320 03/25/2025 → 08/26/2025',
      '22 06/04/2024 → undefined',
      '25 06/04/2024 → 06/14/2024',
      '21 06/03/2024 → 07/18/2024',
    ]);
    expect(reversed).toEqual(listed);
    expect(listed[1]).not.toHaveProperty('returnedToComplianceDate');
    expect(listed[0]).toMatchObject({ handlerId: 'TXR000081205', agency: 'UT' });
  });

  describe('RCRA pages', () => {
    /** 50 violations listed in profile order: 5 determination dates, newest first, 10 per date. */
    const ordered = Array.from({ length: 50 }, (_, i) => ({
      ...rcraRow,
      Qtr5Status: `0${5 - Math.floor(i / 10)}/01/2025`,
      Qtr6Status: '--->',
      RCRAViolReportURL: `https://echo.epa.gov/violation-report?p_id=WAD009256819&p_viol_seq=${String(i).padStart(4, '0')}`,
    }));
    const urls = ordered.map((row) => row.RCRAViolReportURL);

    it('returns 25 of 50 by default, newest determination first, whatever order ECHO lists them in', async () => {
      stubFacility(rcraReport([...ordered].reverse()));

      const profile = await profileOf();

      expect(profile.rcraViolations.map((v) => v.reportUrl)).toEqual(urls.slice(0, 25));
      expect(profile.rcraViolationsTotal).toBe(50);
      expect(profile.rcraViolationsNextOffset).toBe(25);
      expect(profile.rcraViolations[0]).not.toHaveProperty('returnedToComplianceDate');
    });

    it('walks every violation once, and a limit past the list returns all 50', async () => {
      stubFacility(rcraReport([...ordered].reverse()));
      const seen: Array<string | undefined> = [];
      for (let offset: number | undefined = 0; offset !== undefined; ) {
        const profile = await profileOf({ rcraViolations: { limit: 20, offset } });
        seen.push(...profile.rcraViolations.map((v) => v.reportUrl));
        offset = profile.rcraViolationsNextOffset;
      }
      const whole = await profileOf({ rcraViolations: { limit: 1000, offset: 0 } });
      const past = await profileOf({ rcraViolations: { limit: 20, offset: 50 } });

      expect(seen).toEqual(urls);
      expect(whole.rcraViolations.map((v) => v.reportUrl)).toEqual(urls);
      expect(whole).not.toHaveProperty('rcraViolationsNextOffset');
      expect(past.rcraViolations).toEqual([]);
      expect(past.rcraViolationsTotal).toBe(50);
    });
  });

  it('maps resolved HPVs told apart by violationId, and open ones without a resolvedDate', async () => {
    stubFacility(
      report({
        AirCompliance: {
          Sources: [
            { HPVProgramsPollutants: DFR_HPV_RESOLVED_110008170237 },
            { HPVProgramsPollutants: DFR_HPV_OPEN_110059763536 },
          ],
        },
      }),
    );

    const { highPriorityViolations } = await profileOf();

    const resolved = {
      airProgramId: 'TX0000004803900041',
      programs: 'CAATVP',
      pollutants: 'FACIL',
      agency: 'TX',
      beginDate: '11/17/2017',
      resolvedDate: '04/02/2025',
    };
    expect(highPriorityViolations).toEqual([
      { ...resolved, violationId: '3601295927' },
      { ...resolved, violationId: '3601490207' },
      {
        airProgramId: 'TX0000004816700001',
        violationId: '3603017001',
        programs: 'CAATVP',
        pollutants: 'FACIL',
        agency: 'TX',
        beginDate: '09/08/2008',
      },
      {
        airProgramId: 'TX0000004816700001',
        violationId: '3603017010',
        programs: 'CAATVP',
        pollutants: 'FACIL',
        agency: 'TX',
        beginDate: '03/05/2007',
      },
    ]);
  });

  it('lists every program ID but the FRS entry, with statute, status, universe, and expiration', async () => {
    stubFacility(report({ Permits: DFR_PERMITS_110008170237 }));

    const profile = await profileOf();

    expect(profile.programIds).toEqual([
      { system: 'ICIS', id: '5870098' },
      {
        system: 'ICIS-Air',
        id: 'TX0000004803900041',
        statute: 'CAA',
        status: 'Operating',
        universe: 'Major Emissions',
      },
      {
        system: 'ICIS-NPDES',
        id: 'TXR1550CA',
        statute: 'CWA',
        status: 'Terminated; Compliance Tracking Off',
        universe: 'Non-Major: General Permit Covered Facility',
        expirationDate: '03/04/2023',
      },
    ]);
  });

  it.each([
    [
      'as {}, as a public water system sends them',
      {
        Results: {
          ...DFR_SDWIS_WA5300484.Results,
          CWAEffluentComplianceEXP: {},
          RCRACompliance: {},
          AirCompliance: {},
        },
      },
    ],
    [
      'without Sources',
      report({
        CWAEffluentComplianceEXP: { Header },
        RCRACompliance: { Qtr1Start: '01/01/2024' },
        AirCompliance: { Header: {} },
      }),
    ],
    ['not at all', DFR_SDWIS_WA5300484],
  ])('a report sending the three sections %s lists none, with 0 totals', async (_label, body) => {
    stubFacility(body);

    const profile = await profileOf();

    expect(profile).toMatchObject({
      effluentExceedances: [],
      effluentExceedancesTotal: 0,
      rcraViolations: [],
      rcraViolationsTotal: 0,
      highPriorityViolations: [],
    });
    expect(profile).not.toHaveProperty('effluentExceedancesNextOffset');
    expect(profile).not.toHaveProperty('rcraViolationsNextOffset');
  });
});

describe('regression #52: EchoService.findCurrentSdwViolators', () => {
  const budget = () => callBudget('ECHO', 'water system lookup', 50_000, 'Call again later.');

  /** A get_systems answer matching `n` systems, paged by get_qid. */
  const systems = (n: number, queryId = '7') => ({
    Results: { Message: 'Success', QueryRows: String(n), CVRows: String(n), QueryID: queryId },
  });
  const page = (pwsids: string[], flag = '1') => ({
    Results: {
      Message: 'Working',
      WaterSystems: pwsids.map((PWSId) => ({ PWSName: 'X', PWSId, CurrVioFlag: flag })),
    },
  });
  /** Answers get_systems with `onSystems(url)` and get_qid with `onPage(url)`. */
  const stubSdw = (onSystems: (url: URL) => unknown, onPage: (url: URL) => unknown = () => ({})) =>
    stubFetch((url) =>
      endpointOf(url) === 'sdw_rest_services.get_systems' ? onSystems(url) : onPage(url),
    );
  const params = (url: URL) => Object.fromEntries(url.searchParams);

  it('a state lookup sends exactly its get_systems and get_qid parameters', async () => {
    const urls = stubSdw(
      () => SDW_SYSTEMS_WA_NTNCWS_CURRENT,
      () => SDW_PAGE_WA_NTNCWS_CURRENT,
    );

    const result = await newService().findCurrentSdwViolators(
      { state: 'WA', systemType: 'non-transient' },
      createMockContext(),
      budget(),
    );

    expect(urls.map(endpointOf)).toEqual([
      'sdw_rest_services.get_systems',
      'sdw_rest_services.get_qid',
    ]);
    expect(params(urls[0]!)).toEqual({
      output: 'JSON',
      responseset: '1000',
      p_cs: 'H,M,O,P,S',
      p_st: 'WA',
      p_systyp: 'NTNCWS',
    });
    expect(params(urls[1]!)).toEqual({ output: 'JSON', qid: '71', pageno: '1', qcolumns: '2,57' });
    expect(result.totalCount).toBe(21);
    expect([...result.pwsids]).toEqual([
      '105300094',
      '105327112',
      '105338114',
      '105338116',
      '105338118',
      '1053AA941',
      'WA5304020',
      'WA5305235',
      'WA5307443',
      'WA5308305',
      'WA5309701',
      'WA5317765',
      'WA5351295',
      'WA5360381',
      'WA5364920',
      'WA5367045',
      'WA5381073',
      'WA5392023',
      'WA5392024',
      'WA53AA761',
      'WA53AE369',
    ]);
  });

  it.each([
    ['community', 'CWS'],
    ['non-transient', 'NTNCWS'],
    ['transient', 'TNCWS'],
    [undefined, undefined],
  ] as const)(
    'pws_type %s sends p_systyp %s and no get_qid when nothing matches',
    async (systemType, code) => {
      const urls = stubSdw(() => systems(0));

      const result = await newService().findCurrentSdwViolators(
        { state: 'WA', ...(systemType && { systemType }) },
        createMockContext(),
        budget(),
      );

      expect(urls).toHaveLength(1);
      expect(urls[0]!.searchParams.get('p_systyp')).toBe(code ?? null);
      expect(result).toEqual({ pwsids: new Set(), totalCount: 0 });
    },
  );

  it('reads the recorded answer for ZIP 59901 systems by PWSID', async () => {
    const urls = stubSdw(
      () => SDW_SYSTEMS_ZIP_59901_CURRENT,
      () => SDW_PAGE_ZIP_59901_CURRENT,
    );

    const result = await newService().findCurrentSdwViolators(
      { pwsids: ['MT0005154', 'MT0001027', 'MT0004198', 'MT0000001'] },
      createMockContext(),
      budget(),
    );

    expect(params(urls[0]!)).toEqual({
      output: 'JSON',
      responseset: '1000',
      p_cs: 'H,M,O,P,S',
      p_pid: 'MT0005154,MT0001027,MT0004198,MT0000001',
    });
    expect(params(urls[1]!)).toEqual({ output: 'JSON', qid: '161', pageno: '1', qcolumns: '2,57' });
    expect([...result.pwsids]).toEqual(['MT0001027', 'MT0004198', 'MT0005154']);
    expect(result.totalCount).toBe(3);
  });

  it('splits a PWSID list into batches of 200, deduplicated, and sums their counts', async () => {
    const input = Array.from({ length: 450 }, (_, i) => `WA53${String(i).padStart(5, '0')}`);
    // The first batch matches its first three IDs, the second none, the third its last one.
    const answers = new Map([
      [0, { n: 3, flagged: input.slice(0, 3) }],
      [1, { n: 0, flagged: [] }],
      [2, { n: 1, flagged: [input[449]!] }],
    ]);
    let batch = -1;
    const urls = stubSdw(
      () => systems(answers.get(++batch)!.n, String(batch)),
      (url) => page(answers.get(Number(url.searchParams.get('qid')))!.flagged),
    );

    const result = await newService().findCurrentSdwViolators(
      { pwsids: [...input, input[7]!] },
      createMockContext(),
      budget(),
    );

    const systemsUrls = urls.filter((url) => endpointOf(url) === 'sdw_rest_services.get_systems');
    expect(systemsUrls.map((url) => url.searchParams.get('p_pid')?.split(',').length)).toEqual([
      200, 200, 50,
    ]);
    expect(systemsUrls.map((url) => Object.keys(params(url)).sort())).toEqual(
      Array(3).fill(['output', 'p_cs', 'p_pid', 'responseset']),
    );
    expect(urls.map(endpointOf)).toEqual([
      'sdw_rest_services.get_systems',
      'sdw_rest_services.get_qid',
      'sdw_rest_services.get_systems',
      'sdw_rest_services.get_systems',
      'sdw_rest_services.get_qid',
    ]);
    expect([...result.pwsids]).toEqual(['WA5300000', 'WA5300001', 'WA5300002', 'WA5300449']);
    expect(result.totalCount).toBe(4);
  });

  it('reads every get_qid page of a match larger than one', async () => {
    const all = Array.from({ length: 2368 }, (_, i) => `TX${String(i).padStart(7, '0')}`);
    const urls = stubSdw(
      () => systems(2368),
      (url) => {
        const n = Number(url.searchParams.get('pageno'));
        return page(all.slice((n - 1) * 1000, n * 1000));
      },
    );

    const result = await newService().findCurrentSdwViolators(
      { state: 'TX' },
      createMockContext(),
      budget(),
    );

    expect(urls.slice(1).map((url) => url.searchParams.get('pageno'))).toEqual(['1', '2', '3']);
    expect(result.pwsids.size).toBe(2368);
    expect(result.totalCount).toBe(2368);
  });

  it('an empty PWSID list makes no request', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const result = await newService().findCurrentSdwViolators(
      { pwsids: [] },
      createMockContext(),
      budget(),
    );

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result).toEqual({ pwsids: new Set(), totalCount: 0 });
  });

  it('fails when ECHO pages fewer systems than it matched, never returning a partial set', async () => {
    stubSdw(
      () => systems(5),
      (url) => page(url.searchParams.get('pageno') === '1' ? ['WA5300001', 'WA5300002'] : []),
    );

    const error = await newService()
      .findCurrentSdwViolators({ state: 'WA' }, createMockContext(), budget())
      .catch((e: unknown) => e);

    expect(error).toMatchObject({
      code: JsonRpcErrorCode.ServiceUnavailable,
      message: 'ECHO returned 2 of the 5 water systems its current-violation lookup matched.',
    });
  });

  it('fails without retrying when a row has no current violation, as when ECHO drops p_cs', async () => {
    // ECHO's row for WA5300484 when p_cs is not applied (CurrVioFlag "0").
    const urls = stubSdw(
      () => systems(1),
      () => page(['WA5300484'], '0'),
    );

    const error = await newService()
      .findCurrentSdwViolators({ pwsids: ['WA5300484'] }, createMockContext(), budget())
      .catch((e: unknown) => e);

    expect(urls).toHaveLength(2);
    expect(error).toMatchObject({
      code: JsonRpcErrorCode.InternalError,
      data: { retryable: false },
    });
  });

  describe('failures', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('a failed ECHO request fails the lookup instead of reading as no violations', async () => {
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockImplementation(() => Promise.resolve(new Response('Unavailable', { status: 503 })));

      const call = track(
        newService().findCurrentSdwViolators({ state: 'WA' }, createMockContext(), budget()),
      );
      await vi.runAllTimersAsync();

      expect(fetchSpy).toHaveBeenCalledTimes(4);
      expect(call.error).toMatchObject({ code: JsonRpcErrorCode.ServiceUnavailable });
    });

    it("ends at the caller's budget: a hung get_qid page fails as that budget's Timeout", async () => {
      vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) =>
        endpointOf(new URL(String(input))) === 'sdw_rest_services.get_systems'
          ? answerAfter(20_000, init?.signal, () => new Response(JSON.stringify(systems(3))))
          : hang(init?.signal),
      );
      const shared = callBudget('EPA', 'water system search', 30_000, 'Narrow it.');

      const call = track(
        newService().findCurrentSdwViolators({ state: 'WA' }, createMockContext(), shared),
      );
      await vi.advanceTimersByTimeAsync(29_999);
      expect(call.settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);

      expect(call.error).toMatchObject({
        code: JsonRpcErrorCode.Timeout,
        message: 'EPA did not finish the water system search within 30 seconds. Narrow it.',
        data: { reason: 'retry_deadline_exceeded', deadlineMs: 30_000 },
      });
    });
  });
});

describe('regression #101: lead and copper, sanitary surveys, and informal actions from get_dfr', () => {
  it('maps Flint (MI0002310) lead samples, sanitary surveys, and official SDWA informal actions with zero extra requests', async () => {
    const urls = stubFacility(DFR_FLINT_MI0002310);

    const profile = await newService().getFacility('MI0002310', createMockContext());

    expect(urls.map(endpointOf)).toEqual([
      'dfr_rest_services.get_dfr',
      'echo_rest_services.get_facility_info',
    ]);
    expect(profile.leadAndCopper).toBeDefined();
    expect(profile.leadAndCopper!.leadActionLevel).toBe('0.015 mg/L');
    expect(profile.leadAndCopper!.copperActionLevel).toBe('1.3 mg/L');
    expect(profile.leadAndCopper!.leadSamples).toHaveLength(10);
    expect(profile.leadAndCopper!.leadSamples[0]).toEqual({
      sourceId: 'MI0002310',
      value: 0.003,
      units: 'mg/L',
      period: '2026-01-01 - 2026-06-30',
    });
    expect(Math.max(...profile.leadAndCopper!.leadSamples.map((s) => s.value ?? 0))).toBe(0.01);
    expect(profile.leadAndCopper!.copperSamples).toEqual([]);

    expect(profile.sanitarySurveys).toHaveLength(2);
    expect(profile.sanitarySurveys![0]).toMatchObject({
      sourceId: 'MI0002310',
      visitDate: '01/21/2026',
      visitType: 'Sanitary Survey, Complete',
      agency: 'State',
    });
    expect(profile.sanitarySurveys![0]!.findings).toHaveLength(11);
    expect(profile.sanitarySurveys![0]!.findings).toEqual(
      expect.arrayContaining([
        { category: 'Distribution', code: 'S', description: 'Significant deficiencies.' },
        { category: 'Financial', code: 'S', description: 'Significant deficiencies.' },
      ]),
    );
    expect(profile.sanitarySurveys![1]!.visitDate).toBe('11/06/2023');

    expect(profile.informalActionsTotal).toBe(3);
    expect(profile).not.toHaveProperty('informalActionsNextOffset');
    expect(profile.informalActions).toEqual([
      {
        noticeDate: '11/16/2024',
        statute: 'SDWA',
        sourceId: 'MI0002310',
        actionType: 'State Violation/Reminder Notice',
        leadAgency: 'State',
        enforcementId: '750',
        official: true,
      },
      {
        noticeDate: '10/17/2024',
        statute: 'SDWA',
        sourceId: 'MI0002310',
        actionType: 'State Violation/Reminder Notice',
        leadAgency: 'State',
        enforcementId: '751',
        official: true,
      },
      {
        noticeDate: '10/17/2024',
        statute: 'SDWA',
        sourceId: 'MI0002310',
        actionType: 'State Public Notification requested',
        leadAgency: 'State',
        enforcementId: '752',
        official: true,
      },
    ]);
  });

  it('maps Phillips 66 Sweeny (110007182360): 0 mg/L lead sample, copper exceedance, 2 surveys, and 14 mixed official/unofficial actions', async () => {
    stubFacility(DFR_PHILLIPS66_110007182360);

    const profile = await newService().getFacility('110007182360', createMockContext());

    expect(profile.leadAndCopper!.leadSamples).toHaveLength(6);
    // Zero reading must be preserved numerically, never dropped as falsy.
    expect(
      profile.leadAndCopper!.leadSamples.find((s) => s.period === '2024-01-01 - 2024-12-31'),
    ).toEqual({
      sourceId: 'TX0200237',
      value: 0,
      units: 'mg/L',
      period: '2024-01-01 - 2024-12-31',
    });
    expect(profile.leadAndCopper!.copperSamples).toEqual([
      {
        sourceId: 'TX0200237',
        value: 1.7026,
        units: 'mg/L',
        period: '2025-01-01 - 2025-06-30',
      },
    ]);
    expect(profile.leadAndCopper!.copperActionLevel).toBe('1.3 mg/L');
    expect(profile.sanitarySurveys).toHaveLength(2);
    expect(profile.informalActionsTotal).toBe(14);
    expect(
      profile.informalActions.filter((a) => a.statute === 'CWA' && a.official === false),
    ).toHaveLength(7);
    expect(
      profile.informalActions.filter((a) => a.statute === 'RCRA' && a.official === true),
    ).toHaveLength(2);
    expect(
      profile.informalActions.filter((a) => a.statute === 'SDWA' && a.official === true),
    ).toHaveLength(5);
    expect(profile.informalActions[0]).toMatchObject({
      noticeDate: '10/13/2025',
      statute: 'CWA',
      official: false,
    });
  });

  it('returns empty SDWA lists without fabricating action levels when an SDWA system sends {} (WA5389080)', async () => {
    stubFacility({
      Results: {
        ...DFR_SDWIS_WA5389080.Results,
        LeadAndCopperRule5Yr: {},
        SanitarySurveys: {},
        Notices: {},
      },
    });

    const profile = await newService().getFacility('WA5389080', createMockContext());

    expect(profile.programs.sdwa).toBe(true);
    expect(profile.leadAndCopper).toEqual({ leadSamples: [], copperSamples: [] });
    expect(profile.sanitarySurveys).toEqual([]);
    expect(profile.informalActions).toEqual([]);
    expect(profile.informalActionsTotal).toBe(0);
    expect(profile).not.toHaveProperty('informalActionsNextOffset');
  });

  it('omits leadAndCopper and sanitarySurveys on non-SDWA facilities and returns 11 official actions for Boeing (110017848105)', async () => {
    stubFacility({
      Results: {
        ...DFR_BOEING_110017848105.Results,
        ...DFR_BOEING_NOTICES_110017848105,
      },
    });

    const profile = await newService().getFacility('110017848105', createMockContext());

    expect(profile.programs.sdwa).toBe(false);
    expect(profile).not.toHaveProperty('leadAndCopper');
    expect(profile).not.toHaveProperty('sanitarySurveys');
    expect(profile.informalActionsTotal).toBe(11);
    expect(profile.informalActions.filter((a) => a.statute === 'CAA' && a.official)).toHaveLength(
      8,
    );
    expect(profile.informalActions.filter((a) => a.statute === 'RCRA' && a.official)).toHaveLength(
      3,
    );
    expect(profile.informalActions[0]).toMatchObject({
      noticeDate: '09/22/2026',
      statute: 'CAA',
      enforcementId: 'WAPSCAI000000000000002022',
    });
  });

  it('handles sparse sanitary survey findings and multi-source lead/copper sorting cleanly', async () => {
    stubFacility({
      Results: {
        ...DFR_SDWIS_WA5389080.Results,
        LeadAndCopperRule5Yr: {
          Sources: [
            {
              SourceID: 'WA0000002',
              PbALE: null,
              PbALEValue: '0.015',
              PbALEUnits: 'mg/L',
              LeadSamples: [
                { PB90Value: '.002', PB90Units: 'mg/L', PB90Dates: '2024-01-01 - 2024-06-30' },
              ],
              CopperSamples: [],
            },
            {
              SourceID: 'WA0000001',
              LeadSamples: [
                { PB90Value: '.004', PB90Units: 'mg/L', PB90Dates: '2025-01-01 - 2025-06-30' },
              ],
              CopperSamples: [],
            },
          ],
        },
        SanitarySurveys: {
          Sources: [
            {
              SanitarySurvey: [
                {
                  SourceID: 'WA5389080',
                  VisitDate: '02/01/2024',
                  Distribution: 'S',
                  DistributionDesc: null,
                  Financial: null,
                  FinancialDesc: null,
                },
                {
                  SourceID: 'WA5389080',
                  VisitDate: '06/15/2025',
                },
              ],
            },
          ],
        },
      },
    });

    const profile = await newService().getFacility('WA5389080', createMockContext());

    expect(profile.leadAndCopper).toEqual({
      leadActionLevel: '0.015 mg/L',
      leadSamples: [
        { sourceId: 'WA0000001', value: 0.004, units: 'mg/L', period: '2025-01-01 - 2025-06-30' },
        { sourceId: 'WA0000002', value: 0.002, units: 'mg/L', period: '2024-01-01 - 2024-06-30' },
      ],
      copperSamples: [],
    });
    expect(profile.sanitarySurveys).toEqual([
      { sourceId: 'WA5389080', visitDate: '06/15/2025', findings: [] },
      {
        sourceId: 'WA5389080',
        visitDate: '02/01/2024',
        findings: [{ category: 'Distribution', code: 'S' }],
      },
    ]);
  });

  it('pages informal actions deterministically across offsets despite repeating EnfIdentifier and shuffled upstream order', async () => {
    const notices = Array.from({ length: 60 }, (_, i) => ({
      Statute: i % 2 === 0 ? 'RCRA' : 'CAA',
      SourceID: `SRC-${String(i % 10).padStart(2, '0')}`,
      ActionType: i % 3 === 0 ? 'WRITTEN INFORMAL' : 'Notice of Violation',
      LeadAgency: i % 4 === 0 ? 'EPA' : 'State',
      // Force multiple notices onto the same date with identical EnfIdentifier "001".
      NoticeDate: `05/${String((i % 5) + 1).padStart(2, '0')}/${2022 + Math.floor(i / 20)}`,
      EnfIdentifier: '001',
      OfficialFlag: i % 5 === 0 ? 'N' : 'Y',
    }));

    const collectAll = async (rows: typeof notices) => {
      stubFacility({
        Results: {
          ...DFR_BOEING_110017848105.Results,
          Notices: { Notice: rows },
        },
      });
      const collected: unknown[] = [];
      let offset: number | undefined = 0;
      while (offset !== undefined) {
        const page = await newService().getFacility('110017848105', createMockContext(), {
          informalActions: { limit: 17, offset },
        });
        expect(page.informalActionsTotal).toBe(60);
        collected.push(...page.informalActions);
        offset = page.informalActionsNextOffset;
      }
      return collected;
    };

    const forward = await collectAll(notices);
    vi.restoreAllMocks();
    const reversed = await collectAll([...notices].reverse());

    expect(forward).toHaveLength(60);
    expect(reversed).toEqual(forward);

    // Default page returns newest 25 with nextOffset 25; past-end returns empty with total 60.
    const defaultPage = await newService().getFacility('110017848105', createMockContext());
    expect(defaultPage.informalActions).toHaveLength(25);
    expect(defaultPage.informalActionsTotal).toBe(60);
    expect(defaultPage.informalActionsNextOffset).toBe(25);

    const pastEnd = await newService().getFacility('110017848105', createMockContext(), {
      informalActions: { limit: 25, offset: 60 },
    });
    expect(pastEnd.informalActions).toEqual([]);
    expect(pastEnd.informalActionsTotal).toBe(60);
    expect(pastEnd).not.toHaveProperty('informalActionsNextOffset');
  });
});

describe('regression #87: EchoService.searchFacilities short-name brace wrapping', () => {
  it.each([
    ['3M', '{3M}'],
    ['BP', '{BP}'],
    ['GE', '{GE}'],
    ['A', '{A}'],
    ['1', '{1}'],
  ])('wraps single-word 1–2 char facilityName %s as p_fn=%s', async (facilityName, expected) => {
    const urls = stubFetch((url) =>
      endpointOf(url) === 'echo_rest_services.get_facility_info'
        ? {
            Results: {
              ...FACILITY_SEARCH_MN_BRACED_3M.Results,
              QueryParameters: [
                { QP: 'output', QV: 'JSON' },
                { QP: 'p_fn', QV: expected },
                { QP: 'p_st', QV: 'MN' },
                { QP: 'responseset', QV: '5' },
              ],
            },
          }
        : {
            Results: {
              Facilities: [{ RegistryID: '110000350509', FacName: `${facilityName} PLANT` }],
            },
          },
    );

    const page = await newService().searchFacilities(
      { states: ['MN'], facilityName, limit: 5 },
      createMockContext(),
    );

    expect(urls).toHaveLength(2);
    expect(urls[0]!.searchParams.get('p_fn')).toBe(expected);
    expect(page.totalCount).toBe(165);
  });

  it.each([
    'BP Products',
    'US Steel',
    'L.L.C.',
    'U.S.',
    'A&P',
    'J B',
    'GE.',
    'the',
    'Limited',
    '3M & Co',
  ])('passes multi-word or >=3-char facilityName %s unchanged as p_fn', async (facilityName) => {
    const urls = stubFetch(() => facilityResponse);

    await newService().searchFacilities(
      { states: ['MN'], facilityName, limit: 5 },
      createMockContext(),
    );

    expect(urls).toHaveLength(1);
    expect(urls[0]!.searchParams.get('p_fn')).toBe(facilityName);
  });
});

describe('regression #97: EchoService sort_by and new facility search columns', () => {
  it.each([
    ['total_penalties', '62'],
    ['tri_on_site_releases', '138'],
    ['quarters_in_noncompliance', '37'],
  ] as const)(
    'searchFacilities with sortBy=%s sends newsort=%s&descending=Y on page 1 and page 2',
    async (sortBy, columnId) => {
      const urls = stubFetch((url) =>
        endpointOf(url) === 'echo_rest_services.get_facility_info'
          ? FACILITY_SEARCH_LA_NAICS_325
          : FACILITY_SEARCH_LA_NAICS_325_SORT138_P1,
      );

      const page1 = await newService().searchFacilities(
        { states: ['LA'], naics: '325', sortBy, limit: 2, offset: 0 },
        createMockContext(),
      );
      const page2 = await newService().searchFacilities(
        { states: ['LA'], naics: '325', sortBy, limit: 2, offset: 2 },
        createMockContext(),
      );

      // Discovery never sends newsort/descending; get_qid sends both on page 1 and page 2.
      expect(urls.map(endpointOf)).toEqual([
        'echo_rest_services.get_facility_info',
        'echo_rest_services.get_qid',
        'echo_rest_services.get_facility_info',
        'echo_rest_services.get_qid',
      ]);
      expect(urls[0]!.searchParams.has('newsort')).toBe(false);
      expect(urls[0]!.searchParams.has('descending')).toBe(false);
      expect(urls[1]!.searchParams.get('pageno')).toBe('1');
      expect(urls[1]!.searchParams.get('newsort')).toBe(columnId);
      expect(urls[1]!.searchParams.get('descending')).toBe('Y');
      expect(urls[3]!.searchParams.get('pageno')).toBe('2');
      expect(urls[3]!.searchParams.get('newsort')).toBe(columnId);
      expect(urls[3]!.searchParams.get('descending')).toBe('Y');
      expect(page1.totalCount).toBe(702);
      expect(page2.totalCount).toBe(702);
    },
  );

  it('normalizes FacQtrsWithNC and TRIOnSiteReleases, preserving 0 and omitting null', async () => {
    stubFetch((url) =>
      endpointOf(url) === 'echo_rest_services.get_facility_info'
        ? FACILITY_SEARCH_LA_NAICS_325
        : FACILITY_SEARCH_LA_NAICS_325_SORT138_P1,
    );

    const page = await newService().searchFacilities(
      { states: ['LA'], naics: '325', sortBy: 'tri_on_site_releases', limit: 2 },
      createMockContext(),
    );

    expect(page.items[0]).toMatchObject({
      registryId: '110015670521',
      name: 'BAYER CROPSCIENCE LP - LULING SITE',
      quartersInNoncompliance: 0,
      triOnSiteReleasesInLbs: 17792814,
      triReleasesTransfersInLbs: 17808550,
    });
    expect(page.items[1]).toMatchObject({
      registryId: '110045975771',
      name: 'PREMIER CHEMICAL TECHNOLOGIES',
      quartersInNoncompliance: 12,
    });
    expect(page.items[1]).not.toHaveProperty('triOnSiteReleasesInLbs');
    expect(page.items[1]).not.toHaveProperty('triReleasesTransfersInLbs');
  });

  it('skips discovery inline rows on page 1 when sortBy is set, while preserving 1-request inline behavior when omitted', async () => {
    const urls = stubFetch((url) =>
      endpointOf(url) === 'echo_rest_services.get_facility_info'
        ? FACILITY_SEARCH_SDWA_98108_INLINE
        : {
            Results: {
              QueryID: '301',
              QueryRows: '1',
              PageNo: '1',
              Facilities: [
                {
                  RegistryID: '110052458023',
                  FacName: 'SORTED FROM GET_QID',
                  FacQtrsWithNC: '4',
                  TRIOnSiteReleases: '0',
                },
              ],
            },
          },
    );

    const unsorted = await newService().searchFacilities(
      { zipCodes: ['98108'], program: 'SDWA', limit: 3 },
      createMockContext(),
    );
    expect(urls).toHaveLength(1);
    expect(unsorted.items[0]!.name).toBe('UPS-HERMISTON-TP FOR WELL');

    const sorted = await newService().searchFacilities(
      { zipCodes: ['98108'], program: 'SDWA', limit: 3, sortBy: 'quarters_in_noncompliance' },
      createMockContext(),
    );
    expect(urls).toHaveLength(3);
    expect(endpointOf(urls[2]!)).toBe('echo_rest_services.get_qid');
    expect(urls[2]!.searchParams.get('newsort')).toBe('37');
    expect(urls[2]!.searchParams.get('descending')).toBe('Y');
    expect(sorted.items[0]).toMatchObject({
      name: 'SORTED FROM GET_QID',
      quartersInNoncompliance: 4,
      triOnSiteReleasesInLbs: 0,
    });
  });

  it('skips get_qid for zero-match and past-the-end calls even when sortBy is set', async () => {
    const zeroUrls = stubFetch(() => ({
      Results: { Message: 'Success', QueryID: '779', QueryRows: '0' },
    }));
    const zero = await newService().searchFacilities(
      { states: ['LA'], sortBy: 'total_penalties' },
      createMockContext(),
    );
    expect(zeroUrls).toHaveLength(1);
    expect(zero).toEqual({ items: [], totalCount: 0 });

    vi.restoreAllMocks();
    const pastEndUrls = stubFetch(() => FACILITY_SEARCH_LA_NAICS_325);
    const pastEnd = await newService().searchFacilities(
      { states: ['LA'], naics: '325', sortBy: 'total_penalties', offset: 800 },
      createMockContext(),
    );
    expect(pastEndUrls).toHaveLength(1);
    expect(pastEnd).toEqual({ items: [], totalCount: 702 });
  });

  it('sends newsort and descending=Y on both pages of an unaligned offset, skipping page-1 inline rows', async () => {
    const rows = BOEING_ROWS.slice(0, 4);
    const urls = stubFetch((url) => {
      if (endpointOf(url) === 'echo_rest_services.get_facility_info') {
        return { Results: { QueryID: '840', QueryRows: '4', Facilities: rows.slice(0, 2) } };
      }
      const pageno = Number(url.searchParams.get('pageno'));
      return { Results: { QueryID: '840', Facilities: rows.slice((pageno - 1) * 2, pageno * 2) } };
    });

    const page = await newService().searchFacilities(
      { states: ['LA'], sortBy: 'total_penalties', limit: 2, offset: 1 },
      createMockContext(),
    );

    expect(urls.map(endpointOf)).toEqual([
      'echo_rest_services.get_facility_info',
      'echo_rest_services.get_qid',
      'echo_rest_services.get_qid',
    ]);
    expect(
      urls
        .slice(1)
        .map((u) => [
          u.searchParams.get('pageno'),
          u.searchParams.get('newsort'),
          u.searchParams.get('descending'),
        ]),
    ).toEqual([
      ['1', '62', 'Y'],
      ['2', '62', 'Y'],
    ]);
    expect(page.items.map((f) => f.registryId)).toEqual(rows.slice(1, 3).map((r) => r.RegistryID));
    expect(page.nextOffset).toBe(3);
  });

  it.each([
    ['federal_penalty', '13'],
    ['date_filed', '11'],
  ] as const)(
    'searchViolations with sortBy=%s sends newsort=%s&descending=Y on page 1 and page 2',
    async (sortBy, columnId) => {
      const urls = stubFetch((url) =>
        endpointOf(url) === 'case_rest_services.get_case_info'
          ? {
              Results: {
                ...CASE_INFO_LA_2020.Results,
                // Strip recorded QueryParameters so stubFetch echoes p_state alone cleanly.
                QueryParameters: undefined,
              },
            }
          : CASE_PAGE_LA_2020_SORT13_P1,
      );

      const page1 = await newService().searchViolations(
        { states: ['LA'], sortBy, limit: 2, offset: 0 },
        createMockContext(),
      );
      const page2 = await newService().searchViolations(
        { states: ['LA'], sortBy, limit: 2, offset: 2 },
        createMockContext(),
      );

      expect(urls.map(endpointOf)).toEqual([
        'case_rest_services.get_case_info',
        'case_rest_services.get_qid',
        'case_rest_services.get_case_info',
        'case_rest_services.get_qid',
      ]);
      expect(urls[0]!.searchParams.has('newsort')).toBe(false);
      expect(urls[1]!.searchParams.get('pageno')).toBe('1');
      expect(urls[1]!.searchParams.get('newsort')).toBe(columnId);
      expect(urls[1]!.searchParams.get('descending')).toBe('Y');
      expect(urls[3]!.searchParams.get('pageno')).toBe('2');
      expect(urls[3]!.searchParams.get('newsort')).toBe(columnId);
      expect(urls[3]!.searchParams.get('descending')).toBe('Y');
      expect(page1.items[0]!.caseId).toBe('06-2015-1836');
      expect(page2.totalCount).toBe(494);
    },
  );

  it('searchViolations skips inline discovery rows on page 1 when sortBy is set', async () => {
    const { QueryParameters: _recordedEcho, ...inline } = CASE_INFO_03_2014_7010_INLINE.Results;
    const urls = stubFetch((url) =>
      endpointOf(url) === 'case_rest_services.get_case_info'
        ? { Results: inline }
        : CASE_PAGE_LA_2020_SORT13_P1,
    );

    const page = await newService().searchViolations(
      { states: ['LA'], sortBy: 'federal_penalty', limit: 2 },
      createMockContext(),
    );

    expect(urls.map(endpointOf)).toEqual([
      'case_rest_services.get_case_info',
      'case_rest_services.get_qid',
    ]);
    expect(urls[1]!.searchParams.get('newsort')).toBe('13');
    expect(urls[1]!.searchParams.get('descending')).toBe('Y');
    expect(page.items[0]!.caseId).toBe('06-2015-1836');
  });
});

describe('regression #99: EchoService.searchViolations registryId filter', () => {
  it('sends p_facility_id alone, passes assertFiltersApplied, and returns matched cases', async () => {
    const urls = stubFetch((url) =>
      endpointOf(url) === 'case_rest_services.get_case_info'
        ? CASE_INFO_FACILITY_110000506079
        : CASE_PAGE_LA_2020_SORT13_P1,
    );

    const page = await newService().searchViolations(
      { registryId: '110000506079', limit: 5 },
      createMockContext(),
    );

    expect(urls.map(endpointOf)).toEqual([
      'case_rest_services.get_case_info',
      'case_rest_services.get_qid',
    ]);
    expect(urls[0]!.searchParams.get('p_facility_id')).toBe('110000506079');
    expect(urls[0]!.searchParams.has('p_state')).toBe(false);
    expect(page.totalCount).toBe(31);
    expect(page.nextOffset).toBe(2);
  });

  it('combines p_facility_id with p_civil_criminal_indicator and returns 0 cleanly without get_qid', async () => {
    const urls = stubFetch(() => CASE_INFO_FACILITY_110000506079_CR);

    const page = await newService().searchViolations(
      { registryId: '110000506079', caseType: 'criminal', limit: 5 },
      createMockContext(),
    );

    expect(urls).toHaveLength(1);
    expect(urls[0]!.searchParams.get('p_facility_id')).toBe('110000506079');
    expect(urls[0]!.searchParams.get('p_civil_criminal_indicator')).toBe('CR');
    expect(page).toEqual({ items: [], totalCount: 0 });
  });
});

describe('issues #88 and #89: EchoService.searchFacilities accent folding and St./Saint rewrite', () => {
  it.each([
    ['NFC city Española', { states: ['NM'], city: 'Española' }, 'p_ct', 'Espa_ola'],
    ['NFD city Espan\u0303ola', { states: ['NM'], city: 'Espan\u0303ola' }, 'p_ct', 'Espa_ola'],
    ['county Doña Ana', { states: ['NM'], county: 'Doña Ana' }, 'p_co', 'Do_a Ana'],
    ['facilityName Bayamón', { states: ['PR'], facilityName: 'Bayamón' }, 'p_fn', 'Bayam_n'],
    ['short accented facilityName ÉA', { states: ['PR'], facilityName: 'ÉA' }, 'p_fn', '{_A}'],
    ['city St. Paul', { states: ['MN'], city: 'St. Paul' }, 'p_ct', 'ST%PAUL'],
    ['city St Paul', { states: ['MN'], city: 'St Paul' }, 'p_ct', 'ST%PAUL'],
    ['county St. Louis', { states: ['MO'], county: 'ST. LOUIS' }, 'p_co', 'ST%LOUIS'],
    ['accented city St. François', { states: ['MO'], city: 'St. François' }, 'p_ct', 'ST%FRAN_OIS'],
    ['city Stillwater untouched', { states: ['MN'], city: 'Stillwater' }, 'p_ct', 'Stillwater'],
    ['city Saint Paul untouched', { states: ['MN'], city: 'Saint Paul' }, 'p_ct', 'Saint Paul'],
  ])('sends %s as %s=%s and passes assertFiltersApplied', async (_label, params, key, expected) => {
    const urls = stubFetch(() => ({
      Results: {
        QueryID: 'q-accents',
        QueryRows: '0',
        QueryParameters: [
          { QP: 'output', QV: 'JSON' },
          { QP: 'p_st', QV: params.states[0] },
          { QP: key, QV: expected },
          { QP: 'responseset', QV: '25' },
        ],
      },
    }));

    const page = await newService().searchFacilities(params, createMockContext());
    expect(urls).toHaveLength(1);
    expect(urls[0]!.searchParams.get(key)).toBe(expected);
    expect(page.totalCount).toBe(0);
  });

  it('formatEchoPlaceParam returns bidirectional alternates and leaves non-saint words untouched', () => {
    expect(formatEchoPlaceParam('St. Paul')).toEqual({
      value: 'ST%PAUL',
      rewritten: true,
      alternate: 'Saint Paul',
    });
    expect(formatEchoPlaceParam('St Paul')).toEqual({
      value: 'ST%PAUL',
      rewritten: true,
      alternate: 'Saint Paul',
    });
    expect(formatEchoPlaceParam('Saint Paul')).toEqual({
      value: 'Saint Paul',
      rewritten: false,
      alternate: 'St. Paul',
    });
    expect(formatEchoPlaceParam('East St. Louis')).toEqual({
      value: 'EAST ST%LOUIS',
      rewritten: true,
      alternate: 'East Saint Louis',
    });
    expect(formatEchoPlaceParam('Stillwater')).toEqual({ value: 'Stillwater', rewritten: false });
    expect(formatEchoPlaceParam('Stanton')).toEqual({ value: 'Stanton', rewritten: false });
    expect(formatEchoPlaceParam('St.')).toEqual({ value: 'St.', rewritten: false });
    expect(formatEchoPlaceParam('Saint')).toEqual({ value: 'Saint', rewritten: false });
  });

  it('runs foldEchoAccents, formatEchoPlaceParam, and formatFacilityNameParam in linear CPU time', () => {
    expectLinearCpu(foldEchoAccents);
    expectLinearCpu(formatEchoPlaceParam);
    expectLinearCpu(formatFacilityNameParam);
  }, 0);
});
