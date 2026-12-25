/**
 * @fileoverview Tool for searching EPA-regulated facilities by location, county, facility name,
 * NAICS code, program, or compliance status, one page at a time.
 * @module mcp-server/tools/definitions/echo-search-facilities.tool
 */

import { tool, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { escapeMarkdownInline } from '@cyanheads/mcp-ts-core/utils';
import {
  distanceMilesField,
  formatDistanceLine,
  roundMiles,
} from '@/mcp-server/tools/distance-field.js';
import {
  beginsWithTerm,
  echoQuery,
  effectiveQueryEnrichment,
  equalsTerm,
} from '@/mcp-server/tools/effective-query.js';
import { dollars } from '@/mcp-server/tools/format-dollars.js';
import { formatHeading } from '@/mcp-server/tools/format-heading.js';
import { formatLbs } from '@/mcp-server/tools/format-lbs.js';
import { formatLocationLines } from '@/mcp-server/tools/format-location.js';
import { formatNotice } from '@/mcp-server/tools/format-notice.js';
import {
  normalizeStateList,
  normalizeZipList,
  stateListSchema,
  stateNoticeEnrichment,
  stateNoticeTrailer,
  zipListSchema,
} from '@/mcp-server/tools/input-formats.js';
import {
  clampLimit,
  continueGuidance,
  limitSchema,
  offsetSchema,
  pagingEnrichment,
  pagingTrailer,
} from '@/mcp-server/tools/paging.js';
import { stripCountySuffix } from '@/services/county-name.js';
import {
  foldEchoAccents,
  formatEchoPlaceParam,
  getEchoService,
} from '@/services/echo/echo-service.js';
import { greatCircleMiles } from '@/services/great-circle.js';

/**
 * Default and most facilities one call returns. A facility runs 385–397 B of structuredContent and
 * 261–275 B of content[] (TX), so a full page of 2,500 stays near 1 MB; ECHO serves at most 5,000.
 */
const SEARCH_PAGE = { defaultLimit: 25, cap: 2500 } as const;

/*
 * Advertised patterns accept every form the handler answers: surrounding whitespace is trimmed and
 * a blank value reads as omitted. Each is linear: no two adjacent quantified parts match the same
 * character.
 */
const COUNTY_FIPS_PATTERN = /^\s*(?:\d{5}\s*)?$/;
const NAICS_PATTERN = /^\s*(?:\d{2,6}\s*)?$/;
const NO_COMMA_PATTERN = /^[^,]*$/;
const HAS_ALNUM = /[\p{L}\p{N}]/u;

/** True when `text` contains any non-ASCII code unit (the only inputs `foldEchoAccents` can wildcard). */
function hasNonAscii(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) > 0x7f) return true;
  }
  return false;
}

/** Words ECHO's `p_fn` tokenizer ignores when they make up the entire `facility_name`. */
const ECHO_IGNORED_NAME_WORDS = new Set([
  'inc',
  'co',
  'company',
  'corp',
  'corporation',
  'llc',
  'ltd',
  'incorporated',
  'and',
]);

/**
 * True when every whitespace-delimited word in `trimmed` (dropping standalone `&` and stripping
 * at most one trailing `.` per word, case-insensitive) is in ECHO's 9-word stoplist. Single-pass
 * linear scan returning early on the first non-ignored word.
 */
function isIgnoredFacilityName(trimmed: string): boolean {
  let hasWord = false;
  const nonSpace = /\S+/g;
  for (let match = nonSpace.exec(trimmed); match !== null; match = nonSpace.exec(trimmed)) {
    const word = match[0];
    if (word === '&') continue;
    hasWord = true;
    const bare = word.endsWith('.') ? word.slice(0, -1) : word;
    if (!ECHO_IGNORED_NAME_WORDS.has(bare.toLowerCase())) return false;
  }
  return hasWord;
}

/** Spelling-variant notice for an ECHO `city` or `county` St./Saint rewrite. */
function echoPlaceSpellingNotice(
  field: 'city' | 'county',
  raw: string | undefined,
  fmt: ReturnType<typeof formatEchoPlaceParam> | undefined,
): string | undefined {
  if (!fmt?.alternate || !raw) return undefined;
  const suffix = `ECHO also records facilities under "${fmt.alternate}" — search ${field} "${fmt.alternate}" separately to include them.`;
  return fmt.rewritten
    ? `${field} "${raw}" was searched as ${fmt.value} (matching St. and St); ${suffix}`
    : suffix;
}

