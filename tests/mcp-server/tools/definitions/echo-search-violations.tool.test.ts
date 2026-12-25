/**
 * @fileoverview Tests for echoSearchViolationsTool.
 * @module tests/mcp-server/tools/definitions/echo-search-violations.tool.test
 */

import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { createMockContext, getEnrichment, runToolContract } from '@cyanheads/mcp-ts-core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { echoGetFacilityTool } from '@/mcp-server/tools/definitions/echo-get-facility.tool.js';
import { echoSearchViolationsTool } from '@/mcp-server/tools/definitions/echo-search-violations.tool.js';
import { expectLinearCpu, textOf } from '../../../helpers.js';

const mockSearchViolations = vi.fn();

vi.mock('@/services/echo/echo-service.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/echo/echo-service.js')>();
  return {
    ...actual,
    getEchoService: () => ({
      searchViolations: mockSearchViolations,
      getFacility: vi.fn(),
      searchFacilities: vi.fn(),
    }),
  };
});

/**
 * Fixture reflecting the real get_qid response shape (regression #11): caseId comes from
 * CaseNumber, caseType from CaseCategoryDesc, programsViolated from PrimaryLaw. get_qid carries no
 * facility column, so a case row has no facility name, Registry ID, or state.
 */
const waCase = {
  caseId: 'CAA-10-2023-0042',
  caseName: 'ACME INDUSTRIAL AIR VIOLATION',
  programsViolated: 'CAA',
  caseType: 'Administrative',
  penaltyAssessedInDollars: 75000,
  settlementDate: '2023-09-15',
  filedDate: '2023-01-10',
};

/** The notice a date-bounded case_type "all" search carries. */
const CRIMINAL_EXCLUSION_NOTICE =
  'Criminal cases are excluded: ECHO records filing dates for civil cases only, so a filing-date range returns civil cases. Search case_type "criminal" without dates for criminal cases.';

/** A searchViolations page: `cases` and the match count, plus what else the service reports. */
const servicePage = (
  cases: unknown[],
  totalCount: number,
  extra: { nextOffset?: number; filedDateRange?: { start: string; end: string } } = {},
) => ({ items: cases, totalCount, ...extra });

