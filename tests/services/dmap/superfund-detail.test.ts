/**
 * @fileoverview Superfund exact identity, sparse metadata, filters, and detail retrieval contracts.
 * @module tests/services/dmap/superfund-detail.test
 */

import { z } from '@cyanheads/mcp-ts-core';
import type { AppConfig } from '@cyanheads/mcp-ts-core/config';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import type { StorageService } from '@cyanheads/mcp-ts-core/storage';
import { createMockContext, runToolContract } from '@cyanheads/mcp-ts-core/testing';
import MarkdownIt from 'markdown-it';
import { afterEach, expect, it, vi } from 'vitest';
import { superfundSiteResource } from '@/mcp-server/resources/definitions/superfund-site.resource.js';
import { superfundGetSiteTool } from '@/mcp-server/tools/definitions/superfund-get-site.tool.js';
import { superfundSearchSitesTool } from '@/mcp-server/tools/definitions/superfund-search-sites.tool.js';
import { DmapService, initDmapService } from '@/services/dmap/dmap-service.js';
import { answerAfter, hang, textOf } from '../../helpers.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});
const rawSite = {
  site_id: '0200048',
  name: 'KERR GLASS',
  street_addr_txt: '1 MAIN',
  fips_code: '34011',
};
const site = { siteId: '0200048', name: 'KERR GLASS', street: '1 MAIN', fipsCode: '34011' };
const makeService = () => new DmapService({} as AppConfig, {} as StorageService);

it('characterizes exact leading-zero lookup and flat resource fields', async () => {
  const urls: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    urls.push(String(input));
    return Response.json(String(input).includes('envirofacts_contaminants') ? [] : [rawSite]);
  });
  initDmapService({} as AppConfig, {} as StorageService);
  expect(
    await superfundSiteResource.handler(
      { site_id: '0200048' },
      createMockContext({ errors: superfundSiteResource.errors }),
    ),
  ).toMatchObject(site);
  expect(urls.filter((url) => url.includes('envirofacts_site'))).toHaveLength(1);
  expect(
    urls
      .filter((url) => url.includes('envirofacts_site'))
      .every((url) => url.includes('/site_id/equals/0200048/1:1/json')),
  ).toBe(true);
});

it.each([
  ['listed', 'in', 'F,A'],
  ['not-listed', 'equals', 'N'],
  ['proposed', 'equals', 'P'],
  ['deleted', 'equals', 'D'],
  ['removed', 'equals', 'R'],
  ['withdrawn', 'equals', 'W'],
])('maps %s before the geographic result selection', async (nplStatus, operator, code) => {
  const urls: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    urls.push(decodeURIComponent(String(input)));
    return Response.json([]);
  });
  await makeService().searchSuperfund({ state: 'WA', nplStatus }, createMockContext());
  expect(urls[0]).toContain(`/npl_status_code/${operator}/${code}/`);
});

it('preserves source assessment and archive metadata while dropping unsupported cleanupStatus', async () => {
  detailFetch(
    [],
    [
      {
        ...rawSite,
        npl_status_code: 'A',
        npl_status_name: 'Site is Part of NPL Site',
        archived_ind: 'Y',
        epa_id: 'NJD123',
        federal_facility_ind: 'N',
        non_npl_status_name: 'Assessment',
        cleanup_status: 'Unsupported',
      },
    ],
  );
  expect((await makeService().getSuperfundSite('0200048', createMockContext())).site).toEqual({
    ...site,
    nplStatus: 'A',
    nplStatusName: 'Site is Part of NPL Site',
    archivedInd: 'Y',
    epaId: 'NJD123',
    federalFacilityInd: 'N',
    nonNplStatusName: 'Assessment',
  });
});

it('passes opt-in archived exclusion before administrative pagination', async () => {
  const urls: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    urls.push(String(input));
    return Response.json([]);
  });
  await makeService().searchSuperfund({ state: 'WA', excludeArchived: true }, createMockContext());
  expect(urls[0]).toContain('/archived_ind/equals/N/');
});

it('adds grouped contaminants and totals to the existing flat resource record', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
    Response.json(
      String(input).includes('envirofacts_contaminants')
        ? [
            {
              preferred_contaminant_name: 'ARSENIC',
              media_name: 'Sediment',
              operable_unit_num: '01',
              action_name: 'Record of Decision',
              type_code: 'RO',
              seq: 1,
            },
          ]
        : [rawSite],
    ),
  );
  initDmapService({} as AppConfig, {} as StorageService);
  expect(
    await superfundSiteResource.handler(
      { site_id: '0200048' },
      createMockContext({ errors: superfundSiteResource.errors }),
    ),
  ).toEqual({
    ...site,
    contaminants: [
      {
        name: 'ARSENIC',
        associations: [
          {
            medium: 'Sediment',
            action: 'Record of Decision',
            typeCode: 'RO',
            operableUnits: ['01'],
          },
        ],
      },
    ],
    contaminantsTotal: 1,
    associationsTotal: 1,
  });
});

