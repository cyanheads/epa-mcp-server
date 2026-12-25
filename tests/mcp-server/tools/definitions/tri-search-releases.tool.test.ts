/**
 * @fileoverview Tests for triSearchReleasesTool.
 * @module tests/mcp-server/tools/definitions/tri-search-releases.tool.test
 */

import type { AppConfig } from '@cyanheads/mcp-ts-core/config';
import { JsonRpcErrorCode, validationError } from '@cyanheads/mcp-ts-core/errors';
import type { StorageService } from '@cyanheads/mcp-ts-core/storage';
import { createMockContext, getEnrichment, runToolContract } from '@cyanheads/mcp-ts-core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { triSearchReleasesTool } from '@/mcp-server/tools/definitions/tri-search-releases.tool.js';
import { invalidPostalStateError } from '@/mcp-server/tools/input-formats.js';
import { DmapService } from '@/services/dmap/dmap-service.js';
import { expectInvalidState, expectValidationRejection, textOf } from '../../../helpers.js';

const mockSearchTriReleases = vi.fn();

/** When set, getDmapService() returns this real service instead of the stub. */
const liveService: { current: DmapService | undefined } = { current: undefined };

vi.mock('@/services/dmap/dmap-service.js', async (importActual) => ({
  ...(await importActual<typeof import('@/services/dmap/dmap-service.js')>()),
  getDmapService: () =>
    liveService.current ?? {
      searchTriReleases: mockSearchTriReleases,
      getTriReleases: vi.fn(),
      searchSuperfund: vi.fn(),
      searchWaterSystems: vi.fn(),
    },
}));

const waRelease = {
  facilityId: 'WA0001234',
  facilityName: 'TEST FACILITY',
  chemicalName: 'BENZENE',
  reportingYear: 2022,
  oneTimeReleaseInLbs: 580,
};