export const echoSearchFacilitiesTool = tool('epa_echo_search_facilities', {
  title: 'Search EPA Facilities',
  description:
    'ECHO: Search EPA-regulated facilities by location, county, facility name, NAICS industry code, environmental program, or compliance status across CAA, CWA, RCRA, TRI, and SDWA, optionally sorted by total penalties, TRI on-site releases, or noncompliance quarters. Returns facility name, EPA Registry ID, coordinates, county FIPS code, per-program registration flags, TRI facility IDs, three-year noncompliance quarters, five-year inspection and penalty totals, and TRI total and on-site release totals. Registry IDs returned here feed epa_echo_get_facility; TRI facility IDs feed epa_tri_get_facility_releases. Supports proximity search via latitude + longitude + radius_miles, whose rows add distanceMiles from that point. At least one geographic filter (zip_code, state, city, county_fips, or a complete latitude+longitude+radius_miles triple) is required — unscoped searches time out. Page past limit with offset and nextOffset.',
  annotations: { readOnlyHint: true, openWorldHint: true, idempotentHint: true },

  input: z.object({
    zip_code: zipListSchema(
      '5-digit ZIP codes to search within, matching any of them; a ZIP+4 such as "98108-1234" searches its first five digits',
    ),
    state: stateListSchema(
      '2-letter state or territory codes (e.g. "WA", "PR"), case-insensitive, matching any of them. Required with county. ECHO also files facilities under codes outside the USPS set, such as DM for offshore Gulf of Mexico platforms; any 2-character code is searched as written.',
    ),
    city: z
      .string()
      .optional()
      .describe(
        'City name, case-insensitive prefix match ("TACOMA", or "SEAT" for SEATTLE and SEATAC). Accented Latin letters match via wildcard; separate-word St./St searches ST% (check notice for Saint). Pair with state.',
      ),
    county: z
      .string()
      .optional()
      .describe(
        'County name, case-insensitive prefix match after dropping County/Parish/Borough/City and Borough/Census Area/Municipality ("King County" searches KING; KING in VA also matches KING GEORGE). Accented Latin letters match via wildcard; St./St searches ST% (check notice for Saint). Requires state. Covers registrations county_fips omits.',
      ),
    county_fips: z
      .string()
      .regex(COUNTY_FIPS_PATTERN, 'Expected a 5-digit county FIPS code such as "53033".')
      .optional()
      .describe(
        '5-digit county FIPS code, state + county (e.g. "53033" for King County, WA); matches it exactly and scopes a search on its own. Leaves out registrations with no program record, which county includes.',
      ),
    facility_name: z
      .string()
      .regex(
        NO_COMMA_PATTERN,
        'facility_name cannot contain a comma: ECHO reads a comma as a list separator.',
      )
      .optional()
      .describe(
        'Facility name words, case-insensitive: every word must appear as a whole word, in any order, in a name ECHO records for the facility, so "BOEING" matches BOEING PLANT 2 and "OEING" matches nothing. Accented Latin letters match via wildcard. A match can come from another name ECHO records for the facility. No commas. Pair with a geographic filter.',
      ),
    naics: z
      .string()
      .regex(NAICS_PATTERN, 'Expected a NAICS code of 2 to 6 digits, such as "3364" or "336411".')
      .optional()
      .describe(
        'NAICS industry code, 2–6 digits; fewer than six match every code that begins with them ("3364" for aerospace product and parts manufacturing). Pair with a geographic filter.',
      ),
    latitude: z
      .number()
      .min(-90)
      .max(90)
      .optional()
      .describe(
        'Latitude in decimal degrees. Pair with longitude and radius_miles for proximity search.',
      ),
    longitude: z
      .number()
      .min(-180)
      .max(180)
      .optional()
      .describe(
        'Longitude in decimal degrees. Pair with latitude and radius_miles for proximity search.',
      ),
    radius_miles: z
      .number()
      .positive()
      .max(100)
      .optional()
      .describe(
        'Search radius in miles around the given latitude/longitude (max 100). Requires latitude and longitude.',
      ),
    active_only: z
      .boolean()
      .optional()
      .describe('When true, return only facilities with an active permit'),
    programs: z
      .array(z.enum(['CAA', 'CWA', 'RCRA', 'TRI', 'SDWA']))
      .max(1)
      .optional()
      .describe(
        'Restrict results to facilities registered in one environmental program — ECHO filters on a single program per search, so pass one value. CAA=air, CWA=water, RCRA=hazardous waste, TRI=toxic releases, SDWA=drinking water.',
      ),
    has_violation: z
      .boolean()
      .optional()
      .describe(
        'When true, return only facilities with at least one program in significant noncompliance (complianceStatus "Significant Violation")',
      ),
    sort_by: z
      .enum(['total_penalties', 'tri_on_site_releases', 'quarters_in_noncompliance'])
      .optional()
      .describe(
        'Sort highest first: total_penalties, tri_on_site_releases, or quarters_in_noncompliance. Omit for ECHO default order.',
      ),
    limit: limitSchema({ ...SEARCH_PAGE, noun: 'facilities' }),
    offset: offsetSchema('facilities'),
  }),

  output: z.object({
    facilities: z
      .array(
        z
          .object({
            registryId: z
              .string()
              .describe('FRS Registry ID; pass it as registry_id to epa_echo_get_facility'),
            name: z.string().describe('Facility name'),
            street: z.string().optional().describe('Street address'),
            city: z.string().optional().describe('City'),
            state: z.string().optional().describe('State code'),
            zip: z.string().optional().describe('ZIP code'),
            county: z.string().optional().describe('County name'),
            fipsCode: z.string().optional().describe('5-digit county FIPS code'),
            latitude: z.number().optional().describe('Decimal degrees'),
            longitude: z.number().optional().describe('Decimal degrees'),
            distanceMiles: distanceMilesField,
            complianceStatus: z.string().optional().describe('ECHO compliance status'),
            programs: z
              .object({
                air: z.boolean().describe('Has an ICIS-Air (CAA) record'),
                water: z.boolean().describe('Has an ICIS-NPDES (CWA) permit record'),
                rcra: z.boolean().describe('Has an RCRA handler record'),
                tri: z
                  .boolean()
                  .describe(
                    'triFacilityIds is non-empty, whether or not it reported in the latest year',
                  ),
                sdwa: z.boolean().describe('Has an SDWA water system record'),
              })
              .describe('Flags for the programs the programs filter selects'),
            triFacilityIds: z
              .array(z.string())
              .describe(
                "15-character IDs in ECHO's order, not reporting-year order; pass one as facility_id to epa_tri_get_facility_releases. Several mean successive operators.",
              ),
            triReleasesTransfersInLbs: z
              .number()
              .optional()
              .describe(
                "TRI releases and transfers in pounds, ECHO's latest TRI year; for per-chemical detail pass a triFacilityIds entry, not the Registry ID, to epa_tri_get_facility_releases",
              ),
            triOnSiteReleasesInLbs: z
              .number()
              .optional()
              .describe("TRI on-site releases in pounds, ECHO's latest TRI year"),
            quartersInNoncompliance: z
              .number()
              .optional()
              .describe('Quarters with noncompliance of the last 12'),
            inspectionCount: z.number().optional().describe('Last five years, all programs'),
            totalPenaltiesInDollars: z
              .number()
              .optional()
              .describe('Formal-action penalties in dollars, last five years, all programs'),
          })
          .describe('One facility'),
      )
      .describe('Matching facilities, in sort_by or ECHO order'),
    totalCount: z.number().describe('Matches before limit and offset'),
    message: z.string().optional().describe('Recovery hint on an empty page; absent otherwise.'),
  }),

  enrichment: {
    ...effectiveQueryEnrichment,
    ...pagingEnrichment,
    ...stateNoticeEnrichment,
    notice: z
      .string()
      .optional()
      .describe(
        'Present when St./Saint spelling variants apply or more facilities follow (names the offset).',
      ),
  },
  enrichmentTrailer: {
    ...pagingTrailer,
    ...stateNoticeTrailer,
    notice: { render: formatNotice },
  },

  errors: [
    {
      reason: 'no_geographic_filter',
      code: JsonRpcErrorCode.ValidationError,
      when: 'No zip_code, state, city, county_fips, or latitude+longitude+radius_miles.',
      recovery:
        'Provide at least one of zip_code, state, city, or county_fips, or a complete latitude + longitude + radius_miles triple, to scope the search.',
    },
    {
      reason: 'incomplete_proximity',
      code: JsonRpcErrorCode.ValidationError,
      when: 'Only part of latitude, longitude, and radius_miles.',
      recovery:
        'Proximity search needs all three of latitude, longitude, and radius_miles. Provide the missing value, or use zip_code / state / city instead.',
    },
    {
      reason: 'county_requires_state',
      code: JsonRpcErrorCode.ValidationError,
      when: 'county without state.',
      recovery:
        'Add state with county, since county names repeat across states, or pass county_fips, which names one county on its own.',
    },
    {
      reason: 'unmatchable_filter',
      code: JsonRpcErrorCode.ValidationError,
      when: 'facility_name, city, or suffix-stripped county has no letter or digit.',
      recovery:
        'Include at least one letter or digit in facility_name, city, or county, or omit that filter.',
    },
    {
      reason: 'ignored_facility_name',
      code: JsonRpcErrorCode.ValidationError,
      when: 'facility_name contains only words ECHO ignores (Inc, Co, Company, Corp, Corporation, LLC, Ltd, Incorporated, and).',
      recovery:
        'Include a distinctive word from the facility name alongside or instead of generic corporate suffixes, or omit facility_name.',
    },
  ],

  async handler(input, ctx) {
    // Proximity search needs the full latitude/longitude/radius_miles triple.
    // Coordinates of 0 (equator / prime meridian) are valid, so test presence
    // with !== undefined, never a truthy check.
    const { latitude, longitude, radius_miles: radiusMiles } = input;
    const hasProximity =
      latitude !== undefined && longitude !== undefined && radiusMiles !== undefined;
    const anyProximity =
      latitude !== undefined || longitude !== undefined || radiusMiles !== undefined;
    if (anyProximity && !hasProximity) {
      throw ctx.fail(
        'incomplete_proximity',
        'Proximity search needs all three of latitude, longitude, and radius_miles.',
      );
    }

    // A blank optional value reads as omitted.
    const { states, notice: stateNotice } = normalizeStateList(input.state);
    const zipCodes = normalizeZipList(input.zip_code);
    const city = input.city?.trim() || undefined;
    const countyStripped = input.county?.trim() ? stripCountySuffix(input.county) : undefined;
    const county = countyStripped?.toUpperCase();
    const countyFips = input.county_fips?.trim() || undefined;
    const facilityName = input.facility_name?.trim() || undefined;
    const naics = input.naics?.trim() || undefined;
    const program = input.programs?.[0];

    for (const [field, value] of [
      ['facility_name', facilityName],
      ['city', city],
      ['county', county],
    ] as const) {
      if (
        value !== undefined &&
        !HAS_ALNUM.test(hasNonAscii(value) ? foldEchoAccents(value) : value)
      ) {
        throw ctx.fail(
          'unmatchable_filter',
          `${field} "${value}" must contain at least one letter or digit: ECHO treats wildcard-only values as unfiltered.`,
          { field },
        );
      }
    }
    if (facilityName !== undefined && isIgnoredFacilityName(facilityName)) {
      throw ctx.fail(
        'ignored_facility_name',
        `facility_name "${facilityName}" contains only words ECHO ignores, which would return every facility in the area.`,
      );
    }

    if (county && !states) {
      throw ctx.fail('county_requires_state', `county "${county}" needs state.`);
    }
    if (!zipCodes && !states && !city && !countyFips && !hasProximity) {
      throw ctx.fail(
        'no_geographic_filter',
        'At least one geographic filter (zip_code, state, city, county_fips, or a latitude+longitude+radius_miles triple) is required.',
      );
    }

    const { limit, notice: limitNotice } = clampLimit(input.limit, SEARCH_PAGE.cap, {
      tool: 'epa_echo_search_facilities',
    });
    if (limitNotice) ctx.enrich({ limitNotice });
    if (stateNotice) ctx.enrich({ stateNotice });

    ctx.log.info('epa_echo_search_facilities', {
      zipCodes,
      states,
      city,
      county,
      countyFips,
      naics,
      ...(hasProximity && { latitude, longitude, radiusMiles }),
      programs: input.programs,
      sortBy: input.sort_by,
      limit,
      offset: input.offset,
    });
    const page = await getEchoService().searchFacilities(
      {
        ...(zipCodes && { zipCodes }),
        ...(states && { states }),
        ...(city && { city }),
        ...(county && { county }),
        ...(countyFips && { countyFips }),
        ...(facilityName && { facilityName }),
        ...(naics && { naics }),
        ...(latitude !== undefined && { latitude }),
        ...(longitude !== undefined && { longitude }),
        ...(radiusMiles !== undefined && { radiusMiles }),
        ...(input.active_only && { activeOnly: input.active_only }),
        ...(program && { program }),
        ...(input.has_violation && { hasViolation: input.has_violation }),
        ...(input.sort_by && { sortBy: input.sort_by }),
        limit,
        offset: input.offset,
      },
      ctx,
    );

    const cityFmt = city ? formatEchoPlaceParam(city) : undefined;
    const countyFmt = countyStripped ? formatEchoPlaceParam(countyStripped) : undefined;
    const countyQueryValue =
      countyFmt && county
        ? countyFmt.rewritten
          ? countyFmt.value
          : foldEchoAccents(county)
        : undefined;

    echoQuery(ctx, [
      zipCodes && equalsTerm('zip_code', zipCodes.join(',')),
      states && equalsTerm('state', states.join(',')),
      cityFmt && beginsWithTerm('city', cityFmt.value),
      countyQueryValue && beginsWithTerm('county', countyQueryValue),
      countyFips && equalsTerm('county_fips', countyFips),
      facilityName && `facility_name has words ${facilityName}`,
      naics && beginsWithTerm('naics', naics),
      latitude !== undefined && equalsTerm('latitude', latitude),
      longitude !== undefined && equalsTerm('longitude', longitude),
      radiusMiles !== undefined && equalsTerm('radius_miles', radiusMiles),
      input.active_only && equalsTerm('active_only', true),
      program && equalsTerm('programs', program),
      input.has_violation && equalsTerm('has_violation', true),
      input.sort_by && equalsTerm('sort_by', input.sort_by),
    ]);
    if (page.nextOffset !== undefined) {
      ctx.enrich({ nextOffset: page.nextOffset });
    }
    const notice = [
      echoPlaceSpellingNotice('city', city, cityFmt),
      echoPlaceSpellingNotice('county', countyStripped, countyFmt),
      page.nextOffset !== undefined && continueGuidance(page.nextOffset),
    ]
      .filter(Boolean)
      .join(' ');
    if (notice) ctx.enrich.notice(notice);

    ctx.log.info('epa_echo_search_facilities completed', {
      count: page.items.length,
      totalCount: page.totalCount,
    });

    if (page.items.length === 0) {
      return {
        facilities: [],
        totalCount: page.totalCount,
        message:
          page.totalCount === 0
            ? 'No facilities matched. Try broadening the geographic area or removing the name, NAICS, program, or violation filters.'
            : `offset ${input.offset} is past the last of the ${page.totalCount} matching facilities; call again with a smaller offset.`,
      };
    }

    // A proximity row without coordinates gets no distance; ECHO matches the radius on the
    // coordinates it returns, so none has been seen. Row order stays ECHO's.
    const facilities = page.items.map((facility) =>
      hasProximity && facility.latitude !== undefined && facility.longitude !== undefined
        ? {
            ...facility,
            distanceMiles: roundMiles(
              greatCircleMiles(latitude, longitude, facility.latitude, facility.longitude),
            ),
          }
        : facility,
    );
    return { facilities, totalCount: page.totalCount };
  },

  format: (result) => {
    const lines: string[] = [];
    lines.push(`## EPA Facility Search Results`);
    lines.push(`**Total Found:** ${result.totalCount} | **Returned:** ${result.facilities.length}`);
    if (result.message) lines.push(`\n> ${escapeMarkdownInline(result.message)}`);

    for (const f of result.facilities) {
      lines.push(`\n### ${formatHeading(f.name)}`);
      lines.push(`**Registry ID:** ${escapeMarkdownInline(f.registryId)}`);
      lines.push(...formatLocationLines(f));
      if (f.distanceMiles !== undefined) lines.push(formatDistanceLine(f.distanceMiles));
      if (f.complianceStatus)
        lines.push(`**Compliance Status:** ${escapeMarkdownInline(f.complianceStatus)}`);

      const activePrograms = Object.entries(f.programs)
        .filter(([, v]) => v)
        .map(([k]) => k.toUpperCase())
        .join(', ');
      if (activePrograms) lines.push(`**Programs:** ${activePrograms}`);

      if (f.triFacilityIds.length > 0) {
        lines.push(`**TRI Facility IDs:** ${escapeMarkdownInline(f.triFacilityIds.join(', '))}`);
      }
      if (f.triReleasesTransfersInLbs !== undefined) {
        lines.push(`**TRI Releases+Transfers:** ${formatLbs(f.triReleasesTransfersInLbs)}`);
      }
      if (f.triOnSiteReleasesInLbs !== undefined) {
        lines.push(`**TRI On-Site Releases:** ${formatLbs(f.triOnSiteReleasesInLbs)}`);
      }
      if (f.quartersInNoncompliance !== undefined) {
        lines.push(`**Quarters in Noncompliance (3yr):** ${f.quartersInNoncompliance}`);
      }
      if (f.inspectionCount !== undefined) lines.push(`**Inspections:** ${f.inspectionCount}`);
      if (f.totalPenaltiesInDollars !== undefined) {
        lines.push(`**Total Penalties:** ${dollars(f.totalPenaltiesInDollars)}`);
      }
    }

    return [{ type: 'text', text: lines.join('\n') }];
  },
});