/** Fake only external HTTP; apply DMAP's inclusive range to a supplied relation. */
function detailFetch(rows: unknown[], rawSites: unknown[] = [rawSite]) {
  const urls: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    urls.push(decodeURIComponent(url));
    if (url.includes('/sems.envirofacts_site/')) return Response.json(rawSites);
    if (!url.includes('/sems.envirofacts_contaminants/')) throw new Error('Unexpected route');
    const range = /\/(\d+):(\d+)\/json$/.exec(url)!;
    return Response.json(rows.slice(Number(range[1]) - 1, Number(range[2])));
  });
  initDmapService({} as AppConfig, {} as StorageService);
  return urls;
}

it.each([0, 1, 10_000, 10_001, 20_000])(
  'exhausts %s rows across 10,000-row sorted pages including exact page boundaries',
  async (count) => {
    const rows = Array.from({ length: count }, (_, index) => ({
      preferred_contaminant_name: 'ARSENIC',
      media_name: index < 10_000 ? 'Sediment' : 'Groundwater',
      operable_unit_num: String(index).padStart(5, '0'),
      action_name: 'Record of Decision',
      type_code: 'RO',
      seq: 1,
    }));
    const urls = detailFetch(rows);
    const result = await makeService().getSuperfundSite('0200048', createMockContext());
    expect(result.site).toEqual(site);
    expect(result.associationsTotal).toBe(count);
    expect(result.contaminants).toHaveLength(count === 0 ? 0 : 1);
    const pages = urls.filter((url) => url.includes('envirofacts_contaminants'));
    expect(pages).toHaveLength(Math.floor(count / 10_000) + 1);
    for (const [index, url] of pages.entries()) {
      expect(url).toContain('/fk_site_id/equals/0200048/');
      expect(url).toContain(
        `/sort/sems.envirofacts_contaminants.preferred_contaminant_name:asc,sems.envirofacts_contaminants.media_name:asc,sems.envirofacts_contaminants.operable_unit_num:asc,sems.envirofacts_contaminants.action_name:asc,sems.envirofacts_contaminants.type_code:asc,sems.envirofacts_contaminants.seq:asc/${index * 10_000 + 1}:${index * 10_000 + 10_000}/json`,
      );
    }
  },
);

it('omits sparse/null/blank association values, preserves leading-zero OUs, and sorts absent last', async () => {
  detailFetch([
    {},
    {
      preferred_contaminant_name: null,
      media_name: null,
      operable_unit_num: null,
      action_name: null,
      type_code: null,
    },
    { preferred_contaminant_name: '   ', media_name: '', operable_unit_num: '   ' },
    { preferred_contaminant_name: '', media_name: 'Water', operable_unit_num: '00' },
    { preferred_contaminant_name: null, type_code: 'RO' },
    { preferred_contaminant_name: 'ARSENIC', action_name: 'Removal' },
    {
      preferred_contaminant_name: 'ARSENIC',
      media_name: 'Soil',
      operable_unit_num: '10',
    },
    {
      preferred_contaminant_name: 'ARSENIC',
      media_name: 'Soil',
      operable_unit_num: '01',
    },
  ]);
  const result = await runToolContract(superfundGetSiteTool, { site_id: '0200048' });
  expect(result.isError).toBeFalsy();
  expect(result.structuredContent).toEqual({
    site,
    contaminants: [
      {
        name: 'ARSENIC',
        associations: [{ medium: 'Soil', operableUnits: ['01', '10'] }, { action: 'Removal' }],
      },
      {
        associations: [{ medium: 'Water', operableUnits: ['00'] }, { typeCode: 'RO' }, {}],
      },
    ],
    contaminantsTotal: 2,
    associationsTotal: 6,
  });
  const text = textOf(result.content);
  expect(text).not.toContain('undefined');
  expect(text).not.toContain('()');
  expect(text).toContain('- **ARSENIC**: Soil (OU 01, 10); Removal');
  expect(text).toContain('- Unnamed contaminant: Water (OU 00); RO; details not recorded');
});

it('renders every raw site and association field literally on both tool surfaces', async () => {
  const special = 'A *name* [x](https://example.com)\n- another';
  detailFetch(
    [
      {
        preferred_contaminant_name: special,
        media_name: 'Water',
        operable_unit_num: '01',
        action_name: 'Record of Decision',
        type_code: 'RO',
      },
    ],
    [
      {
        ...rawSite,
        npl_status_code: 'A',
        npl_status_name: special,
        non_npl_status_name: special,
        archived_ind: 'Y',
        federal_facility_ind: 'N',
        epa_id: 'EPA001',
        primary_latitude_decimal_val: '0',
        primary_longitude_decimal_val: '0',
      },
    ],
  );
  const result = await runToolContract(superfundGetSiteTool, { site_id: '0200048' });
  expect(result.isError).toBeFalsy();
  expect(result.structuredContent).toMatchObject({
    site: {
      ...site,
      nplStatus: 'A',
      nplStatusName: special,
      nonNplStatusName: special,
      archivedInd: 'Y',
      federalFacilityInd: 'N',
      epaId: 'EPA001',
      latitude: 0,
      longitude: 0,
    },
    contaminants: [
      {
        name: special,
        associations: [
          {
            medium: 'Water',
            action: 'Record of Decision',
            typeCode: 'RO',
            operableUnits: ['01'],
          },
        ],
      },
    ],
    contaminantsTotal: 1,
    associationsTotal: 1,
  });
  const tokens = new MarkdownIt().parse(textOf(result.content), {});
  const inline = tokens.flatMap((token) => token.children ?? []);
  expect(inline.some((token) => token.type === 'link_open')).toBe(false);
  const text = inline
    .filter((token) => token.type === 'text')
    .map((token) => token.content)
    .join('\n');
  for (const value of [
    '0200048',
    'KERR GLASS',
    '1 MAIN',
    '34011',
    special,
    'A',
    'Y',
    'N',
    'EPA001',
    '0, 0',
    'Water',
    '01',
    'Record of Decision',
    'RO',
  ])
    expect(text).toContain(value);
});