describe('triSearchReleasesTool', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns releases for valid state', async () => {
    mockSearchTriReleases.mockResolvedValue({ items: [waRelease] });
    const ctx = createMockContext({ errors: triSearchReleasesTool.errors });
    const input = triSearchReleasesTool.input.parse({ state: 'WA' });
    const result = await triSearchReleasesTool.handler(input, ctx);
    expect(result).toEqual({ releases: [waRelease], state: 'WA' });
  });

  it('uppercases state before calling service', async () => {
    mockSearchTriReleases.mockResolvedValue({ items: [waRelease] });
    const ctx = createMockContext({ errors: triSearchReleasesTool.errors });
    const input = triSearchReleasesTool.input.parse({ state: 'wa' });
    await triSearchReleasesTool.handler(input, ctx);
    expect(mockSearchTriReleases).toHaveBeenCalledWith(
      { state: 'WA', offset: 0, limit: 25, includeReleaseBreakdown: false },
      expect.anything(),
    );
  });

  it('accepts a padded lowercase state and searches its code', async () => {
    mockSearchTriReleases.mockResolvedValue({ items: [waRelease] });
    const call = await runToolContract(triSearchReleasesTool, { state: ' wa ' });
    expect(call.isError).toBeFalsy();
    expect(mockSearchTriReleases.mock.calls[0]![0]).toMatchObject({ state: 'WA' });
    expect(call.structuredContent).toMatchObject({ state: 'WA' });
    expect(call.structuredContent).not.toHaveProperty('stateNotice');
    const text = textOf(call.content);
    expect(text).toContain('## TRI Releases — WA');
  });

  it.each(['Narnia', 'W'])('rejects state %j at the schema, before any request', async (state) => {
    const call = await runToolContract(triSearchReleasesTool, { state });
    expect(call.structuredContent).toMatchObject({
      error: { code: JsonRpcErrorCode.InvalidParams },
    });
    const text = textOf(call.content);
    expect(text).toContain('2-letter USPS code');
    expect(mockSearchTriReleases).not.toHaveBeenCalled();
  });

  it.each([
    ['Washington', 'WA', 'state "Washington" read as WA'],
    ['washington', 'WA', 'state "washington" read as WA'],
    [' Washington ', 'WA', 'state "Washington" read as WA'],
    ['New  York', 'NY', 'state "New York" read as NY'],
    ['Washington, D.C.', 'DC', 'state "Washington, D.C." read as DC'],
  ])(
    'maps full state name %j to %s and emits stateNotice on both surfaces',
    async (state, code, stateNotice) => {
      mockSearchTriReleases.mockResolvedValue({ items: [waRelease] });
      const call = await runToolContract(triSearchReleasesTool, { state });
      expect(call.isError).toBeFalsy();
      expect(mockSearchTriReleases.mock.calls[0]![0]).toMatchObject({ state: code });
      expect(call.structuredContent).toMatchObject({
        state: code,
        effectiveQuery: `state=${code}; year=all, newest first`,
        stateNotice,
      });
      const text = textOf(call.content);
      expect(text).toContain(`## TRI Releases — ${code}`);
      expect(text).toContain(`> ${stateNotice}`);
    },
  );

  it('keeps stateNotice alongside limitNotice, guidance, and service notice without clobbering', async () => {
    mockSearchTriReleases.mockImplementation(async (_params, ctx) => {
      ctx.enrich.notice('Punctuated filter reached read limit.');
      return { items: [waRelease], nextOffset: 699 };
    });
    const call = await runToolContract(triSearchReleasesTool, {
      state: 'Washington',
      limit: 5000,
    });
    expect(call.isError).toBeFalsy();
    expect(call.structuredContent).toMatchObject({
      state: 'WA',
      stateNotice: 'state "Washington" read as WA',
      limitNotice: expect.stringContaining('cap of 699'),
      guidance: expect.stringContaining('offset 699'),
      notice: 'Punctuated filter reached read limit.',
    });
    const text = textOf(call.content);
    expect(text).toContain('> state "Washington" read as WA');
    expect(text).toContain('cap of 699');
    expect(text).toContain('offset 699');
    expect(text).toContain('Punctuated filter reached read limit.');
  });

  it('rejects an unknown state code as invalid_state with its recovery, before any request', async () => {
    expectInvalidState(
      await runToolContract(triSearchReleasesTool, { state: 'zz' }),
      invalidPostalStateError.recovery,
    );
    expect(mockSearchTriReleases).not.toHaveBeenCalled();
  });

  it.each(['01', '06', '10', 'NN', 'nn', 'Navajo Nation'])(
    'regression #91: rejects tribal/region state %s as invalid_state before any request and without stateNotice',
    async (state) => {
      const call = await runToolContract(triSearchReleasesTool, { state });
      expect(call.isError).toBe(true);
      const structured = call.structuredContent as {
        stateNotice?: string;
        error?: { code?: number; data?: { reason?: string; recovery?: { hint?: string } } };
      };
      expect(structured.stateNotice).toBeUndefined();
      expect(structured.error?.code).toBe(JsonRpcErrorCode.ValidationError);
      expect(structured.error?.data?.reason).toBe('invalid_state');
      const hint = structured.error?.data?.recovery?.hint ?? '';
      if (state.toLowerCase() === 'nn' || state.toLowerCase() === 'navajo nation') {
        expect(hint).toContain('AZ, NM, or UT');
      } else {
        expect(hint).toContain('2-letter USPS');
      }
      expect(textOf(call.content)).toContain(hint);
      expect(mockSearchTriReleases).not.toHaveBeenCalled();
    },
  );

  it('passes county and year filters to service', async () => {
    mockSearchTriReleases.mockResolvedValue({ items: [waRelease] });
    const ctx = createMockContext({ errors: triSearchReleasesTool.errors });
    const input = triSearchReleasesTool.input.parse({
      state: 'WA',
      county: 'KING',
      year: 2022,
    });
    await triSearchReleasesTool.handler(input, ctx);
    expect(mockSearchTriReleases).toHaveBeenCalledWith(
      {
        state: 'WA',
        county: 'KING',
        year: 2022,
        offset: 0,
        limit: 25,
        includeReleaseBreakdown: false,
      },
      expect.anything(),
    );
  });

  it.each([
    ['KING', 'KING'],
    ['king', 'king'],
    ['King County', 'King'],
    ['  king county  ', 'king'],
    ['DuPage County', 'DuPage'],
    ['Calcasieu Parish', 'Calcasieu'],
    ['Fairbanks North Star Borough', 'Fairbanks North Star'],
    ['Grays Harbor', 'Grays Harbor'],
  ])('strips county suffix %j preserving casing as %j', async (county, expected) => {
    mockSearchTriReleases.mockResolvedValue({ items: [waRelease] });
    const ctx = createMockContext({ errors: triSearchReleasesTool.errors });
    const input = triSearchReleasesTool.input.parse({ state: 'WA', county });
    await triSearchReleasesTool.handler(input, ctx);
    expect(mockSearchTriReleases).toHaveBeenCalledWith(
      expect.objectContaining({ county: expected }),
      expect.anything(),
    );
  });

  it('omits the county filter when county is blank', async () => {
    mockSearchTriReleases.mockResolvedValue({ items: [waRelease] });
    const ctx = createMockContext({ errors: triSearchReleasesTool.errors });
    const input = triSearchReleasesTool.input.parse({ state: 'WA', county: '   ' });
    await triSearchReleasesTool.handler(input, ctx);
    expect(mockSearchTriReleases.mock.calls[0]![0]).not.toHaveProperty('county');
  });

  it('names the normalized county in the echo, not in the no-results message', async () => {
    mockSearchTriReleases.mockResolvedValue({ items: [] });
    const ctx = createMockContext({ errors: triSearchReleasesTool.errors });
    const input = triSearchReleasesTool.input.parse({
      state: 'WA',
      county: 'Nowhere County',
      year: 2023,
    });
    const result = await triSearchReleasesTool.handler(input, ctx);
    expect(result.releases).toEqual([]);
    expect(getEnrichment(ctx).effectiveQuery).toContain('county contains NOWHERE;');
    expect(result.message).toMatch(/^No TRI releases found\. /);
    expect(result.message).not.toMatch(/county county/i);
  });

  it('passes chemical_name filter trimmed', async () => {
    mockSearchTriReleases.mockResolvedValue({ items: [waRelease] });
    const ctx = createMockContext({ errors: triSearchReleasesTool.errors });
    const input = triSearchReleasesTool.input.parse({ state: 'WA', chemical_name: '  BENZENE  ' });
    await triSearchReleasesTool.handler(input, ctx);
    expect(mockSearchTriReleases).toHaveBeenCalledWith(
      expect.objectContaining({ chemicalName: 'BENZENE' }),
      expect.anything(),
    );
  });

  it('returns message when no releases found', async () => {
    mockSearchTriReleases.mockResolvedValue({ items: [] });
    const ctx = createMockContext({ errors: triSearchReleasesTool.errors });
    const input = triSearchReleasesTool.input.parse({ state: 'WY', year: 2010 });
    const result = await triSearchReleasesTool.handler(input, ctx);
    expect(result.releases).toEqual([]);
    expect(result.message).toMatch(
      /^No TRI releases found\. Reports for a year are due the following July 1; omit year for the newest available\./,
    );
    expect(result.message).toContain('try year 2009');
  });

  it('formats output with chemical name, facility ID, and release amounts', () => {
    const output = { releases: [waRelease], state: 'WA' };
    const blocks = triSearchReleasesTool.format!(output);
    expect(blocks).toEqual([
      {
        type: 'text',
        text: [
          '## TRI Releases — WA',
          '**Records:** 1',
          '',
          '### BENZENE — TEST FACILITY (WA0001234) (2022)',
          '**One-Time Release:** 580 lbs',
        ].join('\n'),
      },
    ]);
  });

  it('formats empty result with message', () => {
    const output = { releases: [], state: 'WY', message: 'No TRI releases found in WY.' };
    const blocks = triSearchReleasesTool.format!(output);
    const text = (blocks[0] as { type: string; text: string }).text;
    expect(text).toBe(
      ['## TRI Releases — WY', '**Records:** 0', '', '> No TRI releases found in WY.'].join('\n'),
    );
  });

  it('formats sparse release (only required fields)', () => {
    const sparse = {
      releases: [{ facilityId: 'TX9999', chemicalName: 'TOLUENE', reportingYear: 2021 }],
      state: 'TX',
    };
    const blocks = triSearchReleasesTool.format!(sparse);
    const text = (blocks[0] as { type: string; text: string }).text;
    // No facility name: the heading carries the bare ID, and no county or quantity line follows.
    expect(text).toBe(
      ['## TRI Releases — TX', '**Records:** 1', '', '### TOLUENE — TX9999 (2021)'].join('\n'),
    );
  });

  describe('per-medium breakdown', () => {
    const fullBreakdown = {
      facilityId: '98134YNGCR3231U',
      facilityName: 'FULL BREAKDOWN PLANT',
      chemicalName: 'Toluene',
      reportingYear: 2022,
      oneTimeReleaseInLbs: 0,
      releasesToAirInLbs: 15000,
      releasesToWaterInLbs: 200,
      releasesToLandInLbs: 3400,
      releasesToUndergroundInjectionInLbs: 90000,
    };
    const airOnly = {
      facilityId: '9867WSNRWD1981S',
      facilityName: 'SPARSE PLANT',
      chemicalName: 'Chromium',
      reportingYear: 2022,
      releasesToAirInLbs: 4,
    };

    it('describes the one-time quantity and the per-medium fields', () => {
      const item = triSearchReleasesTool.output.shape.releases.element.shape;
      expect(item.oneTimeReleaseInLbs.description).toContain('one-time release quantity');
      expect(item.oneTimeReleaseInLbs.description).toContain('never added to them');
      expect(item.releasesToAirInLbs.description).toContain('air');
      expect(item.releasesToUndergroundInjectionInLbs.description).toContain('injection');
      expect(triSearchReleasesTool.description).toContain(
        'air, water, land, and underground-injection',
      );
      expect(triSearchReleasesTool.description).not.toMatch(/and release quantity/);
    });

    it('states that omitting year returns the newest reporting years first', () => {
      expect(triSearchReleasesTool.input.shape.year.description).toContain(
        'newest reporting year first',
      );
      expect(triSearchReleasesTool.description).toContain('without year');
      expect(triSearchReleasesTool.description).toContain('newest first');
      expect(triSearchReleasesTool.description).not.toContain('for a given reporting year');
    });

    it('makes the breakdown opt-in from the same upstream row', () => {
      const flag = triSearchReleasesTool.input.shape.include_release_breakdown;
      expect(flag.parse(undefined)).toBe(false);
      expect(flag.description).toContain('same upstream row');
      expect(flag.description).not.toContain('20 seconds');
      expect(triSearchReleasesTool.description).toContain('include_release_breakdown');
      const record = triSearchReleasesTool.output.shape.releases.element;
      expect(record.description).toContain('include_release_breakdown');
    });

    it.each([
      [{}, false],
      [{ include_release_breakdown: false }, false],
      [{ include_release_breakdown: true }, true],
    ])('passes %j to the service as includeReleaseBreakdown=%s', async (flag, expected) => {
      mockSearchTriReleases.mockResolvedValue({ items: [waRelease] });
      const ctx = createMockContext({ errors: triSearchReleasesTool.errors });
      const input = triSearchReleasesTool.input.parse({ state: 'WA', ...flag });
      await triSearchReleasesTool.handler(input, ctx);
      expect(mockSearchTriReleases.mock.calls[0]![0]).toMatchObject({
        includeReleaseBreakdown: expected,
      });
    });

    it('carries the media on both structuredContent and content', async () => {
      mockSearchTriReleases.mockResolvedValue({ items: [fullBreakdown, airOnly], nextOffset: 2 });
      const call = await runToolContract(triSearchReleasesTool, {
        state: 'WA',
        year: 2022,
        limit: 2,
        include_release_breakdown: true,
      });
      expect(call.isError).toBeFalsy();
      const structured = call.structuredContent as {
        releases: Array<Record<string, unknown>>;
        truncated?: boolean;
        shown?: number;
        cap?: number;
      };
      expect(structured.releases).toEqual([fullBreakdown, airOnly]);
      expect(structured).toMatchObject({ truncated: true, shown: 2, cap: 2 });
      const text = textOf(call.content);
      expect(text).toContain('**Air Releases:** 15,000 lbs');
      expect(text).toContain('**Water Releases:** 200 lbs');
      expect(text).toContain('**Land Releases:** 3,400 lbs');
      expect(text).toContain('**Underground Injection:** 90,000 lbs');
      expect(text).toContain('**One-Time Release:** 0 lbs');
      expect(text).toContain('**Air Releases:** 4 lbs');
    });

    it('formats a record with no breakdown without any medium line', () => {
      const text = (
        triSearchReleasesTool.format!({
          releases: [{ facilityId: 'OR0001', chemicalName: 'Zinc', reportingYear: 2022 }],
          state: 'OR',
        })[0] as { text: string }
      ).text;
      expect(text).not.toMatch(/Air Releases|Water Releases|Land Releases|Underground Injection/);
      expect(text).not.toContain('One-Time Release');
    });

    it('renders sub-0.001 quantities and medium sums at full precision', () => {
      const text = (
        triSearchReleasesTool.format!({
          releases: [
            {
              facilityId: '96020CLLNS500MA',
              chemicalName: 'Dioxin and dioxin-like compounds',
              reportingYear: 2022,
              oneTimeReleaseInLbs: 0.00062,
              // AIR STACK 0.000894 + AIR FUG 0.000014, as the breakdown rollup sums them.
              releasesToAirInLbs: 0.000894 + 0.000014,
              releasesToWaterInLbs: 0.0000001,
              releasesToLandInLbs: 0.0005809,
              releasesToUndergroundInjectionInLbs: 1234567.891,
            },
          ],
          state: 'WA',
        })[0] as { text: string }
      ).text;
      expect(text).toContain('**One-Time Release:** 0.00062 lbs');
      expect(text).toContain('**Air Releases:** 0.000908 lbs');
      expect(text).toContain('**Water Releases:** 0.0000001 lbs');
      expect(text).toContain('**Land Releases:** 0.0005809 lbs');
      expect(text).toContain('**Underground Injection:** 1,234,567.891 lbs');
    });

    it('carries a gram-reported record as pounds with its reportedUnit on both surfaces', async () => {
      const dioxin = {
        facilityId: '96020CLLNS500MA',
        facilityName: 'COLLINS PINE CO',
        chemicalName: 'Dioxin and dioxin-like compounds',
        reportingYear: 2022,
        reportedUnit: 'grams' as const,
        oneTimeReleaseInLbs: 0.0044092452437,
      };
      mockSearchTriReleases.mockResolvedValue({ items: [dioxin, waRelease] });
      const call = await runToolContract(triSearchReleasesTool, { state: 'CA', year: 2022 });
      expect(call.isError).toBeFalsy();
      const structured = call.structuredContent as { releases: Array<Record<string, unknown>> };
      expect(structured.releases).toEqual([dioxin, waRelease]);
      const text = textOf(call.content);
      expect(text).toContain(
        '**Reported Unit:** grams — any quantities shown are converted to pounds (1 lb = 453.59237 g)',
      );
      expect(text).toContain('**One-Time Release:** 0.0044092452437 lbs');
      expect(text.match(/Reported Unit/g)).toHaveLength(1);
      const item = triSearchReleasesTool.output.shape.releases.element.shape;
      expect(item.reportedUnit.description).toMatch(/dioxin/i);
      expect(triSearchReleasesTool.description).toMatch(/grams/);
    });

    it('formats a gram-reported record with no quantities without promising any', () => {
      const text = (
        triSearchReleasesTool.format!({
          releases: [
            {
              facilityId: '98421STMPS',
              facilityName: 'WA DIOXIN REPORTER',
              countyName: 'PIERCE',
              chemicalName: 'Dioxin and dioxin-like compounds',
              reportingYear: 2022,
              reportedUnit: 'grams',
            },
          ],
          state: 'WA',
        })[0] as { text: string }
      ).text;
      expect(text).toContain(
        '**Reported Unit:** grams — any quantities shown are converted to pounds (1 lb = 453.59237 g)',
      );
      expect(text).toContain('**County:** PIERCE');
      expect(text).not.toMatch(/below|lbs/);
    });

    it('formats a sparse record with only the media it has', () => {
      const text = (
        triSearchReleasesTool.format!({ releases: [airOnly], state: 'WA' })[0] as { text: string }
      ).text;
      expect(text).toContain('**Air Releases:** 4 lbs');
      expect(text).not.toMatch(/Water Releases|Land Releases|Underground Injection/);
    });
  });

  describe('result envelope below the limit', () => {
    it('returns records without truncation fields when fewer than limit come back', async () => {
      mockSearchTriReleases.mockResolvedValue({ items: [waRelease] });
      const call = await runToolContract(triSearchReleasesTool, { state: 'WA', limit: 5 });
      expect(call.isError).toBeFalsy();
      expect(mockSearchTriReleases.mock.calls[0]![0]).toMatchObject({
        includeReleaseBreakdown: false,
      });
      const structured = call.structuredContent as Record<string, unknown>;
      expect(structured.releases).toEqual([waRelease]);
      expect(structured).not.toHaveProperty('truncated');
      expect(structured).not.toHaveProperty('shown');
      const text = textOf(call.content);
      expect(text).toContain('**Records:** 1');
      expect(text).not.toMatch(/truncated/i);
    });

    it('returns the no-results message, not an error, for a county with no facilities', async () => {
      mockSearchTriReleases.mockResolvedValue({ items: [] });
      const call = await runToolContract(triSearchReleasesTool, {
        state: 'WA',
        county: 'Nowhere County',
        year: 2022,
      });
      expect(call.isError).toBeFalsy();
      const structured = call.structuredContent as {
        releases: unknown[];
        message?: string;
        effectiveQuery?: string;
      };
      expect(structured.releases).toEqual([]);
      expect(structured.message).toContain('Remove county to search the whole state.');
      expect(structured.effectiveQuery).toBe('state=WA; county contains NOWHERE; year=2022');
      const text = textOf(call.content);
      expect(text).toContain('Remove county to search the whole state.');
      expect(text).toContain('Query: `state=WA; county contains NOWHERE; year=2022`');
    });
  });

  describe('text filter bounds', () => {
    /** The longest TRI chemical name (tri.tri_chem_info, live 2026-10-16), 542 characters. */
    const longestChemical =
      '2-Propenoic acid, butyl ester, telomer with 2-[[(heptadecafluorooctyl)sulfonyl]methylamino]ethyl 2-propenoate, 2-[methyl[(nonafluorobutyl)sulfonyl]amino]ethyl 2-propenoate, α-(2-methyl-1-oxo-2-propenyl)-ω-hydroxypoly(oxy-1,4-butanediyl), α-(2-methyl-1-oxo-2-propenyl)-ω-[(2-methyl-1-oxo-2-propenyl)oxy]poly(oxy-1,4-butanediyl), 2-[methyl[(pentadecafluoroheptyl)sulfonyl]amino]ethyl 2-propenoate, 2-[methyl[(tridecafluorohexyl)sulfonyl]amino]ethyl 2-propenoate, 2-[methyl[(undecafluoropentyl)sulfonyl]amino]ethyl 2-propenoate and 1-octanethiol';

    it("accepts text up to DMAP's 4,094-byte request line and rejects longer text", () => {
      const parse = (args: Record<string, unknown>) =>
        triSearchReleasesTool.input.safeParse({ state: 'TX', ...args }).success;
      expect(longestChemical).toHaveLength(542);
      expect(parse({ chemical_name: longestChemical })).toBe(true);
      expect(parse({ chemical_name: 'x'.repeat(4094) })).toBe(true);
      expect(parse({ chemical_name: 'x'.repeat(4095) })).toBe(false);
      expect(parse({ county: 'PRINCE OF WALES-OUTER KETCHIKAN' })).toBe(true);
      expect(parse({ county: 'x'.repeat(4094) })).toBe(true);
      expect(parse({ county: 'x'.repeat(4095) })).toBe(false);
    });

    it('documents accent/quote/dash folding on chemical_name and place-variant folding on county', () => {
      expect(triSearchReleasesTool.input.shape.chemical_name.description).toContain(
        'Latin accents, curly quotes, Unicode dashes, and repeated spaces are folded',
      );
      expect(triSearchReleasesTool.input.shape.county.description).toContain('St./Saint');
    });
  });

  describe('paging', () => {
    it('passes offset to the service and continues with nextOffset on both surfaces', async () => {
      mockSearchTriReleases.mockResolvedValue({ items: [waRelease, waRelease], nextOffset: 7 });

      const call = await runToolContract(triSearchReleasesTool, {
        state: 'WA',
        offset: 5,
        limit: 2,
      });

      expect(call.isError).toBeFalsy();
      expect(mockSearchTriReleases.mock.calls[0]![0]).toMatchObject({ offset: 5, limit: 2 });
      const structured = call.structuredContent as Record<string, unknown>;
      expect(structured).toMatchObject({
        nextOffset: 7,
        truncated: true,
        shown: 2,
        cap: 2,
        guidance: 'More records follow; call again with offset 7 to continue.',
      });
      const text = textOf(call.content);
      expect(text).toContain('**Next offset:** 7');
      expect(text).toContain('More records follow; call again with offset 7 to continue.');
      expect(text.toLowerCase()).not.toContain('raise the cap');
    });

    it('returns the last page without nextOffset or truncation fields', async () => {
      mockSearchTriReleases.mockResolvedValue({ items: [waRelease] });

      const call = await runToolContract(triSearchReleasesTool, { state: 'WA', offset: 50 });

      expect(call.isError).toBeFalsy();
      const structured = call.structuredContent as Record<string, unknown>;
      expect(structured.releases).toEqual([waRelease]);
      for (const key of ['nextOffset', 'truncated', 'shown', 'cap', 'guidance', 'limitNotice'])
        expect(structured).not.toHaveProperty(key);
      expect(textOf(call.content)).not.toContain('Next offset');
    });

    it('clamps a limit above 699 to 699 with a notice instead of rejecting it', async () => {
      mockSearchTriReleases.mockResolvedValue({ items: [waRelease] });

      const atCap = await runToolContract(triSearchReleasesTool, { state: 'WA', limit: 699 });
      const call = await runToolContract(triSearchReleasesTool, { state: 'WA', limit: 5000 });

      expect(atCap.structuredContent).not.toHaveProperty('limitNotice');
      expect(call.isError).toBeFalsy();
      expect(mockSearchTriReleases.mock.calls.map(([params]) => params.limit)).toEqual([699, 699]);
      const notice = (call.structuredContent as { limitNotice?: string }).limitNotice;
      expect(notice).toBe(
        "limit 5000 is above this tool's cap of 699, so at most 699 records were returned.",
      );
      expect(textOf(call.content)).toContain(`> ${notice}`);
      expect(triSearchReleasesTool.input.safeParse({ state: 'WA', limit: 5001 }).success).toBe(
        true,
      );
      expect(triSearchReleasesTool.input.shape.limit.description).toBe(
        'Number of release records to return in one call. Default 25; a larger value returns at most 699 and says so. Page past it with offset and nextOffset.',
      );
    });

    it('says an empty page past the end is past the end, without no-match advice', async () => {
      mockSearchTriReleases.mockResolvedValue({ items: [] });

      const call = await runToolContract(triSearchReleasesTool, {
        state: 'WA',
        year: 2022,
        offset: 400,
      });

      const structured = call.structuredContent as { releases: unknown[]; message: string };
      expect(structured.releases).toEqual([]);
      expect(structured.message).toBe(
        'No TRI releases found at offset 400: the search has no records past it. Lower offset, or start again at offset 0.',
      );
      expect(structured).not.toHaveProperty('nextOffset');
      expect(textOf(call.content)).toContain(structured.message);
    });

    it('returns an early-stop continuation message instead of No TRI releases found when offset=0 stops with nextOffset', async () => {
      mockSearchTriReleases.mockResolvedValue({ items: [], nextOffset: 300 });

      const call = await runToolContract(triSearchReleasesTool, {
        state: 'PR',
        county: 'Bayamón',
      });

      const structured = call.structuredContent as {
        releases: unknown[];
        message: string;
        nextOffset: number;
      };
      expect(structured.releases).toEqual([]);
      expect(structured.nextOffset).toBe(300);
      expect(structured.message).not.toContain('No TRI releases found.');
      expect(structured.message).toContain('offset 300');
      expect(textOf(call.content)).toContain(structured.message);
    });
  });

  describe('effective query', () => {
    it('echoes the normalized state, the county match, and the year, and returns the normalized state', async () => {
      mockSearchTriReleases.mockResolvedValue({ items: [waRelease] });

      const call = await runToolContract(triSearchReleasesTool, {
        state: 'wa',
        county: 'King County',
        year: 2022,
      });

      const structured = call.structuredContent as { state: string; effectiveQuery: string };
      expect(structured.state).toBe('WA');
      expect(structured.effectiveQuery).toBe('state=WA; county contains KING; year=2022');
      const text = textOf(call.content);
      expect(text).toContain('Query: `state=WA; county contains KING; year=2022`');
    });

    it('echoes an omitted year as all years newest first and the chemical match', async () => {
      mockSearchTriReleases.mockResolvedValue({ items: [] });
      const ctx = createMockContext({ errors: triSearchReleasesTool.errors });

      await triSearchReleasesTool.handler(
        triSearchReleasesTool.input.parse({
          state: 'TX',
          county: '  ',
          chemical_name: " Michler's ketone ",
          include_release_breakdown: true,
        }),
        ctx,
      );

      expect(getEnrichment(ctx).effectiveQuery).toBe(
        "state=TX; year=all, newest first; chemical_name contains Michler's ketone",
      );
    });

    it('stops restating filters in the empty-result message', async () => {
      mockSearchTriReleases.mockResolvedValue({ items: [] });
      const ctx = createMockContext({ errors: triSearchReleasesTool.errors });

      const result = await triSearchReleasesTool.handler(
        triSearchReleasesTool.input.parse({
          state: 'WA',
          county: 'Nowhere County',
          year: 2023,
          chemical_name: 'BENZENE',
        }),
        ctx,
      );

      expect(getEnrichment(ctx).effectiveQuery).toBe(
        'state=WA; county contains NOWHERE; year=2023; chemical_name contains BENZENE',
      );
      expect(result.message).toMatch(
        /^No TRI releases found\. Reports for a year are due the following July 1; omit year for the newest available\. /,
      );
      expect(result.message).toContain('Remove county to search the whole state.');
      expect(result.message).not.toMatch(/NOWHERE|2023|BENZENE/);
    });
  });

  describe('chemical_id', () => {
    const benzene = {
      ...waRelease,
      chemicalName: 'Benzene',
      chemicalId: '0000071432',
      casNumber: '71-43-2',
    };
    const trimethyl = { ...waRelease, chemicalName: '1,2,4-Trimethylbenzene' };

    it.each(['71-43-2', '71432', '0000071432'])(
      'sends %j as 0000071432 beside chemical_name, county, year, and paging, and echoes it',
      async (chemical_id) => {
        mockSearchTriReleases.mockResolvedValue({ items: [benzene], nextOffset: 3 });

        const call = await runToolContract(triSearchReleasesTool, {
          state: 'TX',
          county: 'Harris',
          year: 2023,
          chemical_id,
          chemical_name: 'benzene',
          offset: 2,
          limit: 1,
        });

        expect(call.isError).toBeFalsy();
        expect(mockSearchTriReleases.mock.calls[0]![0]).toEqual({
          state: 'TX',
          county: 'Harris',
          year: 2023,
          chemicalId: '0000071432',
          chemicalName: 'benzene',
          offset: 2,
          limit: 1,
          includeReleaseBreakdown: false,
        });
        const structured = call.structuredContent as { effectiveQuery: string; nextOffset: number };
        expect(structured.effectiveQuery).toBe(
          'state=TX; county contains HARRIS; year=2023; chemical_id=0000071432; chemical_name contains benzene',
        );
        expect(structured.nextOffset).toBe(3);
        expect(textOf(call.content)).toContain('chemical_id=0000071432');
      },
    );

    it.each([
      ['n420', 'N420'],
      ['N420', 'N420'],
      ['MIXTURE', 'MIXTURE'],
      ['100-41-4', '0000100414'],
    ])('sends %j as %j', async (chemical_id, sent) => {
      mockSearchTriReleases.mockResolvedValue({ items: [] });

      await runToolContract(triSearchReleasesTool, { state: 'TX', chemical_id });

      expect(mockSearchTriReleases.mock.calls[0]![0]).toMatchObject({ chemicalId: sent });
    });

    it.each(['71-43-1', '71431', '0000071431'])(
      'rejects %j, whose check digit fails, before any request',
      async (chemical_id) => {
        const call = await runToolContract(triSearchReleasesTool, { state: 'TX', chemical_id });

        expect(call.structuredContent).toMatchObject({
          error: { code: JsonRpcErrorCode.InvalidParams },
        });
        expect(textOf(call.content)).toContain('fails its check digit');
        expect(mockSearchTriReleases).not.toHaveBeenCalled();
      },
    );

    it.each(['benzene', 'N42', 'N4200', '71-432', '00000071-43-2', 'mixture', '1234'])(
      'rejects %j at the schema, naming the accepted forms',
      async (chemical_id) => {
        const call = await runToolContract(triSearchReleasesTool, { state: 'TX', chemical_id });

        expect(call.structuredContent).toMatchObject({
          error: { code: JsonRpcErrorCode.InvalidParams },
        });
        const text = textOf(call.content);
        expect(text).toContain('Expected a CAS Registry Number such as "71-43-2"');
        expect(text).not.toContain('check digit');
        expect(mockSearchTriReleases).not.toHaveBeenCalled();
      },
    );

    it('carries chemicalId and casNumber on both surfaces, and neither when TRI records none', async () => {
      mockSearchTriReleases.mockResolvedValue({ items: [benzene, trimethyl] });

      const call = await runToolContract(triSearchReleasesTool, { state: 'TX' });

      expect((call.structuredContent as { releases: unknown[] }).releases).toEqual([
        benzene,
        trimethyl,
      ]);
      const [benzeneText, trimethylText] = textOf(call.content).split('\n### ').slice(1);
      expect(benzeneText).toContain('**Chemical ID:** 0000071432\n**CAS Number:** 71-43-2');
      expect(trimethylText).not.toMatch(/Chemical ID|CAS Number/);
    });

    it('suggests removing chemical_id, beside chemical_name, on an empty result', async () => {
      mockSearchTriReleases.mockResolvedValue({ items: [] });

      const call = await runToolContract(triSearchReleasesTool, {
        state: 'TX',
        chemical_id: 'N420',
        chemical_name: 'lead',
      });

      expect((call.structuredContent as { message: string }).message).toContain(
        'Remove chemical_name or chemical_id to include other chemicals.',
      );
    });

    it('describes chemicalId and casNumber with their absent-when rules', () => {
      const item = triSearchReleasesTool.output.shape.releases.element.shape;
      expect(item.chemicalId.description).toBe(
        'TRI chemical ID (a 10-digit zero-padded CAS number, an N-prefixed category code, or a placeholder); pass it as chemical_id for an exact match. Absent when TRI records none.',
      );
      expect(item.casNumber.description).toBe(
        'CAS Registry Number, hyphenated. Absent for a category code or placeholder.',
      );
    });
  });

  describe('sort_by', () => {
    it('defaults to reporting_year without echoing sort_by', async () => {
      mockSearchTriReleases.mockResolvedValue({ items: [waRelease] });
      const call = await runToolContract(triSearchReleasesTool, { state: 'WA', year: 2023 });
      expect(call.isError).toBeFalsy();
      expect(mockSearchTriReleases.mock.calls[0]![0]).not.toHaveProperty('sortBy');
      expect(call.structuredContent).toMatchObject({ effectiveQuery: 'state=WA; year=2023' });
    });

    it('passes sortBy total_releases and echoes sort_by in effectiveQuery (with and without year)', async () => {
      mockSearchTriReleases.mockResolvedValue({ items: [waRelease] });

      const withYear = await runToolContract(triSearchReleasesTool, {
        state: 'TX',
        county: 'Harris',
        year: 2023,
        chemical_name: 'Ethylene oxide',
        sort_by: 'total_releases',
      });
      expect(withYear.isError).toBeFalsy();
      expect(mockSearchTriReleases.mock.calls[0]![0]).toMatchObject({
        state: 'TX',
        county: 'Harris',
        year: 2023,
        chemicalName: 'Ethylene oxide',
        sortBy: 'total_releases',
      });
      expect(withYear.structuredContent).toMatchObject({
        effectiveQuery:
          'state=TX; county contains HARRIS; year=2023; chemical_name contains Ethylene oxide; sort_by=total_releases',
      });
      expect(textOf(withYear.content)).toContain('sort_by=total_releases');

      const allYears = await runToolContract(triSearchReleasesTool, {
        state: 'WA',
        sort_by: 'total_releases',
      });
      expect(allYears.isError).toBeFalsy();
      expect(allYears.structuredContent).toMatchObject({
        effectiveQuery: 'state=WA; year=all; sort_by=total_releases',
      });
    });

    it('rejects an invalid sort_by value before any request', async () => {
      const call = await runToolContract(triSearchReleasesTool, {
        state: 'WA',
        sort_by: 'air_releases',
      } as never);
      expect(call.isError).toBe(true);
      expect(call.structuredContent).toMatchObject({
        error: { code: JsonRpcErrorCode.InvalidParams },
      });
      expect(mockSearchTriReleases).not.toHaveBeenCalled();
    });
  });

  describe('facility identifiers and release totals', () => {
    const identified = {
      facilityId: '9867WSNRWD1981S',
      facilityName: 'WOODLAND USNR LLC',
      countyName: 'COWLITZ',
      registryId: '110070322017',
      parentCompany: 'WOOD *TECHNOLOGIES* [INTL](https://example.com)',
      chemicalName: 'Chromium',
      reportingYear: 2022,
      oneTimeReleaseInLbs: 3,
      releasesToAirInLbs: 4,
      releasesToLandInLbs: 10,
      totalOnSiteReleasesInLbs: 14,
      offSiteReleasesInLbs: 6,
      totalReleasesInLbs: 20,
      includesRangeEstimate: true,
    };

    it('carries the Registry ID, parent company, all totals, and range flag on both surfaces', async () => {
      mockSearchTriReleases.mockResolvedValue({ items: [identified] });

      const call = await runToolContract(triSearchReleasesTool, {
        state: 'WA',
        include_release_breakdown: true,
      });

      expect((call.structuredContent as { releases: unknown[] }).releases).toEqual([identified]);
      const text = textOf(call.content);
      expect(text).toContain('**Registry ID:** 110070322017');
      expect(text).toContain(
        '**Parent Company:** WOOD \\*TECHNOLOGIES\\* \\[INTL\\](https://example.com)',
      );
      expect(text).toContain('**Total On-Site Releases:** 14 lbs');
      expect(text).toContain('**Off-Site Releases:** 6 lbs');
      expect(text).toContain('**Total Releases:** 20 lbs');
      expect(text).toContain(
        '**Includes Range Estimate:** Yes (at least one on-site medium reported as a range code; totals use EPA midpoint)',
      );
      expect(text).toContain('**One-Time Release:** 3 lbs');
      expect(text).not.toMatch(/routine/i);
    });

    it('describes totals, range estimates, Form A, sort_by, and the July 1 schedule', () => {
      const item = triSearchReleasesTool.output.shape.releases.element.shape;
      expect(item.oneTimeReleaseInLbs.description).toContain('8.8');
      expect(item.oneTimeReleaseInLbs.description).toContain('already counted');
      expect(item.totalOnSiteReleasesInLbs.description).toContain('midpoint');
      expect(item.offSiteReleasesInLbs.description).toContain('off-site');
      expect(item.totalReleasesInLbs.description).toContain('on-site + off-site');
      expect(item.includesRangeEstimate.description).toContain('range code');
      expect(item.formType.description).toContain('Form A');
      expect(item.registryId.description).toContain('epa_echo_get_facility');
      expect(item.parentCompany.description).toContain('NA');
      expect(triSearchReleasesTool.description).toContain(
        'Reports for a year are due the following July 1; omit year for the newest available.',
      );
      expect(triSearchReleasesTool.input.shape.year.description).toContain(
        'Reports for a year are due the following July 1; omit year for the newest available.',
      );
      const texts = [
        triSearchReleasesTool.description,
        triSearchReleasesTool.input.shape.year.description ?? '',
        triSearchReleasesTool.input.shape.include_release_breakdown.description ?? '',
        triSearchReleasesTool.input.shape.sort_by.description ?? '',
        ...Object.values(item).map((field) => field.description ?? ''),
      ];
      for (const text of texts) {
        expect(text).not.toMatch(/routine/i);
        expect(text).not.toMatch(/top (polluters|emitters)/i);
        expect(text).not.toContain('NOT the sum');
        expect(text).not.toMatch(/lags\s+~?18|2\s+years\s+prior|two\s+years\s+behind/i);
      }
    });
  });

  describe('through the real DMAP service', () => {
    /** tri.tri_form_r_ez rows as DMAP returns them for TX, year 2022. */
    const formREzRows = Array.from({ length: 3 }, (_, n) => ({
      tri_facility_id: `7700${n}PLANT`,
      facility_name: `HOUSTON PLANT ${n}`,
      state_abbr: 'TX',
      doc_ctrl_num: `DOC${n}`,
      cas_chem_name: 'Benzene',
      reporting_year: '2022',
      form_type_ind: 'L',
      one_time_release_qty: n,
      one_time_release_qty_na: '0',
    }));

    /**
     * Serve tri.tri_form_r_ez one page at a time; any other request rejects.
     */
    function stubFormREz(
      rows: unknown[],
      beforeResponse?: (signal: AbortSignal | undefined) => Promise<void>,
    ): string[] {
      const urls: string[] = [];
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const url = String(input);
        urls.push(url);
        await beforeResponse?.(init?.signal ?? undefined);
        const range = /\/(\d+):(\d+)\/json$/.exec(url);
        if (!url.includes('/tri.tri_form_r_ez/state_abbr/equals/TX/')) {
          throw validationError(`Unmocked DMAP fetch: ${url}`, { retryable: false });
        }
        const page = rows.slice(Number(range![1]) - 1, Number(range![2]));
        return new Response(JSON.stringify(page), { status: 200 });
      });
      return urls;
    }

    beforeEach(() => {
      liveService.current = new DmapService({} as AppConfig, {} as StorageService);
    });

    afterEach(() => {
      liveService.current = undefined;
      vi.restoreAllMocks();
    });

    it('answers a state search with one request and carries the cap on both surfaces', async () => {
      const urls = stubFormREz(formREzRows);

      const call = await runToolContract(triSearchReleasesTool, {
        state: 'tx',
        year: 2022,
        limit: 2,
      });

      expect(call.isError).toBeFalsy();
      expect(urls).toHaveLength(1);
      // One row past the limit proves more follow; the sort ends on the unique submission number.
      expect(urls[0]).toContain(
        '/and/reporting_year/equals/2022/sort/tri.tri_form_r_ez.reporting_year:desc,tri.tri_form_r_ez.doc_ctrl_num:asc/1:3/json',
      );
      const structured = call.structuredContent as {
        releases: Array<Record<string, unknown>>;
        truncated?: boolean;
        shown?: number;
        cap?: number;
      };
      expect(structured.releases).toEqual([
        {
          facilityId: '77000PLANT',
          facilityName: 'HOUSTON PLANT 0',
          chemicalName: 'Benzene',
          reportingYear: 2022,
          oneTimeReleaseInLbs: 0,
        },
        {
          facilityId: '77001PLANT',
          facilityName: 'HOUSTON PLANT 1',
          chemicalName: 'Benzene',
          reportingYear: 2022,
          oneTimeReleaseInLbs: 1,
        },
      ]);
      expect(structured).toMatchObject({ truncated: true, shown: 2, cap: 2, nextOffset: 2 });
      const text = textOf(call.content);
      expect(text).toContain('**Records:** 2');
      expect(text).toContain('Benzene — HOUSTON PLANT 1 (77001PLANT) (2022)');

      const last = await runToolContract(triSearchReleasesTool, {
        state: 'tx',
        year: 2022,
        limit: 2,
        offset: 2,
      });
      expect(urls[1]).toMatch(/\/3:5\/json$/);
      expect((last.structuredContent as { releases: unknown[] }).releases).toHaveLength(1);
      expect(last.structuredContent).not.toHaveProperty('nextOffset');
      expect(last.structuredContent).not.toHaveProperty('truncated');
    });

    it('returns every record below the limit without truncation fields', async () => {
      stubFormREz(formREzRows);

      const call = await runToolContract(triSearchReleasesTool, { state: 'TX', year: 2022 });

      expect(call.isError).toBeFalsy();
      const structured = call.structuredContent as Record<string, unknown>;
      expect(structured.releases).toHaveLength(3);
      expect(structured).not.toHaveProperty('truncated');
      const text = textOf(call.content);
      expect(text).toContain('**Records:** 3');
    });

    it('returns the no-results message on both surfaces when the search matches nothing', async () => {
      const urls = stubFormREz([]);

      const call = await runToolContract(triSearchReleasesTool, {
        state: 'TX',
        year: 1990,
        chemical_name: 'Benzene',
      });

      expect(call.isError).toBeFalsy();
      expect(urls).toHaveLength(1);
      const structured = call.structuredContent as {
        releases: unknown[];
        message?: string;
        effectiveQuery?: string;
      };
      expect(structured.releases).toEqual([]);
      expect(structured.message).toContain(
        'No TRI releases found. Reports for a year are due the following July 1; omit year for the newest available.',
      );
      expect(structured.message).toContain('try year 1989');
      expect(structured.effectiveQuery).toBe('state=TX; year=1990; chemical_name contains Benzene');
      const text = textOf(call.content);
      expect(text).toContain(
        'No TRI releases found. Reports for a year are due the following July 1; omit year for the newest available.',
      );
      expect(text).toContain('Query: `state=TX; year=1990; chemical_name contains Benzene`');
    });

    const unmatchableHint =
      'Include a letter or digit in whichever of county or chemical_name has none, or remove that filter.';
    const tooLongHint =
      'Shorten county or chemical_name to a distinctive part of the name and retry.';

    it.each([
      [
        'a chemical_name with no letter or digit',
        { chemical_name: "'''" },
        'unmatchable_filter',
        unmatchableHint,
        'has no letter or digit',
      ],
      [
        'a county with no letter or digit',
        { county: "'''" },
        'unmatchable_filter',
        unmatchableHint,
        'has no letter or digit',
      ],
      [
        'a chemical_name past the request line',
        { chemical_name: 'a'.repeat(4000) },
        'filter_too_long',
        tooLongHint,
        'too long',
      ],
      [
        'a county past the request line',
        { county: 'a'.repeat(4000) },
        'filter_too_long',
        tooLongHint,
        'too long',
      ],
    ])(
      'rejects %s with its declared reason and recovery on both surfaces, before any request',
      async (_, filter, reason, hint, message) => {
        const fetchSpy = vi.spyOn(globalThis, 'fetch');

        const call = await runToolContract(triSearchReleasesTool, { state: 'WA', ...filter });

        expectValidationRejection(call, { reason, hint, message });
        expect(fetchSpy).not.toHaveBeenCalled();
      },
    );

    it('surfaces a caller abort mid-request as cancellation, never as an empty result', async () => {
      const controller = new AbortController();
      stubFormREz(
        formREzRows,
        (signal) =>
          new Promise((_, reject) => {
            if (!signal) throw new Error('Request carried no abort signal');
            signal.addEventListener('abort', () => reject(signal.reason), { once: true });
            controller.abort();
          }),
      );

      const call = await runToolContract(
        triSearchReleasesTool,
        { state: 'TX', year: 2022, limit: 200 },
        { context: { signal: controller.signal } },
      );

      expect(call.isError).toBe(true);
      expect(call.structuredContent).toMatchObject({
        error: { code: JsonRpcErrorCode.RequestCancelled },
      });
      expect(call.structuredContent).not.toHaveProperty('releases');
      const text = textOf(call.content);
      expect(text).toContain('Error:');
      expect(text).not.toContain('No TRI releases found');
    });
  });
});