describe('echoSearchViolationsTool', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns cases for valid state filter', async () => {
    mockSearchViolations.mockResolvedValue(servicePage([waCase], 7));
    const ctx = createMockContext({ errors: echoSearchViolationsTool.errors });
    const input = echoSearchViolationsTool.input.parse({ state: ' WA ' });
    const result = await echoSearchViolationsTool.handler(input, ctx);
    expect(mockSearchViolations).toHaveBeenCalledWith(
      { states: ['WA'], caseType: 'all', limit: 25, offset: 0 },
      ctx,
    );
    expect(result).toEqual({ cases: [waCase], totalCount: 7 });
  });

  it('returns cases for valid zip_code filter', async () => {
    mockSearchViolations.mockResolvedValue(servicePage([waCase], 1));
    const ctx = createMockContext({ errors: echoSearchViolationsTool.errors });
    const input = echoSearchViolationsTool.input.parse({ zip_code: '98101' });
    const result = await echoSearchViolationsTool.handler(input, ctx);
    expect(mockSearchViolations).toHaveBeenCalledWith(
      { zipCodes: ['98101'], caseType: 'all', limit: 25, offset: 0 },
      ctx,
    );
    expect(result.cases).toEqual([waCase]);
  });

  it('passes program and case_type filters to service', async () => {
    mockSearchViolations.mockResolvedValue(servicePage([waCase], 1));
    const ctx = createMockContext({ errors: echoSearchViolationsTool.errors });
    const input = echoSearchViolationsTool.input.parse({
      state: 'WA',
      program: 'CAA',
      case_type: 'civil',
    });
    await echoSearchViolationsTool.handler(input, ctx);
    expect(mockSearchViolations).toHaveBeenCalledWith(
      expect.objectContaining({ program: 'CAA', caseType: 'civil' }),
      expect.anything(),
    );
  });

  it('passes date range filters to service', async () => {
    mockSearchViolations.mockResolvedValue(servicePage([waCase], 1));
    const ctx = createMockContext({ errors: echoSearchViolationsTool.errors });
    const input = echoSearchViolationsTool.input.parse({
      state: 'WA',
      date_filed_start: '2023-01-01',
      date_filed_end: '2023-12-31',
    });
    await echoSearchViolationsTool.handler(input, ctx);
    expect(mockSearchViolations).toHaveBeenCalledWith(
      expect.objectContaining({
        dateFiledStart: '2023-01-01',
        dateFiledEnd: '2023-12-31',
      }),
      expect.anything(),
    );
  });

  it.each([
    ['empty', ''],
    ['whitespace-only', ' \t '],
  ])('treats %s date strings as no bound', async (_label, blank) => {
    mockSearchViolations.mockResolvedValue(servicePage([waCase], 1));
    const ctx = createMockContext({ errors: echoSearchViolationsTool.errors });
    const input = echoSearchViolationsTool.input.parse({
      state: 'WA',
      date_filed_start: blank,
      date_filed_end: blank,
    });
    await echoSearchViolationsTool.handler(input, ctx);
    expect(mockSearchViolations).toHaveBeenCalledWith(
      { states: ['WA'], caseType: 'all', limit: 25, offset: 0 },
      ctx,
    );
    expect(getEnrichment(ctx)).not.toHaveProperty('notice');
  });

  it('trims padding around a filing date', async () => {
    mockSearchViolations.mockResolvedValue(servicePage([waCase], 1));
    const ctx = createMockContext({ errors: echoSearchViolationsTool.errors });
    const input = echoSearchViolationsTool.input.parse({
      state: 'WA',
      date_filed_start: ' 2024-01-01 ',
    });
    await echoSearchViolationsTool.handler(input, ctx);
    expect(mockSearchViolations).toHaveBeenCalledWith(
      { states: ['WA'], caseType: 'all', dateFiledStart: '2024-01-01', limit: 25, offset: 0 },
      ctx,
    );
  });

  it.each(['01/01/2024', '2024-1-1', '2024'])(
    'regression #28: rejects the non-ISO date %s at the schema',
    (date) => {
      expect(
        echoSearchViolationsTool.input.safeParse({ state: 'WA', date_filed_start: date }).success,
      ).toBe(false);
      expect(
        echoSearchViolationsTool.input.safeParse({ state: 'WA', date_filed_end: date }).success,
      ).toBe(false);
    },
  );

  it.each([
    ['date_filed_start', '2024-02-30'],
    ['date_filed_end', '2023-13-01'],
    ['date_filed_end', '2023-02-29'],
  ])('regression #28: rejects %s %s as invalid_date before any request', async (field, date) => {
    const ctx = createMockContext({ errors: echoSearchViolationsTool.errors });
    const input = echoSearchViolationsTool.input.parse({ state: 'WA', [field]: date });
    await expect(echoSearchViolationsTool.handler(input, ctx)).rejects.toMatchObject({
      code: JsonRpcErrorCode.ValidationError,
      message: `${field} "${date}" is not a calendar date.`,
      data: { reason: 'invalid_date', field },
    });
    expect(mockSearchViolations).not.toHaveBeenCalled();
  });

  it.each([
    [
      'invalid_date',
      { date_filed_start: '2024-02-30' },
      'Pass a real calendar date in YYYY-MM-DD form, such as 2024-02-29.',
    ],
    [
      'date_range_inverted',
      { date_filed_start: '2024-12-31', date_filed_end: '2024-01-01' },
      'Swap the two dates so date_filed_start is on or before date_filed_end.',
    ],
    [
      'criminal_date_filter',
      { case_type: 'criminal' as const, date_filed_end: '2024-12-31' },
      'Drop date_filed_start and date_filed_end to search criminal cases, or set case_type to civil.',
    ],
  ])('carries the %s recovery hint on both surfaces', async (reason, filters, hint) => {
    const result = await runToolContract(echoSearchViolationsTool, { state: 'WA', ...filters });
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      error: { code: JsonRpcErrorCode.ValidationError, data: { reason, recovery: { hint } } },
    });
    expect(JSON.stringify(result.content)).toContain(hint);
    expect(mockSearchViolations).not.toHaveBeenCalled();
  });

  it.each([
    ['date_filed_start', '01/01/2020'],
    ['date_filed_start', '2024-1-1'],
    ['date_filed_end', '01/01/2020'],
    ['date_filed_end', '2024-1-1'],
  ])(
    'regression #92: invalid %s (%s) reports only the YYYY-MM-DD message without a "Too big" prefix',
    async (field, badValue) => {
      const result = await runToolContract(echoSearchViolationsTool, {
        state: 'LA',
        [field]: badValue,
      });
      expect(result.isError).toBe(true);
      const message = (result.structuredContent as { error?: { message?: string } }).error?.message;
      expect(message).toContain(`${field}: Use the YYYY-MM-DD form, e.g. 2024-01-31.`);
      expect(message).not.toContain('Too big');
      expect(textOf(result.content)).not.toContain('Too big');
      expect(mockSearchViolations).not.toHaveBeenCalled();
    },
  );

  it('accepts a leap day', async () => {
    mockSearchViolations.mockResolvedValue(servicePage([waCase], 1));
    const ctx = createMockContext({ errors: echoSearchViolationsTool.errors });
    const input = echoSearchViolationsTool.input.parse({
      state: 'WA',
      date_filed_start: '2024-02-29',
    });
    await echoSearchViolationsTool.handler(input, ctx);
    expect(mockSearchViolations).toHaveBeenCalledWith(
      expect.objectContaining({ dateFiledStart: '2024-02-29' }),
      ctx,
    );
  });

  it('regression #28: rejects a start date after the end date before any request', async () => {
    const ctx = createMockContext({ errors: echoSearchViolationsTool.errors });
    const input = echoSearchViolationsTool.input.parse({
      state: 'WA',
      date_filed_start: '2024-12-31',
      date_filed_end: '2024-01-01',
    });
    await expect(echoSearchViolationsTool.handler(input, ctx)).rejects.toMatchObject({
      code: JsonRpcErrorCode.ValidationError,
      data: { reason: 'date_range_inverted' },
    });
    expect(mockSearchViolations).not.toHaveBeenCalled();
  });

  it('accepts a one-day range', async () => {
    mockSearchViolations.mockResolvedValue(servicePage([waCase], 1));
    const ctx = createMockContext({ errors: echoSearchViolationsTool.errors });
    const input = echoSearchViolationsTool.input.parse({
      state: 'WA',
      date_filed_start: '2024-05-01',
      date_filed_end: '2024-05-01',
    });
    await echoSearchViolationsTool.handler(input, ctx);
    expect(mockSearchViolations).toHaveBeenCalledWith(
      expect.objectContaining({ dateFiledStart: '2024-05-01', dateFiledEnd: '2024-05-01' }),
      ctx,
    );
  });

  it.each([{ date_filed_start: '2024-01-01' }, { date_filed_end: '2024-12-31' }])(
    'regression #28: rejects case_type criminal with a date bound (%o)',
    async (dates) => {
      const ctx = createMockContext({ errors: echoSearchViolationsTool.errors });
      const input = echoSearchViolationsTool.input.parse({
        state: 'WA',
        case_type: 'criminal',
        ...dates,
      });
      await expect(echoSearchViolationsTool.handler(input, ctx)).rejects.toMatchObject({
        code: JsonRpcErrorCode.ValidationError,
        data: { reason: 'criminal_date_filter' },
      });
      expect(mockSearchViolations).not.toHaveBeenCalled();
    },
  );

  it('regression #28: discloses that a date-bounded "all" search excludes criminal cases', async () => {
    mockSearchViolations.mockResolvedValue(
      servicePage([waCase], 87, { filedDateRange: { start: '2024-01-01', end: '2024-12-31' } }),
    );
    const ctx = createMockContext({ errors: echoSearchViolationsTool.errors });
    const input = echoSearchViolationsTool.input.parse({
      state: 'WA',
      date_filed_start: '2024-01-01',
      date_filed_end: '2024-12-31',
    });
    const result = await echoSearchViolationsTool.handler(input, ctx);
    expect(result.totalCount).toBe(87);
    expect(getEnrichment(ctx)).toEqual({
      notice: CRIMINAL_EXCLUSION_NOTICE,
      effectiveQuery: 'state=WA; date_filed_start=2024-01-01; date_filed_end=2024-12-31',
    });
  });

  it('renders the criminal-exclusion notice on both surfaces', async () => {
    mockSearchViolations.mockResolvedValue(
      servicePage([waCase], 87, { filedDateRange: { start: '2024-01-01', end: '2026-11-01' } }),
    );
    const result = await runToolContract(echoSearchViolationsTool, {
      state: 'WA',
      date_filed_start: '2024-01-01',
    });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      cases: [waCase],
      totalCount: 87,
      notice: CRIMINAL_EXCLUSION_NOTICE,
      effectiveQuery: 'state=WA; date_filed_start=2024-01-01; date_filed_end=2026-11-01',
    });
    const text = result.content.map((block) => (block.type === 'text' ? block.text : '')).join('');
    expect(text).toContain(CRIMINAL_EXCLUSION_NOTICE);
    expect(text).toContain('**Case ID:** CAA-10-2023-0042');
  });

  it.each([
    ['civil with dates', { case_type: 'civil', date_filed_start: '2024-01-01' }],
    ['all without dates', { case_type: 'all' }],
    ['criminal without dates', { case_type: 'criminal' }],
  ])('adds no criminal-exclusion notice for %s', async (_label, filters) => {
    mockSearchViolations.mockResolvedValue(servicePage([waCase], 1));
    const ctx = createMockContext({ errors: echoSearchViolationsTool.errors });
    const input = echoSearchViolationsTool.input.parse({ state: 'WA', ...filters });
    await echoSearchViolationsTool.handler(input, ctx);
    expect(getEnrichment(ctx)).not.toHaveProperty('notice');
  });

  it('regression #70: echoes the filters as sent on an empty result, and the message stops restating them', async () => {
    mockSearchViolations.mockResolvedValue(
      servicePage([], 0, { filedDateRange: { start: '2026-10-01', end: '2026-11-01' } }),
    );
    const ctx = createMockContext({ errors: echoSearchViolationsTool.errors });
    const input = echoSearchViolationsTool.input.parse({
      zip_code: '98108',
      case_type: 'civil',
      date_filed_start: '2026-10-01',
    });
    const result = await echoSearchViolationsTool.handler(input, ctx);
    expect(result.message).toBe(
      'No enforcement cases matched. Try removing program or date filters, or expanding the geographic area.',
    );
    expect(getEnrichment(ctx)).toEqual({
      effectiveQuery:
        'zip_code=98108; case_type=civil; date_filed_start=2026-10-01; date_filed_end=2026-11-01',
    });
  });

  it('throws no_geographic_filter when neither state nor zip_code provided', async () => {
    const ctx = createMockContext({ errors: echoSearchViolationsTool.errors });
    const input = echoSearchViolationsTool.input.parse({ program: 'CAA' });
    await expect(echoSearchViolationsTool.handler(input, ctx)).rejects.toMatchObject({
      data: { reason: 'no_geographic_filter' },
    });
  });

  it('throws no_geographic_filter when state and zip_code are blank strings', async () => {
    const ctx = createMockContext({ errors: echoSearchViolationsTool.errors });
    const input = echoSearchViolationsTool.input.parse({ state: '  ', zip_code: '  ' });
    await expect(echoSearchViolationsTool.handler(input, ctx)).rejects.toMatchObject({
      data: { reason: 'no_geographic_filter' },
    });
  });

  it('returns message when no cases found', async () => {
    mockSearchViolations.mockResolvedValue(servicePage([], 0));
    const ctx = createMockContext({ errors: echoSearchViolationsTool.errors });
    const input = echoSearchViolationsTool.input.parse({ state: 'WA', program: 'TSCA' });
    const result = await echoSearchViolationsTool.handler(input, ctx);
    expect(result.cases).toHaveLength(0);
    expect(result.totalCount).toBe(0);
    expect(result.message).toBe(
      'No enforcement cases matched. Try removing program or date filters, or expanding the geographic area.',
    );
    expect(getEnrichment(ctx)).toEqual({ effectiveQuery: 'state=WA; program=TSCA' });
  });

  it('formats output with case ID, program, penalty, and dates (real get_qid fields)', () => {
    const output = { cases: [waCase], totalCount: 1 };
    const blocks = echoSearchViolationsTool.format!(output);
    expect(blocks).toHaveLength(1);
    const lines = (blocks[0] as { type: string; text: string }).text.split('\n');
    for (const line of [
      '## EPA Enforcement Cases',
      '**Total Found:** 1 | **Returned:** 1',
      '### ACME INDUSTRIAL AIR VIOLATION',
      '**Case ID:** CAA-10-2023-0042',
      '**Programs:** CAA',
      '**Type:** Administrative',
      '**Penalty:** $75,000',
      '**Filed:** 2023-01-10',
      '**Settlement:** 2023-09-15',
    ]) {
      expect(lines).toContain(line);
    }
  });

  it('formats empty result with message', () => {
    const output = {
      cases: [],
      totalCount: 0,
      message: 'No enforcement cases matched: state="WA".',
    };
    const blocks = echoSearchViolationsTool.format!(output);
    const lines = (blocks[0] as { type: string; text: string }).text.split('\n');
    expect(lines).toContain('**Total Found:** 0 | **Returned:** 0');
    expect(lines).toContain('> No enforcement cases matched: state="WA".');
  });

  it('formats sparse case (minimal fields — uses caseId for heading)', () => {
    const sparse = {
      cases: [{ caseId: 'CWA-04-2022-9999' }],
      totalCount: 1,
    };
    const blocks = echoSearchViolationsTool.format!(sparse);
    const lines = (blocks[0] as { type: string; text: string }).text.split('\n');
    expect(lines).toContain('### CWA-04-2022-9999');
    expect(lines).toContain('**Case ID:** CWA-04-2022-9999');
  });

  it('formats case without caseId or caseName using fallback heading', () => {
    const sparse = {
      cases: [{ programsViolated: 'CWA', leadAgency: 'State' }],
      totalCount: 1,
    };
    const blocks = echoSearchViolationsTool.format!(sparse);
    const lines = (blocks[0] as { type: string; text: string }).text.split('\n');
    expect(lines).toContain('### Unnamed Case');
    expect(lines).toContain('**Programs:** CWA');
    expect(lines).toContain('**Lead:** State');
  });

  it('regression #59: the case row declares no facility name, Registry ID, or state', () => {
    const row = echoSearchViolationsTool.output.shape.cases.element.shape;
    for (const field of ['facilityName', 'registryId', 'state']) {
      expect(row).not.toHaveProperty(field);
    }
    const text = (
      echoSearchViolationsTool.format!({ cases: [waCase], totalCount: 1 })[0] as { text: string }
    ).text;
    expect(text).not.toMatch(/\*\*(Facility|Registry ID|State):\*\*/);
    expect(echoSearchViolationsTool.description).toContain('epa_echo_get_case');
  });

  describe('regression #60: case status and outcome columns', () => {
    /** The 03-2014-7010 row of a WA civil search, as EchoService maps it. */
    const costRecoveryCase = {
      caseId: '03-2014-7010',
      caseName: 'HOME INSURANCE COMPANY (SHARON STEEL CORP FARRELL WORKS DISPOSAL AREA)(NC)(LEAD)',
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
    };
    const closedCase = {
      caseId: '10-2019-0101',
      enforcementOutcome: 'Final Order With Penalty',
      closedDate: '06/30/2020',
    };

    it('accepts program EPCRA and passes it to the service', async () => {
      mockSearchViolations.mockResolvedValue(servicePage([waCase], 327));
      const ctx = createMockContext({ errors: echoSearchViolationsTool.errors });
      const input = echoSearchViolationsTool.input.parse({ state: 'WA', program: 'EPCRA' });
      await echoSearchViolationsTool.handler(input, ctx);
      expect(mockSearchViolations).toHaveBeenCalledWith(
        expect.objectContaining({ program: 'EPCRA' }),
        ctx,
      );
      expect(getEnrichment(ctx)).toMatchObject({ effectiveQuery: 'state=WA; program=EPCRA' });
    });

    it('returns the new columns on both surfaces', async () => {
      mockSearchViolations.mockResolvedValue(servicePage([costRecoveryCase, closedCase], 2));
      const result = await runToolContract(echoSearchViolationsTool, {
        state: 'WA',
        case_type: 'civil',
      });
      expect(result.structuredContent).toMatchObject({ cases: [costRecoveryCase, closedCase] });
      const text = result.content
        .map((block) => (block.type === 'text' ? block.text : ''))
        .join('');
      for (const line of [
        '**Status:** Final Order Entered',
        '**Lead:** EPA',
        '**Primary Section:** 107A',
        '**State/Local Penalty:** $0',
        '**Cost Recovery:** $27,044,146',
        '**Compliance Action Cost:** $0',
        '**SEP Cost:** $0',
        '**Outcome:** Final Order With Penalty',
        '**Closed:** 06/30/2020',
      ]) {
        expect(text).toContain(line);
      }
    });

    it('describes the Criminal case type', () => {
      const caseType = echoSearchViolationsTool.output.shape.cases.element.shape.caseType;
      expect(caseType.description).toContain('Criminal');
    });
  });

  describe('regression #56: state and ZIP inputs', () => {
    it.each(['Narnia', 'W', 'W A'])('rejects state %s at the schema', (state) => {
      expect(echoSearchViolationsTool.input.safeParse({ state }).success).toBe(false);
    });

    it.each(['9810', 'abcde', '98108-12'])('rejects zip_code %s at the schema', (zip) => {
      expect(echoSearchViolationsTool.input.safeParse({ zip_code: zip }).success).toBe(false);
    });

    it('sends a 2-character code outside the USPS set to ECHO, which files cases under codes such as GM', async () => {
      mockSearchViolations.mockResolvedValue(servicePage([waCase], 1));
      const result = await runToolContract(echoSearchViolationsTool, { state: ' gm ' });
      expect(result.isError).toBeFalsy();
      expect(mockSearchViolations).toHaveBeenCalledWith(
        expect.objectContaining({ states: ['GM'] }),
        expect.anything(),
      );
      expect(echoSearchViolationsTool.errors?.map((e) => e.reason)).not.toContain('invalid_state');
    });

    it.each(['98108-1234', '981081234', ' 98108 '])(
      'searches zip_code %s as its first five digits',
      async (zip) => {
        mockSearchViolations.mockResolvedValue(servicePage([waCase], 1));
        const ctx = createMockContext({ errors: echoSearchViolationsTool.errors });
        const input = echoSearchViolationsTool.input.parse({ zip_code: zip });
        await echoSearchViolationsTool.handler(input, ctx);
        expect(mockSearchViolations).toHaveBeenCalledWith(
          expect.objectContaining({ zipCodes: ['98108'] }),
          ctx,
        );
        expect(getEnrichment(ctx)).toMatchObject({ effectiveQuery: 'zip_code=98108' });
      },
    );

    it('searches a lowercase state as its code, and echoes the code', async () => {
      mockSearchViolations.mockResolvedValue(servicePage([waCase], 1));
      const ctx = createMockContext({ errors: echoSearchViolationsTool.errors });
      const input = echoSearchViolationsTool.input.parse({ state: 'nn', case_type: 'criminal' });
      await echoSearchViolationsTool.handler(input, ctx);
      expect(mockSearchViolations).toHaveBeenCalledWith(
        expect.objectContaining({ states: ['NN'], caseType: 'criminal' }),
        ctx,
      );
      expect(getEnrichment(ctx)).toMatchObject({ effectiveQuery: 'state=NN; case_type=criminal' });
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
      mockSearchViolations.mockResolvedValue(servicePage([waCase], 1));
      const result = await runToolContract(echoSearchViolationsTool, args as never);
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toMatchObject({ effectiveQuery });
      expect(result.structuredContent).not.toHaveProperty('stateNotice');
    });

    it.each([{ state: 'WA OR' }, { state: 'Narnia' }, { state: 'W' }, { zip_code: '9810' }])(
      'rejects %o before any request, as 0.8.0 does',
      async (args) => {
        const result = await runToolContract(echoSearchViolationsTool, args);
        expect(result.isError).toBe(true);
        expect(mockSearchViolations).not.toHaveBeenCalled();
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
        mockSearchViolations.mockResolvedValue(servicePage([waCase], 1));
        const result = await runToolContract(echoSearchViolationsTool, { state } as never);
        expect(result.isError).toBeFalsy();
        expect(mockSearchViolations.mock.calls[0]![0]).toMatchObject({ states: expectedStates });
        expect(result.structuredContent).toMatchObject({ effectiveQuery, stateNotice });
        expect(textOf(result.content)).toContain(`> ${stateNotice}`);
      },
    );

    it('keeps stateNotice alongside limitNotice and criminal/continuation notice without clobbering', async () => {
      mockSearchViolations.mockResolvedValue({
        ...servicePage([waCase], 3000),
        nextOffset: 2000,
        filedDateRange: { start: '2024-01-01', end: '2026-12-07' },
      });
      const result = await runToolContract(echoSearchViolationsTool, {
        state: 'Washington',
        date_filed_start: '2024-01-01',
        limit: 5000,
      });
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toMatchObject({
        stateNotice: 'state "Washington" read as WA',
        limitNotice: expect.stringContaining('cap of 2000'),
        notice: expect.stringContaining('Criminal cases are excluded'),
        nextOffset: 2000,
      });
      expect((result.structuredContent as { notice?: string }).notice).toContain('offset 2000');
      const text = textOf(result.content);
      expect(text).toContain('> state "Washington" read as WA');
      expect(text).toContain('cap of 2000');
      expect(text).toContain('Criminal cases are excluded');
      expect(text).toContain('offset 2000');
    });
  });

  describe('regression #73: state and ZIP lists', () => {
    const sent = () => mockSearchViolations.mock.calls[0]![0] as Record<string, unknown>;

    it.each([
      ['an array', ['RI', 'DE']],
      ['a comma-joined string', 'RI, DE'],
      ['a JSON-stringified array', '["RI","DE"]'],
      ['a lowercase list with a repeat', ['ri', 'de', 'RI']],
    ])(
      'sends state as %s once per code, and echoes state=RI,DE on both surfaces',
      async (_, state) => {
        mockSearchViolations.mockResolvedValue(servicePage([waCase], 2379));
        const result = await runToolContract(echoSearchViolationsTool, { state } as never);
        expect(result.isError).toBeFalsy();
        expect(sent()).toMatchObject({ states: ['RI', 'DE'] });
        expect(result.structuredContent).toMatchObject({ effectiveQuery: 'state=RI,DE' });
        const text = result.content
          .map((block) => (block.type === 'text' ? block.text : ''))
          .join('');
        expect(text).toContain('`state=RI,DE`');
      },
    );

    it('sends a ZIP list as first five digits beside a state list', async () => {
      mockSearchViolations.mockResolvedValue(servicePage([waCase], 174));
      const result = await runToolContract(echoSearchViolationsTool, {
        state: ['WA', 'OR'],
        zip_code: ['98108-1234', '97201'],
      } as never);
      expect(sent()).toMatchObject({ states: ['WA', 'OR'], zipCodes: ['98108', '97201'] });
      expect(result.structuredContent).toMatchObject({
        effectiveQuery: 'state=WA,OR; zip_code=98108,97201',
      });
    });

    it.each([
      ['a 101st state', { state: Array.from({ length: 101 }, (_, i) => `${i % 10}${i % 9}`) }],
      ['a 301st ZIP', { zip_code: Array.from({ length: 301 }, (_, i) => String(10000 + i)) }],
    ])('rejects %s before any request', async (_, args) => {
      const result = await runToolContract(echoSearchViolationsTool, args as never);
      expect(result.isError).toBe(true);
      expect(mockSearchViolations).not.toHaveBeenCalled();
    });

    it('reads an empty list as omitted, so the search still needs a state or ZIP', async () => {
      const result = await runToolContract(echoSearchViolationsTool, {
        state: [],
        zip_code: ' , ',
      } as never);
      expect(result.isError).toBe(true);
      expect(result.structuredContent).toMatchObject({
        error: { data: { reason: 'no_geographic_filter' } },
      });
      expect(mockSearchViolations).not.toHaveBeenCalled();
    });
  });

  describe('regression #53: offset and nextOffset', () => {
    it('passes offset through and returns nextOffset with guidance when more cases follow', async () => {
      mockSearchViolations.mockResolvedValue(servicePage([waCase], 24263, { nextOffset: 200 }));
      const result = await runToolContract(echoSearchViolationsTool, {
        state: 'TX',
        limit: 100,
        offset: 100,
      });
      expect(mockSearchViolations).toHaveBeenCalledWith(
        expect.objectContaining({ states: ['TX'], limit: 100, offset: 100 }),
        expect.anything(),
      );
      expect(result.structuredContent).toMatchObject({
        totalCount: 24263,
        nextOffset: 200,
        notice: 'More records follow; call again with offset 200 to continue.',
      });
      const text = result.content
        .map((block) => (block.type === 'text' ? block.text : ''))
        .join('');
      expect(text).toContain('**Next offset:** 200');
      expect(text).toContain('Query: `state=TX`');
    });

    it('regression #78: serves limit 1000 as asked, with no notice', async () => {
      mockSearchViolations.mockResolvedValue(servicePage([waCase], 1));
      const ctx = createMockContext({ errors: echoSearchViolationsTool.errors });
      const input = echoSearchViolationsTool.input.parse({ state: 'WA', limit: 1000 });
      await echoSearchViolationsTool.handler(input, ctx);
      expect(mockSearchViolations).toHaveBeenCalledWith(
        expect.objectContaining({ limit: 1000 }),
        ctx,
      );
      expect(getEnrichment(ctx)).not.toHaveProperty('limitNotice');
    });

    it('regression #78: clamps a limit above 2,000 to 2,000 with a notice', async () => {
      mockSearchViolations.mockResolvedValue(servicePage([waCase], 1));
      const ctx = createMockContext({ errors: echoSearchViolationsTool.errors });
      const input = echoSearchViolationsTool.input.parse({ state: 'TX', limit: 5000 });
      await echoSearchViolationsTool.handler(input, ctx);
      expect(mockSearchViolations).toHaveBeenCalledWith(
        expect.objectContaining({ limit: 2000 }),
        ctx,
      );
      expect(getEnrichment(ctx)).toMatchObject({
        limitNotice:
          "limit 5000 is above this tool's cap of 2000, so at most 2000 records were returned.",
      });
      expect(echoSearchViolationsTool.input.safeParse({ state: 'TX', limit: 5001 }).success).toBe(
        true,
      );
    });

    it('regression #78: never asks ECHO for more rows than its 5,000-row responseset maximum', async () => {
      mockSearchViolations.mockResolvedValue(servicePage([waCase], 1));
      await runToolContract(echoSearchViolationsTool, {
        state: 'TX',
        limit: Number.MAX_SAFE_INTEGER,
      });
      const [params] = mockSearchViolations.mock.calls[0]!;
      expect(params.limit).toBeLessThanOrEqual(5000);
    });

    it('regression #78: returns 25 cases when limit is omitted', async () => {
      mockSearchViolations.mockResolvedValue(servicePage([waCase], 1));
      await runToolContract(echoSearchViolationsTool, { state: 'TX' });
      expect(mockSearchViolations).toHaveBeenCalledWith(
        expect.objectContaining({ limit: 25 }),
        expect.anything(),
      );
    });

    it('answers an offset past the end with an empty page, the match count, and no nextOffset', async () => {
      mockSearchViolations.mockResolvedValue(servicePage([], 24263));
      const ctx = createMockContext({ errors: echoSearchViolationsTool.errors });
      const input = echoSearchViolationsTool.input.parse({ state: 'TX', offset: 30000 });
      const result = await echoSearchViolationsTool.handler(input, ctx);
      expect(result).toEqual({
        cases: [],
        totalCount: 24263,
        message:
          'offset 30000 is past the last of the 24263 matching cases; call again with a smaller offset.',
      });
      expect(getEnrichment(ctx)).not.toHaveProperty('nextOffset');
    });

    it('joins the continuation guidance to the criminal-exclusion notice', async () => {
      mockSearchViolations.mockResolvedValue(
        servicePage([waCase], 87, {
          nextOffset: 50,
          filedDateRange: { start: '2024-01-01', end: '2024-12-31' },
        }),
      );
      const ctx = createMockContext({ errors: echoSearchViolationsTool.errors });
      const input = echoSearchViolationsTool.input.parse({
        state: 'WA',
        date_filed_start: '2024-01-01',
        date_filed_end: '2024-12-31',
      });
      await echoSearchViolationsTool.handler(input, ctx);
      expect(getEnrichment(ctx)).toMatchObject({
        nextOffset: 50,
        notice: `${CRIMINAL_EXCLUSION_NOTICE} More records follow; call again with offset 50 to continue.`,
      });
    });
  });

  describe('regression #97: sort_by on enforcement cases', () => {
    it.each(['federal_penalty', 'date_filed'] as const)(
      'forwards sort_by=%s to service and echoes it in effectiveQuery',
      async (sortBy) => {
        mockSearchViolations.mockResolvedValue(servicePage([waCase], 494));
        const result = await runToolContract(echoSearchViolationsTool, {
          state: 'LA',
          sort_by: sortBy,
        });
        expect(result.isError).toBeFalsy();
        expect(mockSearchViolations).toHaveBeenCalledWith(
          expect.objectContaining({ states: ['LA'], sortBy }),
          expect.anything(),
        );
        expect(result.structuredContent).toMatchObject({
          effectiveQuery: `state=LA; sort_by=${sortBy}`,
        });
      },
    );

    it('omits sort_by when unset and rejects unknown values at the schema', async () => {
      mockSearchViolations.mockResolvedValue(servicePage([waCase], 1));
      const result = await runToolContract(echoSearchViolationsTool, { state: 'LA' });
      expect(mockSearchViolations.mock.calls[0]![0]).not.toHaveProperty('sortBy');
      expect(result.structuredContent).toMatchObject({ effectiveQuery: 'state=LA' });
      expect(
        echoSearchViolationsTool.input.safeParse({ state: 'LA', sort_by: 'case_id' }).success,
      ).toBe(false);
    });
  });

  describe('regression #99: registry_id filter and facility cross-references', () => {
    it('checks a long registry_id in time linear in its length', () => {
      const schema = echoSearchViolationsTool.input.shape.registry_id;
      expectLinearCpu((value) => schema.safeParse(value));
    }, 0);

    it('scopes a search with registry_id alone, trims padding, and echoes registry_id=<id>', async () => {
      mockSearchViolations.mockResolvedValue(servicePage([waCase], 31, { nextOffset: 25 }));
      const result = await runToolContract(echoSearchViolationsTool, {
        registry_id: ' 110000506079 ',
      });
      expect(result.isError).toBeFalsy();
      expect(mockSearchViolations).toHaveBeenCalledWith(
        { registryId: '110000506079', caseType: 'all', limit: 25, offset: 0 },
        expect.anything(),
      );
      expect(result.structuredContent).toMatchObject({
        totalCount: 31,
        effectiveQuery: 'registry_id=110000506079',
        nextOffset: 25,
      });
    });

    it('combines registry_id with state, zip_code, program, case_type, filing dates, and sort_by', async () => {
      mockSearchViolations.mockResolvedValue(
        servicePage([waCase], 5, { filedDateRange: { start: '2020-01-01', end: '2026-12-25' } }),
      );
      const result = await runToolContract(echoSearchViolationsTool, {
        registry_id: '110000506079',
        state: 'TX',
        zip_code: '77507',
        program: 'CAA',
        case_type: 'civil',
        date_filed_start: '2020-01-01',
        sort_by: 'federal_penalty',
      });
      expect(result.isError).toBeFalsy();
      expect(mockSearchViolations).toHaveBeenCalledWith(
        expect.objectContaining({
          registryId: '110000506079',
          states: ['TX'],
          zipCodes: ['77507'],
          program: 'CAA',
          caseType: 'civil',
          dateFiledStart: '2020-01-01',
          sortBy: 'federal_penalty',
        }),
        expect.anything(),
      );
      expect(result.structuredContent).toMatchObject({
        effectiveQuery:
          'state=TX; zip_code=77507; registry_id=110000506079; program=CAA; case_type=civil; date_filed_start=2020-01-01; date_filed_end=2026-12-25; sort_by=federal_penalty',
      });
    });

    it('treats blank registry_id as omitted so the scope check still applies', async () => {
      const result = await runToolContract(echoSearchViolationsTool, { registry_id: '   ' });
      expect(result.isError).toBe(true);
      expect(result.structuredContent).toMatchObject({
        error: {
          code: JsonRpcErrorCode.ValidationError,
          data: { reason: 'no_geographic_filter' },
        },
      });
      expect(textOf(result.content)).toContain('registry_id');
      expect(mockSearchViolations).not.toHaveBeenCalled();
    });

    it.each([
      ['program ID', 'TX0000004820100882'],
      ['PWSID', 'WA5300484'],
      ['comma pair', '110000506079,110017848105'],
      ['11 digits', '11000050607'],
      ['13 digits', '1100005060790'],
      ['letters', '11000050607A'],
    ])(
      'rejects invalid registry_id (%s: %s) before any request, pointing to epa_echo_get_facility',
      async (_label, badId) => {
        const result = await runToolContract(echoSearchViolationsTool, { registry_id: badId });
        expect(result.isError).toBe(true);
        expect(textOf(result.content)).toContain('epa_echo_get_facility');
        expect(mockSearchViolations).not.toHaveBeenCalled();
      },
    );

    it('emits a notice on both surfaces when case_type is criminal with registry_id (no dates)', async () => {
      mockSearchViolations.mockResolvedValue(servicePage([], 0));
      const result = await runToolContract(echoSearchViolationsTool, {
        registry_id: '110000506079',
        case_type: 'criminal',
      });
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toMatchObject({
        cases: [],
        totalCount: 0,
        effectiveQuery: 'registry_id=110000506079; case_type=criminal',
        notice: expect.stringContaining('facility ID'),
      });
      expect(textOf(result.content)).toContain('facility ID');
    });

    it('emits no criminal-facility notice for registry_id with case_type civil or all (no dates)', async () => {
      for (const case_type of ['civil', 'all'] as const) {
        mockSearchViolations.mockResolvedValue(servicePage([waCase], 1));
        const result = await runToolContract(echoSearchViolationsTool, {
          registry_id: '110000506079',
          case_type,
        });
        expect(result.isError).toBeFalsy();
        expect(result.structuredContent).not.toHaveProperty('notice');
      }
    });

    it('still rejects case_type criminal + registry_id + filing date as criminal_date_filter before any request', async () => {
      const result = await runToolContract(echoSearchViolationsTool, {
        registry_id: '110000506079',
        case_type: 'criminal',
        date_filed_start: '2020-01-01',
      });
      expect(result.isError).toBe(true);
      expect(result.structuredContent).toMatchObject({
        error: {
          code: JsonRpcErrorCode.ValidationError,
          data: { reason: 'criminal_date_filter' },
        },
      });
      expect(mockSearchViolations).not.toHaveBeenCalled();
    });

    it('cross-references registry_id between epa_echo_search_violations and epa_echo_get_facility', () => {
      expect(echoSearchViolationsTool.description).not.toContain(
        "for a single known facility's enforcement history use epa_echo_get_facility instead",
      );
      expect(echoSearchViolationsTool.description).toContain('registry_id');
      expect(echoGetFacilityTool.description).toContain('epa_echo_search_violations');
      expect(echoGetFacilityTool.description).toContain('five-year');
      expect(echoGetFacilityTool.output.shape.formalActions.description).toContain(
        'epa_echo_search_violations',
      );
      const noGeoError = echoSearchViolationsTool.errors?.find(
        (e) => e.reason === 'no_geographic_filter',
      );
      expect(noGeoError?.when).toContain('registry_id');
      expect(noGeoError?.recovery).toContain('registry_id');
    });
  });
});