it('returns an existing site with no associations as success on both surfaces', async () => {
  detailFetch([]);
  const result = await runToolContract(superfundGetSiteTool, { site_id: '0200048' });
  expect(result.structuredContent).toEqual({
    site,
    contaminants: [],
    contaminantsTotal: 0,
    associationsTotal: 0,
  });
  expect(JSON.stringify(result.content)).toContain('No contaminant associations recorded');
});

/** Lower Duwamish Waterway as sems.envirofacts_site holds it (live 2026-11-15), trimmed. */
const duwamish = {
  site_id: '1002020',
  name: 'LOWER DUWAMISH WATERWAY',
  city_name: 'SEATTLE',
  fk_ref_state_code: 'WA',
  epa_id: 'WA0002329803',
};
const duwamishContaminants = [
  { preferred_contaminant_name: 'ARSENIC', media_name: 'Sediment', fk_site_id: '1002020' },
  { preferred_contaminant_name: 'PCBS', media_name: 'Sediment', fk_site_id: '1002020' },
];

/**
 * Fake DMAP for the two SEMS tables that answers by the URL's filter: a site row only for its own
 * site_id or epa_id (case-insensitive, as DMAP's `equals` is), contaminants only for their
 * fk_site_id. Unknown routes fail.
 */
function semsByFilter() {
  const urls: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = decodeURIComponent(String(input));
    urls.push(url);
    const filter = /\/(site_id|epa_id|fk_site_id)\/equals\/([^/]+)\//.exec(url);
    if (!filter) throw new Error(`Unexpected route ${url}`);
    const [, column, value] = filter;
    const rows = url.includes('/sems.envirofacts_contaminants/')
      ? duwamishContaminants
      : [duwamish];
    return Response.json(
      rows.filter(
        (row) => String(row[column as keyof typeof row]).toLowerCase() === value!.toLowerCase(),
      ),
    );
  });
  initDmapService({} as AppConfig, {} as StorageService);
  return urls;
}

const SITES = 'https://data.epa.gov/dmapservice/sems.envirofacts_site';

it.each([
  ['an EPA ID', 'WA0002329803', '/epa_id/equals/WA0002329803/1:1/json'],
  ['a lowercase EPA ID', 'wa0002329803', '/epa_id/equals/WA0002329803/1:1/json'],
  ['a mixed-case EPA ID', 'Wa0002329803', '/epa_id/equals/WA0002329803/1:1/json'],
  ['a padded EPA ID', ' WA0002329803 ', '/epa_id/equals/WA0002329803/1:1/json'],
  ['an EPA ID with end slashes', '/WA0002329803/ ', '/epa_id/equals/WA0002329803/1:1/json'],
  ['the site ID', '1002020', '/site_id/equals/1002020/1:1/json'],
])(
  'opens Lower Duwamish Waterway from %s on the tool, with contaminants read by its site ID',
  async (_, site_id, lookup) => {
    const urls = semsByFilter();
    const result = await runToolContract(superfundGetSiteTool, { site_id });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      site: {
        siteId: '1002020',
        name: 'LOWER DUWAMISH WATERWAY',
        city: 'SEATTLE',
        state: 'WA',
        epaId: 'WA0002329803',
      },
      contaminants: [
        { name: 'ARSENIC', associations: [{ medium: 'Sediment' }] },
        { name: 'PCBS', associations: [{ medium: 'Sediment' }] },
      ],
      contaminantsTotal: 2,
      associationsTotal: 2,
    });
    const text = textOf(result.content);
    expect(text).toContain('**Site ID:** 1002020');
    expect(text).toContain('**EPA ID:** WA0002329803');
    expect(text).toContain('PCBS');
    expect(urls[0]).toBe(`${SITES}${lookup}`);
    expect(urls.slice(1)).toHaveLength(1);
    expect(urls[1]).toContain('/sems.envirofacts_contaminants/fk_site_id/equals/1002020/');
  },
);

