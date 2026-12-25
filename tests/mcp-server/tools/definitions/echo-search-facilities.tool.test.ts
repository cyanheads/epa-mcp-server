/**
 * @fileoverview Tests for echoSearchFacilitiesTool.
 * @module tests/mcp-server/tools/definitions/echo-search-facilities.tool.test
 */

import { z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { createMockContext, getEnrichment, runToolContract } from '@cyanheads/mcp-ts-core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { echoSearchFacilitiesTool } from '@/mcp-server/tools/definitions/echo-search-facilities.tool.js';
import { describeLocationRendering, expectLinearCpu, textOf } from '../../../helpers.js';

const mockSearchFacilities = vi.fn();

vi.mock('@/services/echo/echo-service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/echo/echo-service.js')>()),
  getEchoService: () => ({
    searchFacilities: mockSearchFacilities,
    getFacility: vi.fn(),
    searchViolations: vi.fn(),
  }),
}));

const boeingFacility = {
  registryId: '110000350509',
  name: 'BOEING COMMERCIAL AIRPLANES',
  street: '3003 W CASINO RD',
  city: 'EVERETT',
  state: 'WA',
  zip: '98204',
  county: 'SNOHOMISH',
  fipsCode: '53061',
  latitude: 47.917,
  longitude: -122.248,
  complianceStatus: 'No Recent Activity',
  programs: { air: true, water: true, rcra: false, tri: true, sdwa: false },
  triFacilityIds: ['98204BNGCM3003W'],
  triReleasesTransfersInLbs: 48210,
  inspectionCount: 5,
  totalPenaltiesInDollars: 15000,
};

const noPrograms = { air: false, water: false, rcra: false, tri: false, sdwa: false };

const mockContext = () => createMockContext({ errors: echoSearchFacilitiesTool.errors });

/** Runs the handler on parsed `args`, returning its result and the call's enrichment. */
async function run(args: Record<string, unknown>) {
  const ctx = mockContext();
  const result = await echoSearchFacilitiesTool.handler(
    echoSearchFacilitiesTool.input.parse(args),
    ctx,
  );
  return { result, enrichment: getEnrichment(ctx), ctx };
}

