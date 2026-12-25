/**
 * @fileoverview Tool for searching drinking water systems (SDWIS) by state, ZIP code, county
 * served, or system name, optionally only those ECHO reports with a current SDWA violation.
 * @module mcp-server/tools/definitions/water-search-systems.tool
 */

import { tool, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { escapeMarkdownInline } from '@cyanheads/mcp-ts-core/utils';
import {
  beginsWithTerm,
  containsTerm,
  echoQuery,
  effectiveQueryEnrichment,
  equalsTerm,
} from '@/mcp-server/tools/effective-query.js';
import { formatHeading } from '@/mcp-server/tools/format-heading.js';
import { formatNotice } from '@/mcp-server/tools/format-notice.js';
import {
  invalidStateError,
  normalizeState,
  normalizeZip,
  optionalStateSchema,
  optionalZipSchema,
  stateNoticeEnrichment,
  stateNoticeTrailer,
} from '@/mcp-server/tools/input-formats.js';
import {
  clampLimit,
  continueGuidance,
  earlyStopEmptyMessage,
  limitSchema,
  offsetSchema,
  pagingEnrichment,
  pagingTrailer,
  pastEndSuffix,
} from '@/mcp-server/tools/paging.js';
import { stripCountySuffix } from '@/services/county-name.js';
import { getDmapService, placeVariantQualifier } from '@/services/dmap/dmap-service.js';
import { getEchoService } from '@/services/echo/echo-service.js';

/**
 * Most systems one call returns, set by has_violation's fan-out: a ZIP or county check reads
 * 1,000 systems, and a state walk at 1,000 is at most six serial 200-PWSID reads.
 */
const SEARCH_CAP = 1000;

export const waterSearchSystemsTool = tool('epa_water_search_systems', {
  title: 'Search Drinking Water Systems',
  description:
    "Drinking water (SDWIS): Search public water systems by state, ZIP code, county served, or system name. Returns system name, PWSID, population served, primary water source, and activity status, in PWSID order; page through a large match with offset and nextOffset. zip_code matches a system's address of record, often an owner's or operator's office far from the area it serves; county (with state) finds the systems serving an area. With has_violation, returns only systems with a current SDWA violation in EPA's ECHO, which applies EPA's Enforcement Response Policy, so it flags fewer systems than SDWIS's unresolved violation records. At least one of state, zip_code, or name is required. Pass a returned pwsid as registry_id to epa_echo_get_facility for the system's drinking-water violations: contaminant, measured level, MCL, status, and enforcement actions.",
  annotations: { readOnlyHint: true, openWorldHint: true, idempotentHint: true },

  input: z.object({
    state: optionalStateSchema(
      '2-letter US state or territory code (e.g. "WA", "CA"), or an EPA region code 01–10 or NN for tribal systems, whose primacy agency is the EPA region or Navajo Nation',
    ),
    zip_code: optionalZipSchema(
      "5-digit ZIP code of the water system's address of record — often its owner's or operator's office, which can be far from the area the system serves. Matches stored ZIP+4s within it; a ZIP+4 searches its 5-digit ZIP. Use county for the systems serving an area.",
    ),
    county: z
      .string()
      .max(4094)
      .optional()
      .describe(
        'County the system serves, e.g. "King"; requires state. Case-insensitive whole-entry match after dropping County/Parish/Borough/City and Borough/Census Area/Municipality ("Harris" excludes Harrison, "St. Louis" excludes St. Louis city) and folding accents, curly quotes, dashes, spacing, punctuation, and St./Saint or Ste./Sainte variants.',
      ),
    name: z
      .string()
      .max(4094)
      .optional()
      .describe(
        'System name (partial match, case-insensitive), alone or with any other filter. SDWIS stores registered names (often "FLINT, CITY OF"), so one distinctive word finds more than a full name. Folds Latin accents, curly quotes, Unicode dashes, and repeated spaces.',
      ),
    has_violation: z
      .boolean()
      .optional()
      .describe(
        "When true, return only systems with a current SDWA violation in EPA's ECHO, its compliance status for the system, which clears violations SDWIS still lists as unresolved. Works with state, zip_code, county, name, or a combination.",
      ),
    pws_type: z
      .enum(['community', 'non-transient', 'transient'])
      .optional()
      .describe(
        'Filter by public water system type: community=permanent residences, non-transient=regular non-residents (schools, businesses), transient=occasional users (campgrounds)',
      ),
    active_only: z
      .boolean()
      .default(false)
      .describe(
        'When true, return only systems SDWIS lists as active (activity code A). The default false also returns inactive systems and ones changed to non-public.',
      ),
    limit: limitSchema({ cap: SEARCH_CAP, defaultLimit: 25, noun: 'systems' }),
    offset: offsetSchema('systems'),
  }),

  output: z.object({
    systems: z
      .array(
        z
          .object({
            pwsid: z.string().describe('Public water system ID'),
            name: z.string().describe('System name'),
            state: z
              .string()
              .optional()
              .describe(
                'Primacy agency: state code, or EPA region 01–10 or NN for a tribal system',
              ),
            city: z
              .string()
              .optional()
              .describe(
                "Of the address of record, often an owner's or operator's office, not the area served",
              ),
            zip: z.string().optional().describe('Of the address of record, which zip_code matches'),
            type: z
              .string()
              .optional()
              .describe(
                'CWS community, NTNCWS non-transient non-community, TNCWS transient non-community',
              ),
            populationServed: z.number().optional().describe('Estimated'),
            primarySourceCode: z
              .string()
              .optional()
              .describe('Such as GW groundwater or SW surface water'),
            hasViolation: z
              .boolean()
              .optional()
              .describe(
                'True when ECHO reports a current SDWA violation; only on has_violation searches',
              ),
            isActive: z.boolean().optional().describe('Whether currently active'),
          })
          .describe('One water system'),
      )
      .describe('Matching systems, PWSID order'),
    totalCount: z
      .number()
      .optional()
      .describe(
        "Matches before limit and offset; present only when the call saw the whole match (offset 0 and no nextOffset, or a state has_violation search over ECHO's full violator list).",
      ),
    message: z.string().optional().describe('Recovery hint on an empty result; absent otherwise.'),
  }),

  enrichment: {
    ...effectiveQueryEnrichment,
    ...pagingEnrichment,
    ...stateNoticeEnrichment,
    guidance: z
      .string()
      .optional()
      .describe('Present when more systems may follow: the continuing offset.'),
    notice: z
      .string()
      .optional()
      .describe(
        'Present when a check stopped early (a ZIP, county, or name has_violation check hit 1,000 systems, or a county/name walk hit its read limit); nextOffset continues.',
      ),
  },
  enrichmentTrailer: {
    ...pagingTrailer,
    ...stateNoticeTrailer,
    guidance: { render: formatNotice },
    notice: { render: formatNotice },
  },

  errors: [
    {
      reason: 'no_geographic_filter',
      code: JsonRpcErrorCode.ValidationError,
      when: 'None of state, zip_code, or name was given.',
      recovery:
        'Provide at least one of state, zip_code, or name to search drinking water systems.',
    },
    {
      reason: 'county_requires_state',
      code: JsonRpcErrorCode.ValidationError,
      when: 'county without state.',
      recovery:
        'Add state, the 2-letter code of the state the county is in, e.g. state "WA" with county "King".',
    },
    invalidStateError,
    {
      reason: 'unmatchable_filter',
      code: JsonRpcErrorCode.ValidationError,
      when: 'county or name has no letter or digit.',
      recovery:
        'Include a letter or digit in county or name, or search by state or zip_code alone.',
      thrownBy: 'service',
    },
    {
      reason: 'filter_too_long',
      code: JsonRpcErrorCode.ValidationError,
      when: 'county or name makes the request too long.',
      recovery: 'Shorten county or name to a distinctive part of it and retry.',
      thrownBy: 'service',
    },
  ],

  async handler(input, ctx) {
    const { state, notice: stateNotice } = normalizeState(input.state);
    const zipCode = normalizeZip(input.zip_code);
    const county = input.county?.trim() ? stripCountySuffix(input.county) : undefined;
    const name = input.name?.trim() || undefined;
    if (county && !state) {
      throw ctx.fail(
        'county_requires_state',
        "county requires state: add state, the 2-letter code of the county's state.",
      );
    }
    if (!state && !zipCode && !name) {
      throw ctx.fail(
        'no_geographic_filter',
        'At least one of state, zip_code, or name is required.',
      );
    }
    const { limit, notice: limitNotice } = clampLimit(input.limit, SEARCH_CAP, {
      tool: 'epa_water_search_systems',
    });
    if (limitNotice) ctx.enrich({ limitNotice });
    if (stateNotice) ctx.enrich({ stateNotice });

    ctx.log.info('epa_water_search_systems', {
      state,
      zip: zipCode,
      county,
      name,
      hasViolation: input.has_violation,
      type: input.pws_type,
      activeOnly: input.active_only,
      offset: input.offset,
    });

    const page = await getDmapService().searchWaterSystems(
      {
        ...(state && { state }),
        ...(zipCode && { zipCode }),
        ...(county && { county }),
        ...(name && { name }),
        ...(input.pws_type && { pwsType: input.pws_type }),
        ...(input.active_only && { activeOnly: true }),
        ...(input.has_violation && {
          currentViolators: (scope, budget) =>
            getEchoService().findCurrentSdwViolators(scope, ctx, budget),
        }),
        offset: input.offset,
        limit,
      },
      ctx,
    );
    const systems = page.items;

    ctx.log.info('epa_water_search_systems completed', { count: systems.length });
    const countyQualifier = county ? placeVariantQualifier(county) : undefined;
    echoQuery(ctx, [
      state && equalsTerm('state', state),
      zipCode && beginsWithTerm('zip_code', zipCode),
      county &&
        equalsTerm(
          'county',
          countyQualifier ? `${county.toUpperCase()}, ${countyQualifier}` : county.toUpperCase(),
        ),
      name && containsTerm('name', name),
      input.pws_type && equalsTerm('pws_type', input.pws_type),
      input.active_only && equalsTerm('active_only', true),
      input.has_violation && equalsTerm('has_violation', 'true, current SDWA violation per ECHO'),
    ]);
    if (page.nextOffset !== undefined) {
      ctx.enrich({ nextOffset: page.nextOffset, guidance: continueGuidance(page.nextOffset) });
    }
    const matched = page.totalCount !== undefined && { totalCount: page.totalCount };

    if (systems.length === 0) {
      if (input.offset > 0) {
        return {
          systems: [],
          ...matched,
          message: `No water systems found at offset ${input.offset}${pastEndSuffix(page.nextOffset, 'search', 'systems')}`,
        };
      }
      if (page.nextOffset !== undefined) {
        return {
          systems: [],
          ...matched,
          message: earlyStopEmptyMessage('water systems matched', page.nextOffset, 'systems'),
        };
      }
      const hints: string[] = [];
      if (input.has_violation) {
        hints.push('Remove has_violation to include systems without a current violation.');
      }
      if (name) {
        hints.push(
          state || zipCode
            ? 'Try one distinctive word from the system name, or remove name to widen the search.'
            : 'Try one distinctive word from the system name, or search by state or zip_code.',
        );
      }
      if (county) hints.push("Check the county's spelling, or remove county to search the state.");
      if (zipCode) {
        hints.push(
          "zip_code matches a system's address of record, not the area it serves; try county with state.",
        );
      }
      if (input.active_only) hints.push('Remove active_only to include inactive systems.');
      if (input.pws_type) hints.push('Remove pws_type to include every system type.');
      if (state) {
        hints.push(
          'Check the state code: tribal systems file under their EPA region code (01–10 or NN), not the state they sit in.',
        );
      }
      return { systems: [], ...matched, message: `No water systems found. ${hints.join(' ')}` };
    }

    return { systems, ...matched };
  },

  format: (result) => {
    const lines: string[] = [];
    lines.push(`## Drinking Water Systems`);
    lines.push(
      result.totalCount === undefined
        ? `**Returned:** ${result.systems.length}`
        : `**Total Found:** ${result.totalCount} | **Returned:** ${result.systems.length}`,
    );
    if (result.message) lines.push(`\n> ${escapeMarkdownInline(result.message)}`);

    for (const s of result.systems) {
      const violationFlag = s.hasViolation === true ? ' ⚠️ CURRENT VIOLATION' : '';
      lines.push(`\n### ${formatHeading(s.name)}${violationFlag}`);
      lines.push(`**PWSID:** ${escapeMarkdownInline(s.pwsid)}`);
      const location = [s.city, s.state, s.zip].filter(Boolean).join(', ');
      if (location) lines.push(`**Location:** ${escapeMarkdownInline(location)}`);
      if (s.type) lines.push(`**Type:** ${escapeMarkdownInline(s.type)}`);
      if (s.populationServed !== undefined)
        lines.push(`**Population Served:** ${s.populationServed.toLocaleString()}`);
      if (s.primarySourceCode)
        lines.push(`**Primary Source:** ${escapeMarkdownInline(s.primarySourceCode)}`);
      if (s.hasViolation !== undefined)
        lines.push(`**Current Violation:** ${s.hasViolation ? 'Yes' : 'No'}`);
      if (s.isActive !== undefined) lines.push(`**Active:** ${s.isActive ? 'Yes' : 'No'}`);
    }

    return [{ type: 'text', text: lines.join('\n') }];
  },
});