it.each(['WA0002329803', 'wa0002329803', '1002020'])(
  'opens Lower Duwamish Waterway from %s on the resource, with its contaminants',
  async (site_id) => {
    const urls = semsByFilter();
    expect(
      await superfundSiteResource.handler(
        { site_id },
        createMockContext({ errors: superfundSiteResource.errors }),
      ),
    ).toMatchObject({
      siteId: '1002020',
      epaId: 'WA0002329803',
      contaminants: [
        { name: 'ARSENIC', associations: [{ medium: 'Sediment' }] },
        { name: 'PCBS', associations: [{ medium: 'Sediment' }] },
      ],
      contaminantsTotal: 2,
      associationsTotal: 2,
    });
    expect(urls.at(-1)).toContain('/fk_site_id/equals/1002020/');
  },
);

const notFoundHint =
  'Pass a SEMS site ID (7 digits) or an EPA ID (2 letters and 10 letters or digits), or find the site with epa_superfund_search_sites by name or location, and retry.';

it('fails an EPA ID with no site as site_not_found on both surfaces, naming the EPA ID', async () => {
  const urls = semsByFilter();
  const result = await runToolContract(superfundGetSiteTool, { site_id: 'wad000000000' });
  expect(result.isError).toBe(true);
  expect(result.structuredContent).toMatchObject({
    error: {
      code: JsonRpcErrorCode.NotFound,
      message: expect.stringContaining('EPA ID "WAD000000000"'),
      data: { reason: 'site_not_found', epaId: 'WAD000000000', recovery: { hint: notFoundHint } },
    },
  });
  const text = textOf(result.content);
  expect(text).toContain('site_not_found');
  expect(text).toContain(notFoundHint);
  expect(urls).toEqual([`${SITES}/epa_id/equals/WAD000000000/1:1/json`]);
  await expect(
    superfundSiteResource.handler(
      { site_id: 'WAD000000000' },
      createMockContext({ errors: superfundSiteResource.errors }),
    ),
  ).rejects.toMatchObject({ code: JsonRpcErrorCode.NotFound, data: { reason: 'site_not_found' } });
});

it('names the EPA ID in the get tool, resource, and site_not_found recovery', () => {
  expect(superfundGetSiteTool.input.shape.site_id.description).toContain('EPA ID');
  expect(superfundSiteResource.params!.shape.site_id.description).toContain('EPA ID');
  for (const errors of [superfundGetSiteTool.errors, superfundSiteResource.errors]) {
    expect(errors?.find((e) => e.reason === 'site_not_found')?.recovery).toBe(notFoundHint);
  }
});

it('reports missing site and recovery on both surfaces without querying contaminants', async () => {
  const urls = detailFetch([], []);
  const result = await runToolContract(superfundGetSiteTool, { site_id: 'MISSING' });
  const hint = notFoundHint;
  expect(result.isError).toBe(true);
  expect(result.structuredContent).toMatchObject({
    error: {
      code: JsonRpcErrorCode.NotFound,
      data: { reason: 'site_not_found', siteId: 'MISSING', recovery: { hint } },
    },
  });
  expect(JSON.stringify(result.content)).toContain(hint);
  expect(JSON.stringify(result.content)).toContain('site_not_found');
  expect(urls).toHaveLength(1);
  await expect(
    superfundSiteResource.handler(
      { site_id: 'MISSING' },
      createMockContext({ errors: superfundSiteResource.errors }),
    ),
  ).rejects.toMatchObject({ code: JsonRpcErrorCode.NotFound, data: { reason: 'site_not_found' } });
});

it.each([
  ['a name', 'MISSING'],
  ['a 7-digit ID with no site', '9999999'],
  ['13 characters', 'WA00023298031'],
  ['11 characters', 'WA000232980'],
  ['a digit in the first two places', 'W10002329803'],
])(
  'looks up a value of neither form (%s) as a site ID and fails site_not_found on both surfaces',
  async (_, site_id) => {
    const urls = detailFetch([], []);
    const result = await runToolContract(superfundGetSiteTool, { site_id });
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      error: { code: JsonRpcErrorCode.NotFound, data: { reason: 'site_not_found' } },
    });
    expect(JSON.stringify(result.content)).toContain('site_not_found');
    expect(urls).toEqual([
      `https://data.epa.gov/dmapservice/sems.envirofacts_site/site_id/equals/${site_id}/1:1/json`,
    ]);
    await expect(
      superfundSiteResource.handler(
        { site_id },
        createMockContext({ errors: superfundSiteResource.errors }),
      ),
    ).rejects.toMatchObject({
      code: JsonRpcErrorCode.NotFound,
      data: { reason: 'site_not_found' },
    });
  },
);

it.each(['', '   '])('rejects blank new detail ID %j before any request', async (site_id) => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch');
  const result = await runToolContract(superfundGetSiteTool, { site_id });
  expect(result.isError).toBe(true);
  expect(result.structuredContent).toMatchObject({
    error: { code: JsonRpcErrorCode.InvalidParams },
  });
  expect(JSON.stringify(result.content)).toContain('site_id');
  expect(fetchSpy).not.toHaveBeenCalled();
});

const siteIdHint = 'Pass one SEMS site ID exactly as epa_superfund_search_sites returns it.';

