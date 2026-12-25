/**
 * @fileoverview Characterizes EPA domain recovery on both MCP result surfaces.
 * @module tests/maintenance-contracts.test
 */

import type { AppConfig } from '@cyanheads/mcp-ts-core/config';
import type { StorageService } from '@cyanheads/mcp-ts-core/storage';
import { runToolContract } from '@cyanheads/mcp-ts-core/testing';
import MarkdownIt from 'markdown-it';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { airnowGetConditionsTool } from '@/mcp-server/tools/definitions/airnow-get-conditions.tool.js';
import { echoSearchFacilitiesTool } from '@/mcp-server/tools/definitions/echo-search-facilities.tool.js';
import { echoSearchViolationsTool } from '@/mcp-server/tools/definitions/echo-search-violations.tool.js';
import { ejscreenGetScoresTool } from '@/mcp-server/tools/definitions/ejscreen-get-scores.tool.js';
import { superfundSearchSitesTool } from '@/mcp-server/tools/definitions/superfund-search-sites.tool.js';
import { triGetFacilityReleasesTool } from '@/mcp-server/tools/definitions/tri-get-facility-releases.tool.js';
import { triSearchReleasesTool } from '@/mcp-server/tools/definitions/tri-search-releases.tool.js';
import { waterSearchSystemsTool } from '@/mcp-server/tools/definitions/water-search-systems.tool.js';
import { initDmapService } from '@/services/dmap/dmap-service.js';
import { textOf } from './helpers.js';

describe('TRI successful empty-result recovery', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const tools = [
    { tool: triGetFacilityReleasesTool, input: { facility_id: 'NOFACILITY00000' } },
    { tool: triSearchReleasesTool, input: { state: 'WA' } },
  ];

  function emptyDmap() {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-18T12:00:00Z'));
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('[]'));
    initDmapService({} as AppConfig, {} as StorageService);
  }

  for (const { tool, input } of tools) {
    it.each([undefined, 2010, 2024, 2025, 2026, 2027, 2030, 1987])(
      `${tool.name} suggests a changed accepted call, year=%s`,
      async (year) => {
        emptyDmap();
        for (const optional of [false, true]) {
          vi.mocked(fetch).mockImplementation(async () => new Response('[]'));
          const filters = optional
            ? {
                chemical_name: 'NONEXISTENT',
                ...(tool === triSearchReleasesTool && { county: 'NOWHERE' }),
              }
            : {};
          const call = await runToolContract(tool, {
            ...input,
            ...filters,
            ...(year !== undefined && { year }),
          });
          expect(call.isError).toBeFalsy();
          const structured = call.structuredContent as { releases: unknown[]; message: string };
          expect(structured.releases).toEqual([]);
          expect(structured.message).toContain('No TRI releases found');
          const guidance = structured.message.slice(
            structured.message.indexOf('Reports for a year are due'),
          );
          expect(guidance).toContain(
            'Reports for a year are due the following July 1; omit year for the newest available.',
          );
          const nextYear = year === undefined ? undefined : Math.min(year - 1, 2025);
          if (nextYear !== undefined && nextYear >= 1987)
            expect(guidance).toContain(`try year ${nextYear}`);
          else expect(guidance).not.toMatch(/try year \d+/i);
          if (year !== undefined) expect(guidance).not.toContain(`try year ${year}`);
          expect(guidance.includes('Remove chemical_name')).toBe(optional);
          if (tool === triSearchReleasesTool)
            expect(guidance.includes('Remove county')).toBe(optional);
          else expect(guidance).toContain('triFacilityIds');
          const text = textOf(call.content);
          const renderedText = new MarkdownIt()
            .parse(text, {})
            .flatMap((token) => token.children ?? [])
            .filter((token) => token.type === 'text')
            .map((token) => token.content)
            .join('\n');
          expect(renderedText).toContain(structured.message);
        }
      },
    );

    it(`${tool.name} uses UTC calendar year at the Jan 1 UTC boundary`, async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2027-01-01T00:30:00Z'));
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('[]'));
      initDmapService({} as AppConfig, {} as StorageService);

      const call = await runToolContract(tool, { ...input, year: 2027 });

      expect(call.isError).toBeFalsy();
      const structured = call.structuredContent as { message: string };
      expect(structured.message).toContain('try year 2026');
      expect(textOf(call.content)).toContain('try year 2026');
    });

    it(`${tool.name} declares no unreachable no_releases_found reason`, () => {
      expect(tool.errors?.map((entry) => entry.reason)).not.toContain('no_releases_found');
    });

    it.each([1986, 2031])(
      `${tool.name} keeps invalid year %s outside the handler`,
      async (year) => {
        const request = vi.spyOn(globalThis, 'fetch');
        const call = await runToolContract(tool, { ...input, year });
        expect(call.isError).toBe(true);
        expect(call.structuredContent).toMatchObject({ error: { code: -32602 } });
        expect(request).not.toHaveBeenCalled();
        expect(textOf(call.content)).toContain('year');
      },
    );
  }
});

describe('EPA domain recovery contracts', () => {
  const cases = [
    { tool: echoSearchFacilitiesTool, input: {}, reason: 'no_geographic_filter' },
    { tool: echoSearchFacilitiesTool, input: { latitude: 0 }, reason: 'incomplete_proximity' },
    { tool: superfundSearchSitesTool, input: {}, reason: 'no_location_filter' },
    {
      tool: superfundSearchSitesTool,
      input: { latitude: 0, longitude: 0 },
      reason: 'radius_required',
    },
    { tool: echoSearchViolationsTool, input: {}, reason: 'no_geographic_filter' },
    { tool: waterSearchSystemsTool, input: {}, reason: 'no_geographic_filter' },
    { tool: airnowGetConditionsTool, input: {}, reason: 'no_location' },
    {
      tool: airnowGetConditionsTool,
      input: { zip_code: '98101', forecast_date: '2026-10-08' },
      reason: 'forecast_date_needs_forecast_mode',
    },
    {
      tool: ejscreenGetScoresTool,
      input: { latitude: 0, longitude: 0, distance: 16 },
      reason: 'buffer_too_large',
    },
  ];

  it.each(cases)(
    '$tool.name preserves $reason and its declared recovery',
    async ({ tool, input, reason }) => {
      const result = await runToolContract(tool, input);
      const hint = tool.errors?.find((entry) => entry.reason === reason)?.recovery;
      expect(hint).toBeDefined();
      expect(result.isError).toBe(true);
      expect(result.structuredContent).toMatchObject({
        error: { code: -32007, data: { reason, recovery: { hint } } },
      });
      const text = textOf(result.content);
      expect(text).toContain(reason);
      expect(text).toContain(hint);
    },
  );
});