describe('echoSearchFacilitiesTool', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSearchFacilities.mockResolvedValue({ items: [boeingFacility], totalCount: 1 });
  });

  it('returns facilities for valid state filter', async () => {
    mockSearchFacilities.mockResolvedValue({ items: [boeingFacility], totalCount: 412 });
    const { result, ctx } = await run({ state: ' WA ' });
    expect(mockSearchFacilities).toHaveBeenCalledWith(
      { states: ['WA'], limit: 25, offset: 0 },
      ctx,
    );
    expect(result).toEqual({ facilities: [boeingFacility], totalCount: 412 });
  });

  it('returns facilities for valid zip_code filter', async () => {
    const { result, ctx } = await run({ zip_code: '98204' });
    expect(mockSearchFacilities).toHaveBeenCalledWith(
      { zipCodes: ['98204'], limit: 25, offset: 0 },
      ctx,
    );
    expect(result.facilities).toEqual([boeingFacility]);
  });

  it('returns facilities for city+state filter', async () => {
    const { result, ctx } = await run({ city: 'EVERETT', state: 'WA' });
    expect(mockSearchFacilities).toHaveBeenCalledWith(
      { states: ['WA'], city: 'EVERETT', limit: 25, offset: 0 },
      ctx,
    );
    expect(result.facilities).toEqual([boeingFacility]);
  });

  it('regression #38: passes the one program and the violation and activity filters to the service', async () => {
    const { ctx } = await run({
      state: 'WA',
      programs: ['TRI'],
      has_violation: true,
      active_only: true,
    });
    expect(mockSearchFacilities).toHaveBeenCalledWith(
      {
        states: ['WA'],
        program: 'TRI',
        hasViolation: true,
        activeOnly: true,
        limit: 25,
        offset: 0,
      },
      ctx,
    );
  });

  it('regression #38: rejects more than one program at the schema', () => {
    // ECHO's p_med takes one media code; a list ran the search unfiltered.
    const parsed = echoSearchFacilitiesTool.input.safeParse({
      state: 'WA',
      programs: ['TRI', 'CAA'],
    });
    expect(parsed.success).toBe(false);
    expect(echoSearchFacilitiesTool.input.safeParse({ state: 'WA', programs: [] }).success).toBe(
      true,
    );
  });

  it('sends no program for an empty programs list', async () => {
    const { ctx } = await run({ state: 'WA', programs: [] });
    expect(mockSearchFacilities).toHaveBeenCalledWith(
      { states: ['WA'], limit: 25, offset: 0 },
      ctx,
    );
  });

  it('throws no_geographic_filter when no location provided', async () => {
    await expect(run({ active_only: true })).rejects.toMatchObject({
      data: { reason: 'no_geographic_filter' },
    });
  });

  it('throws no_geographic_filter when all location fields are blank strings', async () => {
    await expect(
      run({ state: '  ', city: '  ', zip_code: '  ', county_fips: ' ' }),
    ).rejects.toMatchObject({ data: { reason: 'no_geographic_filter' } });
    expect(mockSearchFacilities).not.toHaveBeenCalled();
  });

  it('returns facilities for a latitude+longitude+radius_miles proximity filter', async () => {
    const { result } = await run({ latitude: 47.917, longitude: -122.248, radius_miles: 10 });
    expect(result.facilities).toHaveLength(1);
    expect(mockSearchFacilities).toHaveBeenCalledWith(
      expect.objectContaining({ latitude: 47.917, longitude: -122.248, radiusMiles: 10 }),
      expect.anything(),
    );
  });

  it('accepts latitude/longitude of 0 (equator / prime meridian) as a complete triple', async () => {
    mockSearchFacilities.mockResolvedValue({ items: [], totalCount: 0 });
    await run({ latitude: 0, longitude: 0, radius_miles: 25 });
    // 0 is a valid coordinate — the triple is complete and forwarded, not dropped by a truthy guard.
    expect(mockSearchFacilities).toHaveBeenCalledWith(
      expect.objectContaining({ latitude: 0, longitude: 0, radiusMiles: 25 }),
      expect.anything(),
    );
  });

  it('throws incomplete_proximity when only latitude is provided', async () => {
    await expect(run({ latitude: 47.6 })).rejects.toMatchObject({
      data: { reason: 'incomplete_proximity' },
    });
  });

  it('throws incomplete_proximity when latitude+longitude are given without radius_miles', async () => {
    await expect(run({ latitude: 47.6, longitude: -122.3 })).rejects.toMatchObject({
      data: { reason: 'incomplete_proximity' },
    });
  });

  describe('regression #70: the empty-result message keeps its advice without restating filters', () => {
    it('says nothing matched', async () => {
      mockSearchFacilities.mockResolvedValue({ items: [], totalCount: 0 });
      const { result } = await run({
        zip_code: '98108',
        programs: ['SDWA'],
        active_only: true,
        has_violation: true,
      });
      expect(result).toEqual({
        facilities: [],
        totalCount: 0,
        message:
          'No facilities matched. Try broadening the geographic area or removing the name, NAICS, program, or violation filters.',
      });
    });

    it('names an offset past the end, keeping the matched total', async () => {
      mockSearchFacilities.mockResolvedValue({ items: [], totalCount: 147 });
      const { result, enrichment } = await run({ state: 'WA', offset: 150 });
      expect(result).toEqual({
        facilities: [],
        totalCount: 147,
        message:
          'offset 150 is past the last of the 147 matching facilities; call again with a smaller offset.',
      });
      expect(enrichment).not.toHaveProperty('nextOffset');
    });
  });

  describe('regression #61: name, county, FIPS, and NAICS filters', () => {
    it.each(['county_fips', 'naics', 'facility_name'] as const)(
      'checks a long %s in time linear in its length',
      (field) => {
        const schema = echoSearchFacilitiesTool.input.shape[field];
        expectLinearCpu((value) => schema.safeParse(value));
      },
    );

    it('sends county without its suffix, uppercased, alongside state', async () => {
      const { ctx } = await run({ state: 'wa', county: ' King County ' });
      expect(mockSearchFacilities).toHaveBeenCalledWith(
        { states: ['WA'], county: 'KING', limit: 25, offset: 0 },
        ctx,
      );
    });

    it('rejects county without state before any request', async () => {
      await expect(run({ county: 'KING', zip_code: '98108' })).rejects.toMatchObject({
        code: JsonRpcErrorCode.ValidationError,
        data: { reason: 'county_requires_state' },
      });
      expect(mockSearchFacilities).not.toHaveBeenCalled();
    });

    it('scopes a search with county_fips alone', async () => {
      const { ctx } = await run({ county_fips: ' 53033 ' });
      expect(mockSearchFacilities).toHaveBeenCalledWith(
        { countyFips: '53033', limit: 25, offset: 0 },
        ctx,
      );
    });

    it.each([
      ['facility_name', { facility_name: 'BOEING' }],
      ['naics', { naics: '3364' }],
    ])('still needs a geographic filter with %s alone', async (_field, args) => {
      await expect(run(args)).rejects.toMatchObject({ data: { reason: 'no_geographic_filter' } });
      expect(mockSearchFacilities).not.toHaveBeenCalled();
    });

    it('sends facility_name and naics trimmed', async () => {
      const { ctx } = await run({ state: 'WA', facility_name: ' BOEING PLANT ', naics: '3364' });
      expect(mockSearchFacilities).toHaveBeenCalledWith(
        { states: ['WA'], facilityName: 'BOEING PLANT', naics: '3364', limit: 25, offset: 0 },
        ctx,
      );
    });

    it('rejects a comma in facility_name at the schema, naming why', () => {
      const parsed = echoSearchFacilitiesTool.input.safeParse({
        state: 'WA',
        facility_name: 'BOEING,PACCAR',
      });
      expect(parsed.success).toBe(false);
      expect(parsed.error?.issues[0]?.message).toContain('list separator');
    });

    /** The advertised JSON Schema pattern of an input field. */
    const pattern = (field: string) => {
      const schema = z.toJSONSchema(echoSearchFacilitiesTool.input) as {
        properties: Record<string, { pattern?: string }>;
      };
      return new RegExp(schema.properties[field]!.pattern!);
    };

    it.each([
      ['county_fips', ['53033', ' 53033 ', ''], ['5303', '530330', '53O33', '53']],
      ['naics', ['33', '3364', '33641', '336411', ' 3364 ', ''], ['3', '3364111', '33-64', 'ab']],
    ])(
      '%s advertises a pattern that accepts each answered form and rejects the rest',
      (field, accepted, rejected) => {
        for (const value of accepted) {
          expect(pattern(field).test(value)).toBe(true);
          expect(echoSearchFacilitiesTool.input.safeParse({ [field]: value }).success).toBe(true);
        }
        for (const value of rejected) {
          expect(pattern(field).test(value)).toBe(false);
          expect(echoSearchFacilitiesTool.input.safeParse({ [field]: value }).success).toBe(false);
        }
      },
    );
  });

  describe('regression #56: state and ZIP formats', () => {
    it('normalizes a lowercase, padded state and searches a ZIP+4 by its first five digits', async () => {
      const { ctx } = await run({ state: ' wa ', zip_code: '98108-1234' });
      expect(mockSearchFacilities).toHaveBeenCalledWith(
        { states: ['WA'], zipCodes: ['98108'], limit: 25, offset: 0 },
        ctx,
      );
    });

    it('sends a 2-character code outside the USPS set to ECHO, which files offshore platforms under DM', async () => {
      const { ctx } = await run({ state: ' dm ' });
      expect(mockSearchFacilities).toHaveBeenCalledWith(
        { states: ['DM'], limit: 25, offset: 0 },
        ctx,
      );
      expect(echoSearchFacilitiesTool.errors?.map((e) => e.reason)).not.toContain('invalid_state');
    });

    it.each([{ state: 'Narnia' }, { zip_code: '9810' }])('rejects %o at the schema', (args) => {
      expect(echoSearchFacilitiesTool.input.safeParse(args).success).toBe(false);
    });

    // Through the framework's own argument parser, as a client's call arrives.
    it.each([
      [{ state: '', zip_code: '98108' }, 'zip_code=98108'],
      [{ state: '   ', zip_code: '98108' }, 'zip_code=98108'],
      [{ state: ' wa ' }, 'state=WA'],
      [{ state: 'WA' }, 'state=WA'],
      [{ state: 'WA', zip_code: '' }, 'state=WA'],
      [{ zip_code: '98108-1234' }, 'zip_code=98108'],
      [{ zip_code: '981081234' }, 'zip_code=98108'],
      [{ zip_code: ' 98108 ' }, 'zip_code=98108'],
      [{ zip_code: 98108 }, 'zip_code=98108'],
    ])('answers the single-value form %o as 0.8.0 does', async (args, effectiveQuery) => {
      const result = await runToolContract(echoSearchFacilitiesTool, args as never);
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toMatchObject({ effectiveQuery });
      expect(result.structuredContent).not.toHaveProperty('stateNotice');
    });

    it.each([{ state: 'WA OR' }, { state: 'Narnia' }, { state: 'W' }, { zip_code: '9810' }])(
      'rejects %o before any request, as 0.8.0 does',
      async (args) => {
        const result = await runToolContract(echoSearchFacilitiesTool, args);
        expect(result.isError).toBe(true);
        expect(mockSearchFacilities).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['Washington', ['WA'], 'state=WA', 'state "Washington" read as WA'],
      ['washington', ['WA'], 'state=WA', 'state "washington" read as WA'],
      [' Washington ', ['WA'], 'state=WA', 'state "Washington" read as WA'],
      ['New  York', ['NY'], 'state=NY', 'state "New York" read as NY'],
      ['Washington, D.C.', ['DC'], 'state=DC', 'state "Washington, D.C." read as DC'],
      [
        'Washington, D.C., Virginia',
        ['DC', 'VA'],
        'state=DC,VA',
        'state "Washington, D.C." read as DC; state "Virginia" read as VA',
      ],
      [
        'Maryland, Washington, D.C.',
        ['MD', 'DC'],
        'state=MD,DC',
        'state "Maryland" read as MD; state "Washington, D.C." read as DC',
      ],
      [
        'Washington, Oregon',
        ['WA', 'OR'],
        'state=WA,OR',
        'state "Washington" read as WA; state "Oregon" read as OR',
      ],
      [['Washington', 'WA'], ['WA'], 'state=WA', 'state "Washington" read as WA'],
      [['Washington', 'washington'], ['WA'], 'state=WA', 'state "Washington" read as WA'],
    ])(
      'maps full state input %j to %j and emits stateNotice on both surfaces',
      async (state, expectedStates, effectiveQuery, stateNotice) => {
        const result = await runToolContract(echoSearchFacilitiesTool, { state } as never);
        expect(result.isError).toBeFalsy();
        expect(mockSearchFacilities.mock.calls[0]![0]).toMatchObject({ states: expectedStates });
        expect(result.structuredContent).toMatchObject({ effectiveQuery, stateNotice });
        expect(textOf(result.content)).toContain(`> ${stateNotice}`);
      },
    );

    it('keeps stateNotice alongside limitNotice and continuation notice without clobbering', async () => {
      mockSearchFacilities.mockResolvedValueOnce({
        items: [boeingFacility],
        totalCount: 5000,
        nextOffset: 2500,
      });
      const result = await runToolContract(echoSearchFacilitiesTool, {
        state: ['Washington'],
        limit: 5000,
      });
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toMatchObject({
        effectiveQuery: 'state=WA',
        stateNotice: 'state "Washington" read as WA',
        limitNotice: expect.stringContaining('cap of 2500'),
        notice: expect.stringContaining('offset 2500'),
        nextOffset: 2500,
      });
      const text = textOf(result.content);
      expect(text).toContain('> state "Washington" read as WA');
      expect(text).toContain('cap of 2500');
      expect(text).toContain('offset 2500');
    });
  });

  describe('regression #73: state and ZIP lists', () => {
    const sent = () => mockSearchFacilities.mock.calls[0]![0] as Record<string, unknown>;

    it.each([
      ['an array', ['WA', 'OR']],
      ['a comma-joined string', 'WA,OR'],
      ['a JSON-stringified array', '["WA","OR"]'],
      ['a padded, mixed-case list with a repeat', ['wa', ' OR ', 'WA']],
    ])('sends state as %s once per code, and echoes state=WA,OR', async (_, state) => {
      const result = await runToolContract(echoSearchFacilitiesTool, { state } as never);
      expect(result.isError).toBeFalsy();
      expect(sent()).toMatchObject({ states: ['WA', 'OR'] });
      expect(result.structuredContent).toMatchObject({ effectiveQuery: 'state=WA,OR' });
      const text = (result.content as Array<{ text?: string }>).map((b) => b.text).join('\n');
      expect(text).toContain('`state=WA,OR`');
    });

    it('sends each ZIP+4 in a list as its first five digits', async () => {
      const result = await runToolContract(echoSearchFacilitiesTool, {
        zip_code: ['98108-1234', '98109'],
      } as never);
      expect(sent()).toMatchObject({ zipCodes: ['98108', '98109'] });
      expect(result.structuredContent).toMatchObject({ effectiveQuery: 'zip_code=98108,98109' });
    });

    it.each([
      ['a 101st state', { state: Array.from({ length: 101 }, (_, i) => `${i % 10}${i % 9}`) }],
      [
        'a 301st ZIP',
        { zip_code: Array.from({ length: 301 }, (_, i) => String(10000 + i)).join(',') },
      ],
    ])('rejects %s before any request', async (_, args) => {
      const result = await runToolContract(echoSearchFacilitiesTool, args as never);
      expect(result.isError).toBe(true);
      expect(mockSearchFacilities).not.toHaveBeenCalled();
    });

    it('reads an empty list as omitted, so the search still needs a geographic filter', async () => {
      await expect(run({ state: [], zip_code: [''] })).rejects.toMatchObject({
        data: { reason: 'no_geographic_filter' },
      });
      await expect(run({ state: [], county: 'CLARK' })).rejects.toMatchObject({
        data: { reason: 'county_requires_state' },
      });
      expect(mockSearchFacilities).not.toHaveBeenCalled();
    });

    it('sends county with every listed state, and a list alongside a proximity search', async () => {
      const { enrichment } = await run({ state: 'WA,NV', county: 'Clark County' });
      expect(sent()).toMatchObject({ states: ['WA', 'NV'], county: 'CLARK' });
      expect(enrichment.effectiveQuery).toBe('state=WA,NV; county begins with CLARK');

      mockSearchFacilities.mockClear();
      await run({
        zip_code: '98660,97217',
        latitude: 45.628,
        longitude: -122.674,
        radius_miles: 5,
      });
      expect(sent()).toMatchObject({
        zipCodes: ['98660', '97217'],
        latitude: 45.628,
        longitude: -122.674,
        radiusMiles: 5,
      });
    });

    it('advertises state and zip_code as arrays of the single-value forms', () => {
      const json = z.toJSONSchema(echoSearchFacilitiesTool.input, { io: 'input' }) as {
        properties: Record<string, { type?: string; maxItems?: number }>;
        required?: string[];
      };
      expect(json.properties.state).toMatchObject({ type: 'array', maxItems: 100 });
      expect(json.properties.zip_code).toMatchObject({ type: 'array', maxItems: 200 });
      expect(json.required ?? []).not.toContain('state');
      expect(json.required ?? []).not.toContain('zip_code');
    });
  });

  describe('regression #80: distanceMiles on proximity rows', () => {
    // ECHO's rows within 1 mile of 47.527, -122.318, in its alphabetical order.
    const kenyon = {
      registryId: '110008221904',
      name: '1ST KENYON DRUM',
      latitude: 47.53192,
      longitude: -122.33513,
      programs: noPrograms,
      triFacilityIds: [],
    };
    const fifthAve = {
      registryId: '110005387161',
      name: '5TH AVE S SITE',
      latitude: 47.529941,
      longitude: -122.328552,
      programs: noPrograms,
      triFacilityIds: [],
    };
    const noCoordinates = {
      registryId: '110000000001',
      name: 'NO COORDINATES',
      programs: noPrograms,
      triFacilityIds: [],
    };
    const near = { latitude: 47.527, longitude: -122.318, radius_miles: 1 };

    it("adds each row's great-circle miles to two decimals, keeping ECHO's order, on both surfaces", async () => {
      mockSearchFacilities.mockResolvedValue({ items: [kenyon, fifthAve], totalCount: 274 });
      const result = await runToolContract(echoSearchFacilitiesTool, near);
      const rows = (result.structuredContent as { facilities: Array<Record<string, unknown>> })
        .facilities;
      expect(rows.map((row) => [row.name, row.distanceMiles])).toEqual([
        ['1ST KENYON DRUM', 0.87],
        ['5TH AVE S SITE', 0.53],
      ]);
      const text = (result.content as Array<{ text?: string }>).map((b) => b.text).join('\n');
      const kenyonBlock = text.slice(text.indexOf('### 1ST KENYON DRUM'), text.indexOf('### 5TH'));
      expect(kenyonBlock).toContain('**Distance:** 0.87 mi');
      expect(text.slice(text.indexOf('### 5TH'))).toContain('**Distance:** 0.53 mi');
    });

    it('leaves a proximity row without coordinates without a distance', async () => {
      mockSearchFacilities.mockResolvedValue({ items: [noCoordinates, kenyon], totalCount: 2 });
      const { result } = await run(near);
      expect(result.facilities[0]).not.toHaveProperty('distanceMiles');
      expect(result.facilities[1]).toMatchObject({ distanceMiles: 0.87 });
    });

    it.each([
      { state: 'WA' },
      { zip_code: '98108' },
      { city: 'SEATTLE', state: 'WA' },
      { county: 'KING', state: 'WA' },
      { county_fips: '53033' },
    ])('adds no distance on the administrative search %o', async (args) => {
      mockSearchFacilities.mockResolvedValue({ items: [kenyon], totalCount: 1 });
      const result = await runToolContract(echoSearchFacilitiesTool, args);
      const [row] = (result.structuredContent as { facilities: Array<Record<string, unknown>> })
        .facilities;
      expect(row).not.toHaveProperty('distanceMiles');
      const text = (result.content as Array<{ text?: string }>).map((b) => b.text).join('\n');
      expect(text).not.toContain('**Distance:**');
    });
  });

  describe('regression #70: effectiveQuery echoes what was sent upstream', () => {
    it('states normalized values and how each text filter matched', async () => {
      const { enrichment } = await run({
        state: 'wa',
        county: 'King County',
        city: 'SEAT',
        facility_name: 'BOEING',
        naics: '3364',
        programs: ['CAA'],
        has_violation: true,
        active_only: true,
      });
      expect(enrichment.effectiveQuery).toBe(
        'state=WA; city begins with SEAT; county begins with KING; facility_name has words BOEING; naics begins with 3364; active_only=true; programs=CAA; has_violation=true',
      );
    });

    it('echoes on an empty result, a ZIP+4 as its five digits, and the proximity triple', async () => {
      mockSearchFacilities.mockResolvedValue({ items: [], totalCount: 0 });
      const zip = await run({ zip_code: '981081234', state: '' });
      expect(zip.enrichment.effectiveQuery).toBe('zip_code=98108');

      const near = await run({ latitude: 0, longitude: -122.3, radius_miles: 5 });
      expect(near.enrichment.effectiveQuery).toBe('latitude=0; longitude=-122.3; radius_miles=5');
    });

    it('echoes county_fips exactly', async () => {
      const { enrichment } = await run({ county_fips: '53033' });
      expect(enrichment.effectiveQuery).toBe('county_fips=53033');
    });
  });

  describe('regression #53: paging', () => {
    it('passes offset, and returns nextOffset with guidance naming it when more follow', async () => {
      mockSearchFacilities.mockResolvedValue({
        items: [boeingFacility],
        totalCount: 147,
        nextOffset: 51,
      });
      const { enrichment, ctx } = await run({ state: 'WA', facility_name: 'BOEING', offset: 50 });
      expect(mockSearchFacilities).toHaveBeenCalledWith(
        { states: ['WA'], facilityName: 'BOEING', limit: 25, offset: 50 },
        ctx,
      );
      expect(enrichment).toMatchObject({
        nextOffset: 51,
        notice: 'More records follow; call again with offset 51 to continue.',
      });
    });

    it('returns no nextOffset or notice on the last page', async () => {
      const { enrichment } = await run({ state: 'WA' });
      expect(enrichment).not.toHaveProperty('nextOffset');
      expect(enrichment).not.toHaveProperty('notice');
    });

    it('regression #78: serves a limit up to the 2,500 cap as asked, with no notice', async () => {
      const { enrichment } = await run({ state: 'WA', limit: 2500 });
      expect(mockSearchFacilities).toHaveBeenCalledWith(
        expect.objectContaining({ limit: 2500 }),
        expect.anything(),
      );
      expect(enrichment).not.toHaveProperty('limitNotice');
    });

    it('regression #78: clamps a limit above the cap to 2,500 with a notice, with no schema maximum above it', async () => {
      const { enrichment } = await run({ state: 'WA', limit: 2501 });
      expect(mockSearchFacilities).toHaveBeenCalledWith(
        expect.objectContaining({ limit: 2500 }),
        expect.anything(),
      );
      expect(enrichment.limitNotice).toBe(
        "limit 2501 is above this tool's cap of 2500, so at most 2500 records were returned.",
      );
      expect(echoSearchFacilitiesTool.input.safeParse({ state: 'WA', limit: 5001 }).success).toBe(
        true,
      );
      expect(echoSearchFacilitiesTool.input.safeParse({ state: 'WA', offset: -1 }).success).toBe(
        false,
      );
    });

    it('regression #78: never asks ECHO for more rows than its 5,000-row responseset maximum', async () => {
      await run({ state: 'WA', limit: Number.MAX_SAFE_INTEGER });
      const [params] = mockSearchFacilities.mock.calls[0]!;
      expect(params.limit).toBeLessThanOrEqual(5000);
    });

    it('regression #78: returns 25 facilities when limit is omitted', async () => {
      await run({ state: 'WA' });
      expect(mockSearchFacilities).toHaveBeenCalledWith(
        expect.objectContaining({ limit: 25 }),
        expect.anything(),
      );
    });

    it('carries the page, its continuation, and the echo on both surfaces', async () => {
      mockSearchFacilities.mockResolvedValue({
        items: [boeingFacility],
        totalCount: 147,
        nextOffset: 100,
      });
      const result = await runToolContract(echoSearchFacilitiesTool, {
        state: 'WA',
        facility_name: 'BOEING',
        offset: 99,
        limit: 1,
      });
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toEqual({
        facilities: [boeingFacility],
        totalCount: 147,
        effectiveQuery: 'state=WA; facility_name has words BOEING',
        nextOffset: 100,
        notice: 'More records follow; call again with offset 100 to continue.',
      });
      const text = (result.content as Array<{ text?: string }>).map((b) => b.text).join('\n');
      expect(text).toContain('**Next offset:** 100');
      expect(text).toContain('> More records follow; call again with offset 100 to continue.');
      expect(text).toContain('`state=WA; facility_name has words BOEING`');
      expect(text).toContain('**TRI Facility IDs:** 98204BNGCM3003W');
    });
  });

  it('formats results with registry IDs, programs, TRI IDs, and penalty data', () => {
    const output = {
      facilities: [{ ...boeingFacility, triFacilityIds: ['98106HCKTT2424S', '98106SLMNB2424S'] }],
      totalCount: 412,
    };
    const blocks = echoSearchFacilitiesTool.format!(output);
    expect(blocks).toHaveLength(1);
    const lines = (blocks[0] as { type: string; text: string }).text.split('\n');
    for (const line of [
      '## EPA Facility Search Results',
      '**Total Found:** 412 | **Returned:** 1',
      '### BOEING COMMERCIAL AIRPLANES',
      '**Registry ID:** 110000350509',
      '**Location:** 3003 W CASINO RD, EVERETT, WA, 98204',
      '**County:** SNOHOMISH (FIPS: 53061)',
      '**Coordinates:** 47.917, -122.248',
      '**Compliance Status:** No Recent Activity',
      '**Programs:** AIR, WATER, TRI',
      '**TRI Facility IDs:** 98106HCKTT2424S, 98106SLMNB2424S',
      '**TRI Releases+Transfers:** 48,210 lbs',
      '**Inspections:** 5',
      '**Total Penalties:** $15,000',
    ]) {
      expect(lines).toContain(line);
    }
  });

  it('renders a sub-0.001 TRI releases+transfers total at full precision', () => {
    const text = (
      echoSearchFacilitiesTool.format!({
        facilities: [{ ...boeingFacility, triReleasesTransfersInLbs: 0.00062 }],
        totalCount: 1,
      })[0] as { text: string }
    ).text;
    expect(text).toContain('**TRI Releases+Transfers:** 0.00062 lbs');
  });

  it('formats empty result with message', () => {
    const output = {
      facilities: [],
      totalCount: 0,
      message: 'No facilities matched.',
    };
    const blocks = echoSearchFacilitiesTool.format!(output);
    const lines = (blocks[0] as { type: string; text: string }).text.split('\n');
    expect(lines).toContain('**Total Found:** 0 | **Returned:** 0');
    expect(lines).toContain('> No facilities matched.');
  });

  describe('ID handoff wording', () => {
    const facilityShape = echoSearchFacilitiesTool.output.shape.facilities.element.shape;

    it('description sends Registry IDs to epa_echo_get_facility and TRI IDs to epa_tri_get_facility_releases', () => {
      expect(echoSearchFacilitiesTool.description).toContain(
        'Registry IDs returned here feed epa_echo_get_facility; TRI facility IDs feed epa_tri_get_facility_releases',
      );
    });

    it('registryId .describe() names only epa_echo_get_facility', () => {
      const text = facilityShape.registryId.description ?? '';
      expect(text).toContain('epa_echo_get_facility');
      expect(text).not.toContain('epa_tri_get_facility_releases');
    });

    it('regression #61: triReleasesTransfersInLbs takes the TRI facility ID from triFacilityIds, not another search', () => {
      const text = facilityShape.triReleasesTransfersInLbs.description ?? '';
      expect(text).toContain('triFacilityIds');
      expect(text).toContain('epa_tri_get_facility_releases');
      expect(text).not.toContain('epa_tri_search_releases');
    });

    it('regression #61: triFacilityIds claims no reporting-year order', () => {
      const text = facilityShape.triFacilityIds.description ?? '';
      expect(text).toContain('not reporting-year order');
      expect(text).not.toContain('most recent');
    });
  });

  it('formats sparse facility (minimal fields)', () => {
    const sparse = {
      facilities: [
        {
          registryId: 'SPARSE001',
          name: 'SPARSE FACILITY',
          programs: noPrograms,
          triFacilityIds: [],
        },
      ],
      totalCount: 1,
    };
    const blocks = echoSearchFacilitiesTool.format!(sparse);
    const text = (blocks[0] as { type: string; text: string }).text;
    // Absent fields render no lines at all — no Programs or TRI line when nothing is recorded.
    expect(text.slice(text.indexOf('### '))).toBe(
      '### SPARSE FACILITY\n**Registry ID:** SPARSE001',
    );
  });

  describeLocationRendering(
    (fields) =>
      (
        echoSearchFacilitiesTool.format!({
          facilities: [
            {
              registryId: 'COORD001',
              name: 'COORD FACILITY',
              programs: noPrograms,
              triFacilityIds: [],
              ...fields,
            },
          ],
          totalCount: 1,
        })[0] as { text: string }
      ).text,
  );

  describe('regression #87: facility_name, city, and county rejection and short-name passthrough', () => {
    it.each([
      ['facility_name wildcard %', { state: 'MN', facility_name: '%' }],
      ['facility_name wildcard _', { state: 'MN', facility_name: '_' }],
      ['facility_name punctuation ---', { state: 'MN', facility_name: '---' }],
      ['city wildcard %', { state: 'WY', city: '%' }],
      ['city wildcard alone', { city: '___' }],
      ['county wildcard %', { state: 'WY', county: '%' }],
      ['county suffix-stripped wildcard "% County"', { state: 'WY', county: '% County' }],
      ['county suffix-stripped punctuation "--- Parish"', { state: 'LA', county: '--- Parish' }],
      ['facility_name accent-only "É" (folds to wildcard _)', { state: 'MN', facility_name: 'É' }],
      ['city accent-only "É" (folds to wildcard _)', { state: 'WY', city: 'É' }],
      ['county suffix-stripped accent-only "É County"', { state: 'WY', county: 'É County' }],
    ])(
      'rejects %s with unmatchable_filter ValidationError before any request',
      async (_label, args) => {
        const result = await runToolContract(echoSearchFacilitiesTool, args);
        expect(result.isError).toBe(true);
        expect(result.structuredContent).toMatchObject({
          error: {
            code: JsonRpcErrorCode.ValidationError,
            data: { reason: 'unmatchable_filter', recovery: { hint: expect.any(String) } },
          },
        });
        expect(textOf(result.content)).toContain('unmatchable_filter');
        expect(mockSearchFacilities).not.toHaveBeenCalled();
      },
    );

    it.each([
      'Inc',
      'Inc.',
      'Co',
      'Co.',
      'Company',
      'Corp',
      'Corporation',
      'LLC',
      'Ltd',
      'Ltd.',
      'Incorporated',
      'and',
      '& Co',
      'Corp & Inc.',
      '  llc.  ',
    ])(
      'rejects stoplist-only facility_name %j with ignored_facility_name ValidationError before any request',
      async (facilityName) => {
        const result = await runToolContract(echoSearchFacilitiesTool, {
          state: 'MN',
          facility_name: facilityName,
        });
        expect(result.isError).toBe(true);
        expect(result.structuredContent).toMatchObject({
          error: {
            code: JsonRpcErrorCode.ValidationError,
            data: { reason: 'ignored_facility_name', recovery: { hint: expect.any(String) } },
          },
        });
        expect(textOf(result.content)).toContain('ignored_facility_name');
        expect(mockSearchFacilities).not.toHaveBeenCalled();
      },
    );

    it.each([
      '3M',
      'BP',
      'GE',
      'A',
      '1',
      'L.L.C.',
      'U.S.',
      'A&P',
      'J B',
      'GE.',
      'the',
      'Limited',
      'BP Products',
      'US Steel',
      '3M & Co',
      'Café',
    ])('passes valid facility_name %j unbraced to service and echoes it unbraced', async (name) => {
      const { enrichment } = await run({ state: 'MN', facility_name: ` ${name} ` });
      expect(mockSearchFacilities).toHaveBeenCalledWith(
        expect.objectContaining({ states: ['MN'], facilityName: name }),
        expect.anything(),
      );
      expect(enrichment.effectiveQuery).toBe(`state=MN; facility_name has words ${name}`);
    });

    it('continues to treat blank facility_name, city, and county as omitted', async () => {
      const { enrichment } = await run({
        state: 'MN',
        facility_name: '   ',
        city: '  ',
        county: '  ',
      });
      expect(mockSearchFacilities).toHaveBeenCalledWith(
        { states: ['MN'], limit: 25, offset: 0 },
        expect.anything(),
      );
      expect(enrichment.effectiveQuery).toBe('state=MN');
    });

    it('validates long facility_name, city, and county inputs in time linear in their length', async () => {
      // Schema + handler-level scans must stay linear on worst-case whitespace, punctuation, and stoplist runs.
      const ctx = mockContext();
      const rejectHandler = async (
        field: 'facility_name' | 'city' | 'county',
        value: string,
      ): Promise<unknown> => {
        try {
          await echoSearchFacilitiesTool.handler(
            echoSearchFacilitiesTool.input.parse({ state: 'MN', [field]: value }),
            ctx,
          );
        } catch (error) {
          return error;
        }
        throw new Error(`Expected ${field} to be rejected`);
      };

      expectLinearCpu((value) => {
        const parsed = echoSearchFacilitiesTool.input.safeParse({
          state: 'MN',
          facility_name: value,
        });
        return parsed.success;
      });

      const cpuMicrosPerCall = async (
        field: 'facility_name' | 'city' | 'county',
        value: string,
        calls: number,
      ): Promise<number> => {
        const start = process.threadCpuUsage();
        for (let i = 0; i < calls; i++) {
          await rejectHandler(field, value);
        }
        const used = process.threadCpuUsage(start);
        return (used.user + used.system) / calls;
      };

      const cases: ReadonlyArray<{
        label: string;
        field: 'facility_name' | 'city' | 'county';
        build: (size: number) => string;
        reason: string;
      }> = [
        {
          label: 'facility_name stoplist',
          field: 'facility_name',
          build: (size) => 'inc '.repeat(size / 4),
          reason: 'ignored_facility_name',
        },
        {
          label: 'city punctuation',
          field: 'city',
          build: (size) => '--- '.repeat(size / 4),
          reason: 'unmatchable_filter',
        },
        {
          label: 'county punctuation + suffix',
          field: 'county',
          build: (size) => `${'--- '.repeat(size / 4 - 2)} County`,
          reason: 'unmatchable_filter',
        },
      ];

      for (const { label, field, build, reason } of cases) {
        const err = await rejectHandler(field, build(5_000));
        expect(err, `${label} rejection`).toMatchObject({
          code: JsonRpcErrorCode.ValidationError,
          data: { reason },
        });
        const perCall: number[] = [];
        for (let size = 5_000; size <= 320_000; size *= 2) {
          const value = build(size);
          expect(await cpuMicrosPerCall(field, value, 1), `${label}, ${size} chars`).toBeLessThan(
            1_000 + size / 10,
          );
          const calls = Math.ceil(640_000 / size);
          const trials = [
            await cpuMicrosPerCall(field, value, calls),
            await cpuMicrosPerCall(field, value, calls),
            await cpuMicrosPerCall(field, value, calls),
          ];
          perCall.push(Math.min(...trials));
        }
        const ratio = perCall.at(-1)! / perCall[0]!;
        expect(ratio, `${label}: 64× input took ${ratio.toFixed(1)}× CPU time`).toBeLessThan(256);
      }
    }, 0);
  });

  describe('regression #97: sort_by, triOnSiteReleasesInLbs, and quartersInNoncompliance', () => {
    it.each(['total_penalties', 'tri_on_site_releases', 'quarters_in_noncompliance'] as const)(
      'forwards sort_by=%s to service and echoes it in effectiveQuery',
      async (sortBy) => {
        const { enrichment } = await run({ state: 'LA', naics: '325', sort_by: sortBy });
        expect(mockSearchFacilities).toHaveBeenCalledWith(
          expect.objectContaining({ states: ['LA'], naics: '325', sortBy }),
          expect.anything(),
        );
        expect(enrichment.effectiveQuery).toBe(
          `state=LA; naics begins with 325; sort_by=${sortBy}`,
        );
      },
    );

    it('omits sort_by from service call and effectiveQuery when unset, and rejects unknown values', async () => {
      const { enrichment } = await run({ state: 'LA' });
      expect(mockSearchFacilities.mock.calls[0]![0]).not.toHaveProperty('sortBy');
      expect(enrichment.effectiveQuery).toBe('state=LA');
      expect(
        echoSearchFacilitiesTool.input.safeParse({ state: 'LA', sort_by: 'name' }).success,
      ).toBe(false);
    });

    it('carries triOnSiteReleasesInLbs and quartersInNoncompliance (including 0) on both surfaces', async () => {
      const bayer = {
        ...boeingFacility,
        name: 'BAYER CROPSCIENCE LP - LULING SITE',
        quartersInNoncompliance: 0,
        triOnSiteReleasesInLbs: 17792814,
      };
      const zeroOnSite = {
        ...boeingFacility,
        registryId: '110000000002',
        name: 'ZERO ON SITE FACILITY',
        quartersInNoncompliance: 12,
        triOnSiteReleasesInLbs: 0,
      };
      mockSearchFacilities.mockResolvedValue({ items: [bayer, zeroOnSite], totalCount: 2 });

      const result = await runToolContract(echoSearchFacilitiesTool, {
        state: 'LA',
        sort_by: 'tri_on_site_releases',
      });
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toMatchObject({
        facilities: [
          expect.objectContaining({ quartersInNoncompliance: 0, triOnSiteReleasesInLbs: 17792814 }),
          expect.objectContaining({ quartersInNoncompliance: 12, triOnSiteReleasesInLbs: 0 }),
        ],
        effectiveQuery: 'state=LA; sort_by=tri_on_site_releases',
      });
      const text = textOf(result.content);
      expect(text).toContain('**TRI On-Site Releases:** 17,792,814 lbs');
      expect(text).toContain('**TRI On-Site Releases:** 0 lbs');
      expect(text).toContain('**Quarters in Noncompliance (3yr):** 0');
      expect(text).toContain('**Quarters in Noncompliance (3yr):** 12');
    });
  });

  describe('issue #89: St./Saint rewrite, bidirectional notice, and effectiveQuery', () => {
    it('rewrites St. Paul to ST%PAUL in effectiveQuery, emits Saint Paul notice, and joins with continuation without clobbering stateNotice/limitNotice', async () => {
      mockSearchFacilities.mockResolvedValueOnce({
        items: [boeingFacility],
        totalCount: 2709,
        nextOffset: 2500,
      });
      const result = await runToolContract(echoSearchFacilitiesTool, {
        state: 'Minnesota',
        city: 'St. Paul',
        limit: 5000,
      });
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toMatchObject({
        effectiveQuery: 'state=MN; city begins with ST%PAUL',
        stateNotice: 'state "Minnesota" read as MN',
        limitNotice: expect.stringContaining('cap of 2500'),
        nextOffset: 2500,
        notice: expect.stringContaining('Saint Paul'),
      });
      const structured = result.structuredContent as { notice?: string };
      expect(structured.notice).toContain('offset 2500');
      const text = textOf(result.content);
      expect(text).toContain('Saint Paul');
      expect(text).toContain('offset 2500');
    });

    it('keeps Saint Paul as typed and emits a notice naming St. Paul', async () => {
      const result = await runToolContract(echoSearchFacilitiesTool, {
        state: 'MN',
        city: 'Saint Paul',
      });
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toMatchObject({
        effectiveQuery: 'state=MN; city begins with Saint Paul',
        notice: expect.stringContaining('St. Paul'),
      });
    });

    it('leaves Stillwater untouched with no spelling notice', async () => {
      const result = await runToolContract(echoSearchFacilitiesTool, {
        state: 'MN',
        city: 'Stillwater',
      });
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toMatchObject({
        effectiveQuery: 'state=MN; city begins with Stillwater',
      });
      expect(result.structuredContent).not.toHaveProperty('notice');
    });

    it('rewrites county St. Louis to ST%LOUIS in effectiveQuery and emits Saint Louis notice', async () => {
      const result = await runToolContract(echoSearchFacilitiesTool, {
        state: 'MO',
        county: 'St. Louis',
      });
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toMatchObject({
        effectiveQuery: 'state=MO; county begins with ST%LOUIS',
        notice: expect.stringContaining('Saint Louis'),
      });
    });
  });
});