it.each([
  [
    'a site_id with a character DMAP cannot match',
    'A.B',
    'unmatchable_filter',
    'Remove it and retry.',
  ],
  ['a site_id past the request line', 'A'.repeat(5000), 'filter_too_long', 'too long'],
])(
  'rejects %s with its declared reason and recovery on both surfaces, before any request',
  async (_, site_id, reason, message) => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    initDmapService({} as AppConfig, {} as StorageService);

    const result = await runToolContract(superfundGetSiteTool, { site_id });

    expect(result.structuredContent).toMatchObject({
      error: {
        code: JsonRpcErrorCode.ValidationError,
        message: expect.stringContaining(message),
        data: { reason, recovery: { hint: siteIdHint } },
      },
    });
    const text = JSON.stringify(result.content);
    expect(text).toContain(siteIdHint);
    expect(text).toContain(reason);
    expect(fetchSpy).not.toHaveBeenCalled();
  },
);

it.each([403, 429, 500])(
  'propagates contaminant HTTP %s after the site resolves, with real retries',
  async (status) => {
    vi.useFakeTimers();
    const urls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      urls.push(url);
      return url.includes('envirofacts_contaminants')
        ? new Response('Upstream failure', { status })
        : Response.json([rawSite]);
    });
    initDmapService({} as AppConfig, {} as StorageService);
    const pending = runToolContract(superfundGetSiteTool, { site_id: '0200048' });
    await vi.runAllTimersAsync();
    const result = await pending;
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      error: {
        code:
          status === 403
            ? JsonRpcErrorCode.Forbidden
            : status === 429
              ? JsonRpcErrorCode.RateLimited
              : JsonRpcErrorCode.ServiceUnavailable,
        data: { status },
      },
    });
    expect(JSON.stringify(result.content)).toContain(`HTTP ${status}`);
    expect(urls.filter((url) => url.includes('envirofacts_site'))).toHaveLength(1);
    expect(urls.filter((url) => url.includes('envirofacts_contaminants'))).toHaveLength(
      status === 403 ? 1 : 4,
    );
  },
);

it('rejects malformed contaminant schema once after fully reading the body', async () => {
  const urls = detailFetch([{ preferred_contaminant_name: 123 }]);
  const result = await runToolContract(superfundGetSiteTool, { site_id: '0200048' });
  expect(result.isError).toBe(true);
  expect(result.structuredContent).toMatchObject({
    error: { code: JsonRpcErrorCode.SerializationError },
  });
  expect(urls).toHaveLength(2);
});

it('shares the site request deadline with every later contaminant page', async () => {
  vi.useFakeTimers();
  const urls: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    const url = String(input);
    urls.push(url);
    return url.includes('envirofacts_site')
      ? answerAfter(30_000, init?.signal, () => Response.json([rawSite]))
      : hang(init?.signal);
  });
  initDmapService({} as AppConfig, {} as StorageService);
  const pending = runToolContract(superfundGetSiteTool, { site_id: '0200048' });
  await vi.advanceTimersByTimeAsync(50_000);
  const result = await pending;
  expect(result.structuredContent).toMatchObject({
    error: { code: JsonRpcErrorCode.Timeout, data: { reason: 'retry_deadline_exceeded' } },
  });
  expect(JSON.stringify(result.content)).toContain(
    'Superfund site and contaminant lookup within 50 seconds',
  );
  expect(urls).toHaveLength(2);
  expect(vi.getTimerCount()).toBe(0);
});

it('propagates cancellation during a later page without partial results or further requests', async () => {
  const controller = new AbortController();
  let contaminants = 0;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (String(input).includes('envirofacts_site')) return Response.json([rawSite]);
    contaminants++;
    if (contaminants === 1)
      return Response.json(
        Array.from({ length: 10_000 }, () => ({ preferred_contaminant_name: 'ARSENIC' })),
      );
    controller.abort();
    init!.signal!.throwIfAborted();
    throw new Error('Cancellation should have propagated');
  });
  initDmapService({} as AppConfig, {} as StorageService);
  const result = await runToolContract(
    superfundGetSiteTool,
    { site_id: '0200048' },
    { context: { signal: controller.signal } },
  );
  expect(result.isError).toBe(true);
  expect(result.structuredContent).toMatchObject({
    error: { code: JsonRpcErrorCode.RequestCancelled },
  });
  expect(JSON.stringify(result.content)).toMatch(/cancel|abort/i);
  expect(contaminants).toBe(2);
});

it.each([false, true])(
  'wires archive exclusion %s with combined proximity and NPL filters before every page',
  async (exclude_archived) => {
    const urls = detailFetch([]);
    const result = await runToolContract(superfundSearchSitesTool, {
      state: 'WA',
      city: 'Seattle',
      zip_code: '98101',
      latitude: 47.6,
      longitude: -122.3,
      radius_miles: 1,
      npl_status: 'listed',
      exclude_archived,
    });
    expect(result.isError).toBeFalsy();
    for (const url of urls) {
      expect(url).toContain('/npl_status_code/in/F,A/');
      expect(url).toContain('/fk_ref_state_code/equals/WA/');
      expect(url).toContain('/city_name/contains/Seattle/');
      expect(url).toContain('/zip_code/beginsWith/98101/');
      expect(url.includes('/archived_ind/equals/N/')).toBe(exclude_archived);
    }
  },
);

it('preserves all seven observed source NPL names and sparse archive metadata in search output', async () => {
  const statuses = [
    ['F', 'Currently on the Final NPL'],
    ['A', 'Site is Part of NPL Site'],
    ['P', 'Proposed for NPL'],
    ['D', 'Deleted from the Final NPL'],
    ['R', 'Removed from Proposed NPL'],
    ['W', 'Withdrawn from the Final NPL'],
    ['N', 'Not on the NPL'],
  ];
  detailFetch(
    [],
    statuses.map(([code, name], index) => ({
      ...rawSite,
      site_id: String(index),
      npl_status_code: code,
      npl_status_name: name,
      archived_ind: index % 2 ? 'Y' : 'N',
      non_npl_status_name: null,
      federal_facility_ind: null,
      epa_id: null,
    })),
  );
  const result = await runToolContract(superfundSearchSitesTool, { state: 'WA' });
  expect(result.isError).toBeFalsy();
  expect(result.structuredContent).toEqual({
    sites: statuses.map(([nplStatus, nplStatusName], index) => ({
      ...site,
      siteId: String(index),
      nplStatus,
      nplStatusName,
      archivedInd: index % 2 ? 'Y' : 'N',
    })),
    effectiveQuery: 'state=WA',
  });
  const text = textOf(result.content);
  for (const [, name] of statuses) expect(text).toContain(name);
  expect(text).not.toContain('Cleanup');
});

it('retries a later contaminant page without duplicating the earlier page', async () => {
  vi.useFakeTimers();
  let secondPageAttempts = 0;
  const urls: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    urls.push(url);
    if (url.includes('envirofacts_site')) return Response.json([rawSite]);
    if (url.endsWith('/1:10000/json'))
      return Response.json(
        Array.from({ length: 10_000 }, (_, i) => ({
          preferred_contaminant_name: 'ARSENIC',
          operable_unit_num: String(i).padStart(5, '0'),
        })),
      );
    secondPageAttempts++;
    return secondPageAttempts === 1
      ? new Response('Retry later', { status: 500 })
      : Response.json([{ preferred_contaminant_name: 'VANADIUM' }]);
  });
  const pending = makeService().getSuperfundSite('0200048', createMockContext());
  await vi.runAllTimersAsync();
  const result = await pending;
  expect(result.associationsTotal).toBe(10_001);
  expect(result.contaminants).toHaveLength(2);
  expect(result.contaminants[1]).toEqual({ name: 'VANADIUM', associations: [{}] });
  expect(secondPageAttempts).toBe(2);
  expect(urls).toHaveLength(4);
});

it('fails malformed JSON once as a SerializationError through the real fetch/retry path', async () => {
  vi.useFakeTimers();
  let attempts = 0;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    if (String(input).includes('envirofacts_site')) return Response.json([rawSite]);
    attempts++;
    return new Response('{ broken');
  });
  initDmapService({} as AppConfig, {} as StorageService);
  const pending = runToolContract(superfundGetSiteTool, { site_id: '0200048' });
  await vi.runAllTimersAsync();
  const result = await pending;
  expect(result.isError).toBe(true);
  expect(result.structuredContent).toMatchObject({
    error: {
      code: JsonRpcErrorCode.SerializationError,
      message: expect.stringContaining('EPA DMAP returned a response that is not JSON'),
    },
  });
  expect(JSON.stringify(result.content)).toContain('EPA DMAP returned a response that is not JSON');
  expect(attempts).toBe(1);
});

it('groups, deduplicates 5-tuples, sorts deterministically, and formats compactly in one 10,000-row page', async () => {
  const capturedRows = [
    // Unsorted order + duplicate 5-tuple (Americium-241 Soil OU 32 with seq 80 and seq 106 from live 0403485)
    {
      preferred_contaminant_name: 'Americium-241',
      media_name: 'Soil',
      operable_unit_num: '32',
      action_name: 'Record of Decision',
      type_code: 'RO',
      seq: 80,
    },
    {
      preferred_contaminant_name: 'Americium-241',
      media_name: 'Soil',
      operable_unit_num: '32',
      action_name: 'Record of Decision',
      type_code: 'RO',
      seq: 106,
    },
    // 1,1-DICHLOROETHENE live rows from 0403485 (7 rows, 4 associations, 4 OUs in Groundwater)
    {
      preferred_contaminant_name: '1,1-DICHLOROETHENE',
      media_name: 'Soil',
      operable_unit_num: '01',
      action_name: 'Record of Decision',
      type_code: 'RO',
      seq: 1,
    },
    {
      preferred_contaminant_name: '1,1-DICHLOROETHENE',
      media_name: 'Groundwater',
      operable_unit_num: '59',
      action_name: 'Record of Decision',
      type_code: 'RO',
      seq: 109,
    },
    {
      preferred_contaminant_name: '1,1-DICHLOROETHENE',
      media_name: 'Groundwater',
      operable_unit_num: '27',
      action_name: 'Record of Decision',
      type_code: 'RO',
      seq: 20,
    },
    {
      preferred_contaminant_name: '1,1-DICHLOROETHENE',
      media_name: 'Groundwater',
      operable_unit_num: '32',
      action_name: 'Record of Decision',
      type_code: 'RO',
      seq: 92,
    },
    {
      preferred_contaminant_name: '1,1-DICHLOROETHENE',
      media_name: 'Groundwater',
      operable_unit_num: '31',
      action_name: 'Record of Decision',
      type_code: 'RO',
      seq: 125,
    },
    {
      preferred_contaminant_name: '1,1-DICHLOROETHENE',
      media_name: 'Buildings/Structures',
      operable_unit_num: '01',
      action_name: 'Record of Decision',
      type_code: 'RO',
      seq: 1,
    },
    {
      preferred_contaminant_name: '1,1-DICHLOROETHENE',
      media_name: 'Sludge',
      operable_unit_num: '01',
      action_name: 'Record of Decision',
      type_code: 'RO',
      seq: 1,
    },
    // Multi-action + brackets from live 1002655
    {
      preferred_contaminant_name: 'BENZO[A]ANTHRACENE',
      media_name: 'Sediment',
      operable_unit_num: '01',
      action_name: 'Record of Decision',
      type_code: 'RO',
      seq: 1,
    },
    {
      preferred_contaminant_name: 'BENZO[A]ANTHRACENE',
      media_name: 'Sediment',
      operable_unit_num: '01',
      action_name: 'Explanation of Significant Differences',
      type_code: 'EH',
      seq: 1,
    },
  ];
  const urls = detailFetch(capturedRows);
  const result = await runToolContract(superfundGetSiteTool, { site_id: '0200048' });
  expect(result.isError).toBeFalsy();
  const contaminantUrls = urls.filter((u) => u.includes('envirofacts_contaminants'));
  expect(contaminantUrls).toHaveLength(1);
  expect(contaminantUrls[0]).toContain('/1:10000/json');

  expect(result.structuredContent).toEqual({
    site,
    contaminants: [
      {
        name: '1,1-DICHLOROETHENE',
        associations: [
          {
            medium: 'Buildings/Structures',
            action: 'Record of Decision',
            typeCode: 'RO',
            operableUnits: ['01'],
          },
          {
            medium: 'Groundwater',
            action: 'Record of Decision',
            typeCode: 'RO',
            operableUnits: ['27', '31', '32', '59'],
          },
          {
            medium: 'Sludge',
            action: 'Record of Decision',
            typeCode: 'RO',
            operableUnits: ['01'],
          },
          {
            medium: 'Soil',
            action: 'Record of Decision',
            typeCode: 'RO',
            operableUnits: ['01'],
          },
        ],
      },
      {
        name: 'Americium-241',
        associations: [
          {
            medium: 'Soil',
            action: 'Record of Decision',
            typeCode: 'RO',
            operableUnits: ['32'],
          },
        ],
      },
      {
        name: 'BENZO[A]ANTHRACENE',
        associations: [
          {
            medium: 'Sediment',
            action: 'Explanation of Significant Differences',
            typeCode: 'EH',
            operableUnits: ['01'],
          },
          {
            medium: 'Sediment',
            action: 'Record of Decision',
            typeCode: 'RO',
            operableUnits: ['01'],
          },
        ],
      },
    ],
    contaminantsTotal: 3,
    associationsTotal: 10,
  });

  const text = textOf(result.content);
  expect(text).toContain('## Contaminants (3; 10 associations)');
  expect(text).toContain(
    '- **1,1-DICHLOROETHENE**: Buildings/Structures (Record of Decision (RO); OU 01); Groundwater (Record of Decision (RO); OU 27, 31, 32, 59); Sludge (Record of Decision (RO); OU 01); Soil (Record of Decision (RO); OU 01)',
  );
  expect(text).toContain('Explanation of Significant Differences (EH); OU 01');
  const tokens = new MarkdownIt().parse(text, {});
  const inline = tokens.flatMap((t) => t.children ?? []);
  expect(inline.some((t) => t.type === 'link_open' || t.type === 'html_inline')).toBe(false);
  expect(
    inline
      .filter((t) => t.type === 'text')
      .map((t) => t.content)
      .join('\n'),
  ).toContain('BENZO[A]ANTHRACENE');
});

it('pages grouped contaminants on epa_superfund_get_site across default, continuation, full, and past-end slices', async () => {
  // 35 distinct chemicals, chemical 00 has 6 OUs (40 total distinct associations)
  const rows = [
    ...Array.from({ length: 6 }, (_, i) => ({
      preferred_contaminant_name: 'CHEM-00',
      media_name: 'Groundwater',
      action_name: 'Record of Decision',
      type_code: 'RO',
      operable_unit_num: String(i + 1).padStart(2, '0'),
    })),
    ...Array.from({ length: 34 }, (_, i) => ({
      preferred_contaminant_name: `CHEM-${String(i + 1).padStart(2, '0')}`,
      media_name: 'Soil',
      action_name: 'Record of Decision',
      type_code: 'RO',
      operable_unit_num: '01',
    })),
  ];

  // Default page (25 of 35)
  detailFetch(rows);
  const page1 = await runToolContract(superfundGetSiteTool, { site_id: '0200048' });
  expect(page1.isError).toBeFalsy();
  expect(page1.structuredContent).toMatchObject({
    contaminantsTotal: 35,
    associationsTotal: 40,
    contaminantsNextOffset: 25,
    truncated: true,
  });
  expect((page1.structuredContent as { contaminants: unknown[] }).contaminants).toHaveLength(25);
  const page1Text = textOf(page1.content);
  expect(page1Text).toContain('## Contaminants (1–25 of 35; 40 associations)');
  expect(page1Text).toContain('**Next offset:** 25 (pass as contaminants_offset)');
  expect(page1Text).toContain('Truncated');

  // Second / final page (10 of 35)
  detailFetch(rows);
  const page2 = await runToolContract(superfundGetSiteTool, {
    site_id: '0200048',
    contaminants_offset: 25,
  });
  expect(page2.isError).toBeFalsy();
  const sc2 = page2.structuredContent as Record<string, unknown>;
  expect(sc2.contaminantsTotal).toBe(35);
  expect(sc2.associationsTotal).toBe(40);
  expect(sc2.contaminantsNextOffset).toBeUndefined();
  expect(sc2.truncated).toBeUndefined();
  expect(sc2.contaminants).toHaveLength(10);
  expect(textOf(page2.content)).toContain('## Contaminants (26–35 of 35; 40 associations)');

  // Uncapped larger limit returns all 35 in one call
  detailFetch(rows);
  const full = await runToolContract(superfundGetSiteTool, {
    site_id: '0200048',
    contaminants_limit: 200,
  });
  expect(full.isError).toBeFalsy();
  const scFull = full.structuredContent as Record<string, unknown>;
  expect(scFull.contaminants).toHaveLength(35);
  expect(scFull.contaminantsTotal).toBe(35);
  expect(scFull.associationsTotal).toBe(40);
  expect(scFull.contaminantsNextOffset).toBeUndefined();
  expect(scFull.truncated).toBeUndefined();
  expect(textOf(full.content)).toContain('## Contaminants (35; 40 associations)');

  // Offset past end
  detailFetch(rows);
  const pastEnd = await runToolContract(superfundGetSiteTool, {
    site_id: '0200048',
    contaminants_offset: 100,
  });
  expect(pastEnd.isError).toBeFalsy();
  const scPast = pastEnd.structuredContent as Record<string, unknown>;
  expect(scPast.contaminants).toEqual([]);
  expect(scPast.contaminantsTotal).toBe(35);
  expect(scPast.associationsTotal).toBe(40);
  expect(scPast.contaminantsNextOffset).toBeUndefined();
  expect(scPast.truncated).toBeUndefined();
  expect(textOf(pastEnd.content)).toContain(
    '## Contaminants (none on this page of 35; 40 associations)',
  );
});

it('paginates >10,000 contaminant rows in 10,000-row sorted chunks without duplicates or drops', async () => {
  const rows = Array.from({ length: 10_005 }, (_, i) => ({
    preferred_contaminant_name: `CHEM-${String(Math.floor(i / 2)).padStart(5, '0')}`,
    media_name: i % 2 === 0 ? 'Groundwater' : 'Soil',
    operable_unit_num: '01',
    action_name: 'Record of Decision',
    type_code: 'RO',
    seq: i + 1,
  }));
  const urls = detailFetch(rows);
  const result = await makeService().getSuperfundSite('0200048', createMockContext());
  const pages = urls.filter((u) => u.includes('envirofacts_contaminants'));
  expect(pages).toHaveLength(2);
  expect(pages[0]).toContain('/1:10000/json');
  expect(pages[1]).toContain('/10001:20000/json');
  expect(result.associationsTotal).toBe(10_005);
  expect(result.contaminants).toHaveLength(5_003);
});

it.each(['true', 'false'])(
  'keeps contaminants_limit uncapped when EPA_CLAMP_LIMITS=%s',
  async (mode) => {
    vi.resetModules();
    vi.stubEnv('EPA_CLAMP_LIMITS', mode);
    const { superfundGetSiteTool: freshTool } = await import(
      '@/mcp-server/tools/definitions/superfund-get-site.tool.js'
    );
    const schema = freshTool.input.shape.contaminants_limit;
    expect(schema.parse(undefined)).toBe(25);
    expect(schema.parse(1_000_000)).toBe(1_000_000);
    expect(schema.safeParse(0).success).toBe(false);
    const json = z.toJSONSchema(schema, { io: 'input' }) as Record<string, unknown>;
    expect(json.maximum ?? Number.MAX_SAFE_INTEGER).toBe(Number.MAX_SAFE_INTEGER);
  },
);

it.each([
  ['contaminants_limit 0', { site_id: '0200048', contaminants_limit: 0 }],
  ['negative contaminants_offset', { site_id: '0200048', contaminants_offset: -1 }],
])('rejects %s before any upstream request', async (_, args) => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch');
  const result = await runToolContract(superfundGetSiteTool, args);
  expect(result.isError).toBe(true);
  expect(result.structuredContent).toMatchObject({
    error: { code: JsonRpcErrorCode.InvalidParams },
  });
  expect(fetchSpy).not.toHaveBeenCalled();
});
