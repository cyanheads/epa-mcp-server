/**
 * @fileoverview Envirofacts DMAP REST service for TRI, Superfund, and drinking water data.
 * Wraps data.epa.gov/dmapservice REST endpoints.
 * @module services/dmap/dmap-service
 */

import { type Context, z } from '@cyanheads/mcp-ts-core';
import type { AppConfig } from '@cyanheads/mcp-ts-core/config';
import {
  JsonRpcErrorCode,
  notFound,
  serializationError,
  serviceUnavailable,
  validationError,
} from '@cyanheads/mcp-ts-core/errors';
import type { StorageService } from '@cyanheads/mcp-ts-core/storage';
import { httpErrorFromResponse, withRetry } from '@cyanheads/mcp-ts-core/utils';
import { getServerConfig } from '@/config/server-config.js';
import { type CallBudget, callBudget } from '@/services/call-budget.js';
import { stripCountySuffix } from '@/services/county-name.js';
import type { SdwViolatorScope, WaterSystemType } from '@/services/echo/echo-service.js';
import { EARTH_RADIUS_MILES, greatCircleMiles } from '@/services/great-circle.js';
import { type Page, slicePage } from '@/services/page.js';
import type {
  RawSdwisWaterSystem,
  RawSemsSite,
  RawTriFormREz,
  SuperfundContaminant,
  SuperfundSearchSite,
  SuperfundSite,
  SuperfundSiteDetail,
  TriRelease,
  TriSearchRelease,
  WaterSystem,
} from './types.js';

/**
 * One DMAP URL filter: `{column}/{operator}/{value}`. A checked filter (`literal`, `keep`,
 * `matchKind`) is set on a `contains` filter whose value was wildcarded or shortened to a probe;
 * `fetchMatchingRows` checks each returned row with `keep`, and `matchKind` selects the cap-stop
 * notice wording.
 */
type DmapFilter =
  | {
      column: string;
      operator: string;
      value: string;
      literal?: undefined;
      keep?: undefined;
      matchKind?: undefined;
    }
  | {
      column: string;
      operator: string;
      value: string;
      literal: string;
      keep: (cell: string) => boolean;
      matchKind: 'wildcard' | 'place' | 'whole-entry';
    };

/** A filter fetchMatchingRows checks each returned row against. */
type CheckedFilter = Extract<DmapFilter, { literal: string }>;

/**
 * Fold DMAP text for local comparison: strips combining marks ONLY on ASCII Latin bases (keeping
 * Greek α, β, γ, ω and other non-Latin scripts distinct), folds curly single/double quotes and
 * Unicode dashes to ASCII equivalents, collapses repeated whitespace to single spaces, trims, and
 * lowercases. Linear in text length.
 */
export function foldDmapText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/([A-Za-z])\p{Mn}+/gu, '$1')
    .normalize('NFC')
    .replace(/[\u2018\u2019\u201B\u02BC]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Tokenize folded DMAP text into alphanumeric runs with word-level canonicalization of
 * Saint/St./St → st and Sainte/Ste./Ste → ste. Linear in text length.
 */
function placeNameTokens(text: string): string[] {
  const folded = foldDmapText(text);
  const tokens = folded.match(/[\p{L}\p{N}]+/gu);
  if (!tokens) return [];
  return tokens.map((token) => (token === 'saint' ? 'st' : token === 'sainte' ? 'ste' : token));
}

/**
 * Canonical key for DMAP place-name matching: folds accents/quotes/dashes/spaces, canonicalizes
 * word-level Saint/St./St → st and Sainte/Ste./Ste → ste, and strips all spaces and punctuation.
 * Linear in text length.
 */
export function placeNameKey(text: string): string {
  return placeNameTokens(text).join('');
}

/**
 * Check whether `cell` contains place-name `needleKey`. When the query opens with canonicalized
 * `st` or `ste`, the match must start at a token boundary in `cell` so "St. Louis" never matches
 * "EAST LOUIS" or "LOUISIANA" and "St. Helena" never matches "WEST HELENA".
 */
function placeNameContains(cell: string, needleKey: string, requireTokenStart: boolean): boolean {
  const cellTokens = placeNameTokens(cell);
  if (cellTokens.length === 0) return false;
  if (!requireTokenStart) return cellTokens.join('').includes(needleKey);
  const starts = new Set<number>();
  let offset = 0;
  for (const token of cellTokens) {
    starts.add(offset);
    offset += token.length;
  }
  const joined = cellTokens.join('');
  let pos = joined.indexOf(needleKey);
  while (pos !== -1) {
    if (starts.has(pos)) return true;
    pos = joined.indexOf(needleKey, pos + 1);
  }
  return false;
}

/** Leading separate-word place prefixes dropped before DMAP probe extraction when >=4 letters remain. */
const LEADING_WORD_PREFIX = /^(?:sainte?|ste?\.?|la|le|de|du|mc) /i;

/** Leading camelCase place prefixes (lowercase second letter followed by uppercase third letter). */
const LEADING_CAMEL_PREFIX = /^(?:[Ll][ae]|[Dd][eu]|[Mm]c)(?=[A-Z])/;

/** Standalone saint words anywhere in a place name. */
const SAINT_WORD_TOKEN = /^(?:sainte?|ste?\.?)$/i;

/** Non-alphanumeric, non-space punctuation that can vary across EPA place-name spellings. */
const PLACE_PUNCTUATION = /[^\p{L}\p{N} ]/u;

/** Scan `text` once to find its longest Unicode letter run and total letter count. */
function scanLetterRuns(text: string): { longest: string; totalLetters: number } {
  let longest = '';
  let longestLen = 0;
  let totalLetters = 0;
  const re = /\p{L}+/gu;
  for (let match = re.exec(text); match !== null; match = re.exec(text)) {
    const run = match[0];
    const len = [...run].length;
    totalLetters += len;
    if (len > longestLen) {
      longest = run;
      longestLen = len;
    }
  }
  return { longest, totalLetters };
}

/**
 * Extract the DMAP `contains` probe for a county or city name after NFC normalization and space
 * collapse. Drops a leading `Saint`/`St.`/`St`/`Sainte`/`Ste.`/`Ste`/`La`/`Le`/`De`/`Du`/`Mc`
 * when >=4 letters remain and it is a separate word or (`La`/`Le`/`De`/`Du`/`Mc`) joined to an
 * uppercase letter, then picks the longest letter run whenever a prefix was dropped, a saint word
 * appears anywhere, or punctuation is present. Plain multi-word ASCII/accented names without
 * prefixes or punctuation stay whole so they never overfetch unrelated places (e.g. "Doña Ana"
 * sends "Do_a Ana", not "Do_a" which hits Sandoval County; "FAIRBANKS NORTH STAR" stays whole).
 * Linear in text length.
 */
export function extractPlaceProbe(text: string): {
  probe: string;
  variantProbe: boolean;
  saintKind?: 'st' | 'ste';
} {
  const normalized = normalizeDmapText(text);
  const words = normalized.split(' ');
  let saintKind: 'st' | 'ste' | undefined;
  for (const word of words) {
    if (SAINT_WORD_TOKEN.test(word)) {
      saintKind = /^ste|^sainte/i.test(word) ? 'ste' : 'st';
      break;
    }
  }

  const prefixMatch = LEADING_WORD_PREFIX.exec(normalized) ?? LEADING_CAMEL_PREFIX.exec(normalized);
  if (prefixMatch) {
    const remainder = normalized.slice(prefixMatch[0].length);
    const rem = scanLetterRuns(remainder);
    if (rem.totalLetters >= 4) {
      return {
        probe: rem.longest,
        variantProbe: true,
        ...(saintKind && { saintKind }),
      };
    }
  }

  if (saintKind || PLACE_PUNCTUATION.test(normalized)) {
    const all = scanLetterRuns(normalized);
    if (all.longest.length > 0) {
      return {
        probe: all.longest,
        variantProbe: true,
        ...(saintKind && { saintKind }),
      };
    }
    const digits = /\p{N}+/gu.exec(normalized);
    return {
      probe: digits ? digits[0] : normalized,
      variantProbe: Boolean(digits),
      ...(saintKind && { saintKind }),
    };
  }

  return { probe: normalized, variantProbe: false };
}

/**
 * Qualifier for `effectiveQuery` when a DMAP place filter expands St./Saint, Ste./Sainte, spacing,
 * or punctuation variants; absent when the input matches straight through.
 */
export function placeVariantQualifier(text: string): string | undefined {
  const { variantProbe, saintKind } = extractPlaceProbe(text);
  if (!variantProbe) return undefined;
  if (saintKind === 'st') return 'matching St./Saint and spacing variants';
  if (saintKind === 'ste') return 'matching Ste./Sainte and spacing variants';
  return 'matching spacing/punctuation variants';
}

/** Whether `row` passes every checked filter's local cell predicate. */
function passesChecks(row: Record<string, unknown>, checked: CheckedFilter[]): boolean {
  return checked.every((f) => f.keep(String(row[f.column] ?? '')));
}

/**
 * Characters DMAP reads literally in a `contains` value. Live (2026-10-16), its path parser
 * answers any other punctuation and every non-ASCII letter with HTTP 500 "The query could not be
 * parsed" (apostrophes, brackets, parentheses, periods, slashes, Greek letters), `%` draws an nginx
 * HTTP 403, a comma ends the value (`contains/1,3-Butadiene` matches every name containing "1"),
 * and `_` and `?` match any one character.
 */
const CONTAINS_LITERAL = /^[A-Za-z0-9 -]$/;

/** Characters DMAP reads literally in an `equals` or `in` value, where `_` and `?` are not wildcards. */
const EXACT_LITERAL = /^[A-Za-z0-9 _?@-]$/;

/**
 * `value` without slashes at either end, unless it is nothing but slashes. DMAP decodes its path
 * before splitting it and drops empty segments, so an end slash never reached a filter: live
 * (2026-10-16), `equals/98108THBNG7500E%2F`, `equals/%2F98108THBNG7500E`, and
 * `contains/Seattle%2F` answer exactly as the bare values do. A slash inside a value shifts the
 * path apart and is still rejected.
 */
function trimSlashes(value: string): string {
  let start = 0;
  let end = value.length;
  while (start < end && value[start] === '/') start++;
  while (end > start && value[end - 1] === '/') end--;
  return start === end ? value : value.slice(start, end);
}

/** Normalize a DMAP filter string to NFC with collapsed whitespace and edge slashes trimmed. */
function normalizeDmapText(text: string): string {
  return trimSlashes(text.normalize('NFC').replace(/\s+/g, ' ').trim()).trim();
}

/**
 * Convert a normalized string into a DMAP `contains` pattern: every character outside
 * CONTAINS_LITERAL becomes `_`. Throws `unmatchable_filter` when no ASCII letter or digit remains.
 */
function toDmapContainsPattern(
  text: string,
  displayValue: string,
): {
  pattern: string;
  wildcarded: boolean;
} {
  const characters = Array.from(text);
  if (characters.every((c) => CONTAINS_LITERAL.test(c))) {
    return { pattern: text, wildcarded: false };
  }
  const pattern = characters.map((c) => (CONTAINS_LITERAL.test(c) ? c : '_')).join('');
  if (!/[A-Za-z0-9]/.test(pattern)) {
    throw validationError(
      `"${displayValue}" has no letter or digit to search on. EPA's DMAP service matches text by its letters, digits, spaces, and hyphens.`,
      { reason: 'unmatchable_filter', value: displayValue },
    );
  }
  return { pattern, wildcarded: true };
}

/**
 * A `contains` filter DMAP can carry. Normalizes input to NFC and collapses repeated whitespace
 * before replacing non-CONTAINS_LITERAL characters with `_`, DMAP's one-character wildcard, and
 * sets `literal` so fetchMatchingRows keeps rows matching after Latin-accent, quote, dash, and
 * whitespace folding (preserving literal `_`/`?` and Greek letters).
 */
function containsFilter(column: string, text: string): DmapFilter {
  const value = normalizeDmapText(text);
  const { pattern, wildcarded } = toDmapContainsPattern(value, value);
  if (!wildcarded) {
    return { column, operator: 'contains', value: pattern };
  }
  const foldedLiteral = foldDmapText(value);
  return {
    column,
    operator: 'contains',
    value: pattern,
    literal: value,
    matchKind: 'wildcard',
    keep: (cell) => foldDmapText(cell).includes(foldedLiteral),
  };
}

/**
 * A `contains` filter for DMAP county/city place names (TRI `county`, Superfund `city`): extracts
 * the place-name probe (prefix drop + longest letter run when variant-eligible), maps any non-ASCII
 * letters to `_`, and checks returned rows with `placeNameContains`. Plain single-word or plain
 * multi-word ASCII names stay on the single-request fast path.
 */
function placeContainsFilter(column: string, text: string): DmapFilter {
  const value = normalizeDmapText(text);
  const { probe, variantProbe } = extractPlaceProbe(value);
  const { pattern, wildcarded } = toDmapContainsPattern(probe, value);
  if (!variantProbe && !wildcarded) {
    return { column, operator: 'contains', value: pattern };
  }
  const needleTokens = placeNameTokens(value);
  const needleKey = needleTokens.join('');
  const requireTokenStart = needleTokens[0] === 'st' || needleTokens[0] === 'ste';
  return {
    column,
    operator: 'contains',
    value: pattern,
    literal: value,
    matchKind: variantProbe ? 'place' : 'wildcard',
    keep: (cell) => placeNameContains(cell, needleKey, requireTokenStart),
  };
}

/**
 * An `equals` or `in` filter as DMAP reads it: end slashes dropped (trimSlashes), and a value
 * carrying a character DMAP cannot match rejected before any request.
 */
function exactFilter(filter: DmapFilter): DmapFilter {
  if (filter.operator === 'contains') return filter;
  const exact = { ...filter, value: trimSlashes(filter.value) };
  const values = exact.operator === 'in' ? exact.value.split(',') : [exact.value];
  for (const value of values) {
    for (const character of value) {
      if (!EXACT_LITERAL.test(character)) {
        const recovery = character === ',' ? 'Pass one value per call.' : 'Remove it and retry.';
        throw validationError(
          `"${value}" contains "${character}", a character EPA's DMAP service cannot match in an exact-value filter. ${recovery}`,
          { reason: 'unmatchable_filter', value, character },
        );
      }
    }
  }
  return exact;
}

/** The tri.tri_form_r_ez filters the TRI tools share: year, exact chemical ID, chemical name. */
function triFormFilters(params: {
  year?: number | undefined;
  chemicalId?: string | undefined;
  chemicalName?: string | undefined;
}): DmapFilter[] {
  const filters: DmapFilter[] = [];
  if (params.year !== undefined) {
    filters.push({ column: 'reporting_year', operator: 'equals', value: String(params.year) });
  }
  if (params.chemicalId) {
    filters.push({ column: 'tri_chem_id', operator: 'equals', value: params.chemicalId });
  }
  if (params.chemicalName) {
    // actual field is cas_chem_name, not chemical_name_text
    filters.push(containsFilter('cas_chem_name', params.chemicalName));
  }
  return filters;
}

/** Rows read per page while a wildcard filter's exact matches are collected. */
const EXACT_TEXT_PAGE_ROWS = 100;

/**
 * Pages read for a wildcard filter before returning what matched. Reaching it takes hundreds of
 * near-variant rows ahead of the exact ones in DMAP's order.
 */
const EXACT_TEXT_MAX_PAGES = 3;

/** The rows fetchMatchingRows kept, each with its zero-based upstream position. */
interface MatchedRows<T> {
  /** Wildcard-scan notice when the walk stopped short of `wanted`; absent otherwise. */
  notice?: string;
  positions: number[];
  rows: T[];
  /** Upstream position where the read stopped; absent when DMAP ran out of rows first. */
  scanEnd?: number;
}

/** DMAP's front end refuses a longer request line with HTTP 400 "Request Line is too large". */
const DMAP_REQUEST_LINE_LIMIT = 4094;

/**
 * Bytes of the client's request line DMAP leaves out of that count: live (2026-10-16), a
 * 4,105-byte line is answered and a 4,106-byte one is refused as "(4095 > 4094)".
 */
const DMAP_UNCOUNTED_BYTES = 11;

/** One DMAP sort key. `column` is table-qualified (`tri.tri_form_r_ez.reporting_year`). */
type DmapSortKey = { column: string; direction: 'asc' | 'desc' };

/**
 * Newest reporting year first, then submission number, so a row range pages deterministically.
 * Every reporting-year-ordered TRI read sends it, a single-year one included, so paging rests on
 * the unique doc_ctrl_num rather than DMAP's unsorted order.
 */
const NEWEST_FIRST: DmapSortKey[] = [
  { column: 'tri.tri_form_r_ez.reporting_year', direction: 'desc' },
  { column: 'tri.tri_form_r_ez.doc_ctrl_num', direction: 'asc' },
];

/**
 * Highest combined on-site + off-site release total first, then submission number, for
 * `sort_by: "total_releases"` ranking on tri.tri_form_r_ez.
 */
const BY_TOTAL_RELEASES: DmapSortKey[] = [
  { column: 'tri.tri_form_r_ez.total_on_off_site_release', direction: 'desc' },
  { column: 'tri.tri_form_r_ez.doc_ctrl_num', direction: 'asc' },
];

/**
 * SEMS site ID order, so a Superfund row range pages deterministically on SEMS's unique site key
 * rather than DMAP's unsorted order. Live (2026-11-01), NJ's 2,217 rows carry 2,217 distinct
 * site IDs, and the sort costs nothing measurable on a 201-row page (3.09 s sorted, 3.11 s not).
 */
const BY_SITE_ID: DmapSortKey[] = [{ column: 'sems.envirofacts_site.site_id', direction: 'asc' }];

/** SEMS seq repeats across chemicals; the full exposed association tuple orders pages. */
const CONTAMINANT_ORDER: DmapSortKey[] = [
  'preferred_contaminant_name',
  'media_name',
  'operable_unit_num',
  'action_name',
  'type_code',
  'seq',
].map((column) => ({ column: `sems.envirofacts_contaminants.${column}`, direction: 'asc' }));
const CONTAMINANT_PAGE_ROWS = 10_000;
const contaminantRowsSchema = z.array(
  z.object({
    preferred_contaminant_name: z.string().nullish(),
    media_name: z.string().nullish(),
    operable_unit_num: z.string().nullish(),
    action_name: z.string().nullish(),
    type_code: z.string().nullish(),
  }),
);

/** Trim an optional SEMS string field, omitting null, undefined, and blank values. */
function nonBlankContaminantField(value: string | null | undefined): string | undefined {
  if (value == null) return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/** Deterministic ascending code-unit comparator with absent values sorted last. */
function compareOptionalText(a: string | undefined, b: string | undefined): number {
  if (a === b) return 0;
  if (a === undefined) return 1;
  if (b === undefined) return -1;
  return a < b ? -1 : 1;
}

/**
 * Deduplicate raw SEMS contaminant rows on their 5-tuple (name, medium, action, typeCode,
 * operableUnit), group by chemical and (medium, action, typeCode), and sort ascending with
 * absent values last.
 */
function groupContaminants(rows: z.infer<typeof contaminantRowsSchema>): {
  contaminants: SuperfundContaminant[];
  associationsTotal: number;
} {
  const seenTuples = new Set<string>();
  const byChemical = new Map<
    string | undefined,
    Map<
      string,
      {
        medium?: string;
        action?: string;
        typeCode?: string;
        operableUnits: Set<string>;
      }
    >
  >();

  for (const row of rows) {
    const name = nonBlankContaminantField(row.preferred_contaminant_name);
    const medium = nonBlankContaminantField(row.media_name);
    const action = nonBlankContaminantField(row.action_name);
    const typeCode = nonBlankContaminantField(row.type_code);
    const operableUnit = nonBlankContaminantField(row.operable_unit_num);

    const tupleKey = JSON.stringify([
      name ?? null,
      medium ?? null,
      action ?? null,
      typeCode ?? null,
      operableUnit ?? null,
    ]);
    if (seenTuples.has(tupleKey)) continue;
    seenTuples.add(tupleKey);

    let assocMap = byChemical.get(name);
    if (!assocMap) {
      assocMap = new Map();
      byChemical.set(name, assocMap);
    }
    const assocKey = JSON.stringify([medium ?? null, action ?? null, typeCode ?? null]);
    let assoc = assocMap.get(assocKey);
    if (!assoc) {
      assoc = {
        ...(medium !== undefined && { medium }),
        ...(action !== undefined && { action }),
        ...(typeCode !== undefined && { typeCode }),
        operableUnits: new Set(),
      };
      assocMap.set(assocKey, assoc);
    }
    if (operableUnit !== undefined) assoc.operableUnits.add(operableUnit);
  }

  const contaminants: SuperfundContaminant[] = [...byChemical.entries()]
    .sort(([a], [b]) => compareOptionalText(a, b))
    .map(([name, assocMap]) => ({
      ...(name !== undefined && { name }),
      associations: [...assocMap.values()]
        .sort(
          (a, b) =>
            compareOptionalText(a.medium, b.medium) ||
            compareOptionalText(a.action, b.action) ||
            compareOptionalText(a.typeCode, b.typeCode),
        )
        .map((assoc) => {
          const operableUnits = [...assoc.operableUnits].sort((a, b) =>
            a < b ? -1 : a > b ? 1 : 0,
          );
          return {
            ...(assoc.medium !== undefined && { medium: assoc.medium }),
            ...(assoc.action !== undefined && { action: assoc.action }),
            ...(assoc.typeCode !== undefined && { typeCode: assoc.typeCode }),
            ...(operableUnits.length > 0 && { operableUnits }),
          };
        }),
    }));

  return { contaminants, associationsTotal: seenTuples.size };
}

/** Non-broad Superfund proximity partitions in flight at once. */
const PROXIMITY_CONCURRENCY = 3;

/** Broad Superfund proximity latitude bands in flight at once. */
const BROAD_PROXIMITY_CONCURRENCY = 8;

/**
 * One budget for every DMAP request a service call chains — a ZIP's system read and its violation
 * checks, Superfund proximity partitions, every retry and backoff — so the call settles under the
 * 60 s request timeout of MCP SDK clients. An expiry names how to narrow the call.
 */
const CALL_DEADLINE_MS = 50_000;

const dmapBudget = (task: string, narrow: string) =>
  callBudget('DMAP', task, CALL_DEADLINE_MS, narrow);

/** The HTTP/1.1 request line a GET of `url` sends: method, path and query, protocol. */
function requestLineBytes(url: string): number {
  const { pathname, search } = new URL(url);
  return Buffer.byteLength(`GET ${pathname}${search} HTTP/1.1`);
}

/** The bytes of `url`'s request line that DMAP counts against DMAP_REQUEST_LINE_LIMIT. */
function countedRequestLineBytes(url: string): number {
  return requestLineBytes(url) - DMAP_UNCOUNTED_BYTES;
}

/** Rows one read of fetchMatchingRows asks for: `wanted`, or at least a wildcard walk's page. */
function rowsPerRead(wanted: number, wildcarded: boolean): number {
  return wildcarded ? Math.max(wanted, EXACT_TEXT_PAGE_ROWS) : wanted;
}

/**
 * The largest limit, at most `limit`, whose first row range (`offset+1:offset+limit+1`, or a
 * wildcard walk's wider page) still fits DMAP's request line. The range's digits count toward
 * the line, so a raised limit beside a near-limit text filter can push it over. `limit` itself
 * when that range fits, or when one record's does not either: the filters alone are too long,
 * and the read fails `filter_too_long`.
 */
function fitLimit(
  urlForRange: (range: { first: number; last: number }) => string,
  wildcarded: boolean,
  offset: number,
  limit: number,
): number {
  const fits = (candidate: number) =>
    countedRequestLineBytes(
      urlForRange({ first: offset + 1, last: offset + rowsPerRead(candidate + 1, wildcarded) }),
    ) <= DMAP_REQUEST_LINE_LIMIT;
  if (fits(limit) || !fits(1)) return limit;
  // Invariant: `low` fits and `high` does not; a longer range never takes fewer bytes.
  let low = 1;
  let high = limit;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (fits(middle)) low = middle;
    else high = middle;
  }
  return low;
}

/** Parse a numeric field, returning undefined if absent/NaN. */
function parseNum(val: string | number | null | undefined): number | undefined {
  if (val == null || val === '') return;
  const n = Number(val);
  return Number.isNaN(n) ? undefined : n;
}

/**
 * Round a computed TRI quantity to 12 significant digits. TRI reports at most 7, so this keeps
 * every reported digit while dropping the binary-float noise a sum or unit conversion adds
 * (0.000894 + 0.000014 = 0.0009080000000000001 → 0.000908). formatLbs renders the same 12 digits,
 * so structuredContent and text carry one value.
 */
function roundQuantity(n: number): number {
  const rounded = Number(n.toPrecision(12));
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * tri_chem_id of dioxin and dioxin-like compounds. EPA's TRI program has facilities report this
 * category in grams and every other chemical in pounds (TRI Basic Data Files documentation,
 * UNIT_OF_MEASURE). tri.tri_form_r_ez stores totals, air/water/land totals, uninj_*_tot_rel, and
 * one_time_release_qty in grams for N150 (while water_release_1..3 and uninj_total_release are in
 * pounds and are never read).
 */
const GRAM_REPORTED_CHEM_ID = 'N150';

/** Canonical TRI chemical name for N150, lowercased for contains-filter matching. */
const DIOXIN_CHEMICAL_NAME = 'dioxin and dioxin-like compounds';

/** Notice emitted when sort_by="total_releases" excludes N150 to avoid mixing grams with pounds. */
const DIOXIN_SORT_EXCLUSION_NOTICE =
  'Dioxin and dioxin-like compounds (N150) are excluded when sorting by total_releases because EPA stores them in grams; pass chemical_id "N150" or chemical_name "dioxin" to rank them separately.';

/** Grams per avoirdupois pound, exact by definition. */
const GRAMS_PER_POUND = 453.59237;

function gramsToPounds(grams: number): number {
  return roundQuantity(grams / GRAMS_PER_POUND);
}

function toPounds(amount: number, inGrams: boolean): number {
  return inGrams ? gramsToPounds(amount) : roundQuantity(amount);
}

/**
 * Whether `sort_by: "total_releases"` must exclude N150 so gram-reported dioxin rows cannot rank
 * alongside pound-reported chemicals. Keeps N150 when the caller specifically asked for N150 or
 * dioxin, and omits both filter and notice when chemical_id or chemical_name cannot match N150.
 */
function shouldExcludeDioxinForTotalSort(
  chemicalId: string | undefined,
  chemicalName: string | undefined,
): boolean {
  if (chemicalId) return false;
  if (!chemicalName) return true;
  const lower = foldDmapText(trimSlashes(chemicalName));
  if (!DIOXIN_CHEMICAL_NAME.includes(lower)) return false;
  return !lower.includes('dioxin');
}

/**
 * The 16 on-site release range-code columns on tri.tri_form_r_ez. Deliberately excludes the 18
 * waste-treatment efficiency columns (`ons_efficiency_range_code_1..9`,
 * `ons_influent_conc_range_1..9`).
 */
const ON_SITE_RANGE_CODE_COLUMNS = [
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
] as const;

const AIR_NA_COLUMNS = ['fugitive_release_na', 'stack_release_na'] as const;
const WATER_NA_COLUMNS = [
  'water_release_na_1',
  'water_release_na_2',
  'water_release_na_3',
] as const;
const LAND_NA_COLUMNS = [
  'rcra_c_release_na',
  'oth_landf_release_na',
  'land_trea_release_na',
  'surf_imp_release_na',
  'sub_surf_imp_release_na',
  'oth_surf_imp_release_na',
  'oth_disp_release_na',
  'landf_8795_release_na',
] as const;
const UNINJ_NA_COLUMNS = [
  'uninj_i_release_na',
  'uninj_iiv_release_na',
  'uninj_8795_release_na',
] as const;

/**
 * Whether a Form R per-medium quantity should be emitted: always when > 0, or when 0 and at least
 * one component `*_release_na` flag is `"0"` (applicable). Preserves sparse omission when every
 * component is N/A (`"1"` or null) and tri.tri_form_r_ez zero-fills the total column.
 */
function hasApplicableMedium(
  raw: RawTriFormREz,
  naColumns: readonly (keyof RawTriFormREz)[],
  amount: number | undefined,
): amount is number {
  if (amount === undefined) return false;
  if (amount > 0) return true;
  return naColumns.some((col) => raw[col] === '0');
}

/**
 * The hyphenated CAS Registry Number of a numeric tri_chem_id. Live (2026-11-15), each of the 822
 * numeric IDs in tri.tri_chem_info, unpadded and hyphenated, is its cas_registry_number.
 */
function casNumberOf(chemicalId: string): string {
  const digits = chemicalId.replace(/^0+/, '');
  return `${digits.slice(0, -3)}-${digits.slice(-3, -1)}-${digits.slice(-1)}`;
}

/**
 * Normalize a raw tri.tri_form_r_ez row into a TriRelease, picking only non-PII columns.
 * Form A (`form_type_ind === "S"`) short-circuits with `formType: "A"` and omits all quantities
 * (DMAP zero-fills Form A quantity columns and sets `one_time_release_qty_na: "0"`).
 * Form R returns EPA's on-site, off-site, and combined totals by default, plus `includesRangeEstimate`
 * when any of the 16 on-site release range-code columns is set; per-medium fields are populated from
 * the same row when `includeBreakdown` is true. Gram-reported N150 quantities convert to pounds.
 */
function normalizeTriRelease(raw: RawTriFormREz, includeBreakdown: boolean): TriRelease {
  const chemicalId = raw.tri_chem_id;
  const inGrams = chemicalId === GRAM_REPORTED_CHEM_ID;
  const base: TriRelease = {
    facilityId: raw.tri_facility_id ?? '',
    chemicalName: raw.cas_chem_name ?? '',
    ...(chemicalId && { chemicalId }),
    ...(chemicalId && /^\d+$/.test(chemicalId) && { casNumber: casNumberOf(chemicalId) }),
    reportingYear: Number(raw.reporting_year ?? 0),
    ...(inGrams && { reportedUnit: 'grams' as const }),
  };

  if (raw.form_type_ind === 'S') {
    return { ...base, formType: 'A' };
  }

  const result: TriRelease = { ...base };
  const totalOnSite = parseNum(raw.total_on_site_release);
  if (totalOnSite !== undefined) result.totalOnSiteReleasesInLbs = toPounds(totalOnSite, inGrams);
  const totalOffSite = parseNum(raw.total_off_site_release);
  if (totalOffSite !== undefined) result.offSiteReleasesInLbs = toPounds(totalOffSite, inGrams);
  const totalCombined = parseNum(raw.total_on_off_site_release);
  if (totalCombined !== undefined) result.totalReleasesInLbs = toPounds(totalCombined, inGrams);

  const hasRangeEstimate = ON_SITE_RANGE_CODE_COLUMNS.some((col) => {
    const val = raw[col];
    return typeof val === 'string' ? val.trim().length > 0 : val != null;
  });
  if (hasRangeEstimate) result.includesRangeEstimate = true;

  if (raw.one_time_release_qty_na !== '1') {
    const oneTime = parseNum(raw.one_time_release_qty);
    if (oneTime !== undefined) result.oneTimeReleaseInLbs = toPounds(oneTime, inGrams);
  }

  if (includeBreakdown) {
    const air = parseNum(raw.air_total_release);
    if (hasApplicableMedium(raw, AIR_NA_COLUMNS, air)) {
      result.releasesToAirInLbs = toPounds(air, inGrams);
    }

    // Use water_total_release (grams on N150), never water_release_1..3 (pounds on N150).
    const water = parseNum(raw.water_total_release);
    if (hasApplicableMedium(raw, WATER_NA_COLUMNS, water)) {
      result.releasesToWaterInLbs = toPounds(water, inGrams);
    }

    // Use uninj_{i,iiv,8795}_tot_rel (grams on N150), never uninj_total_release (pounds on N150).
    const uninjI = parseNum(raw.uninj_i_tot_rel);
    const uninjIiv = parseNum(raw.uninj_iiv_tot_rel);
    const uninj8795 = parseNum(raw.uninj_8795_tot_rel);
    const hasUninj = uninjI !== undefined || uninjIiv !== undefined || uninj8795 !== undefined;
    const uninj = hasUninj
      ? roundQuantity((uninjI ?? 0) + (uninjIiv ?? 0) + (uninj8795 ?? 0))
      : undefined;

    // land_total_release includes underground injection; subtract uninj for non-injection land.
    const landTotal = parseNum(raw.land_total_release);
    const land =
      landTotal !== undefined ? Math.max(0, roundQuantity(landTotal - (uninj ?? 0))) : undefined;
    if (hasApplicableMedium(raw, LAND_NA_COLUMNS, land)) {
      result.releasesToLandInLbs = toPounds(land, inGrams);
    }
    if (hasApplicableMedium(raw, UNINJ_NA_COLUMNS, uninj)) {
      result.releasesToUndergroundInjectionInLbs = toPounds(uninj, inGrams);
    }
  }

  return result;
}

/**
 * PWSIDs per `pwsid in` request (a ~2,500-character URL), and per ECHO current-violation lookup
 * of a ZIP's or county's systems, so one lookup is one get_systems request.
 */
const PWSID_CHUNK_SIZE = 200;

/**
 * sdwis.water_system rows one ZIP or county violation check reads, in one request. Measured ZIPs
 * hold 10 (98104) and 194 (59901) systems and King County 519, so one read covers most; a check
 * is one DMAP read plus at most VIOLATION_CHECK_ROWS / PWSID_CHUNK_SIZE ECHO lookups, and a larger
 * match continues from the next row on the following call.
 */
const VIOLATION_CHECK_ROWS = 1000;

/**
 * PWSID order, so a water-system row range pages deterministically on SDWIS's unique system key.
 * Table-qualified, because a county search joins sdwis.geographic_area, which also has `pwsid`.
 */
const BY_PWSID: DmapSortKey[] = [{ column: 'sdwis.water_system.pwsid', direction: 'asc' }];

/** SDWIS pws_type_code per system type, the codes ECHO's p_systyp takes as well. */
const WATER_TYPE_CODES = {
  community: 'CWS',
  'non-transient': 'NTNCWS',
  transient: 'TNCWS',
} as const satisfies Record<WaterSystemType, string>;

/**
 * Looks up the systems in `scope` that ECHO reports with a current SDWA violation
 * (EchoService.findCurrentSdwViolators bound to the request context). Every request it makes takes
 * its deadline from `budget`, and a failed request rejects: it never reads as "no violations".
 */
export type CurrentViolatorLookup = (
  scope: SdwViolatorScope,
  budget: CallBudget,
) => Promise<{ pwsids: ReadonlySet<string> }>;

/**
 * The `county_served` filter for `county`, case-preserving after suffix stripping
 * (`stripCountySuffix`). SDWIS stores one comma-joined value per system ("Dallas,Johnson"), bare
 * in most states and suffixed in others ("Calcasieu Parish"). Extracts the place-name probe
 * (`extractPlaceProbe`) so "St. Louis"/"Saint Louis", "Ste. Genevieve"/"Sainte Genevieve", and
 * "DuPage"/"Du Page" all reach the stored rows, and keeps a row only when one of its comma-split
 * entries matches as a whole entry after suffix stripping and `placeNameKey` canonicalization
 * (so "Harris" excludes "Harrison", "Baltimore" excludes "Baltimore city", and "St. Louis"
 * excludes "St. Louis city").
 */
function countyServedFilter(county: string): CheckedFilter {
  const stripped = trimSlashes(stripCountySuffix(county)).trim();
  const { probe } = extractPlaceProbe(stripped);
  const { pattern } = toDmapContainsPattern(probe, stripped);
  const targetKey = placeNameKey(stripped);
  return {
    column: 'county_served',
    operator: 'contains',
    value: pattern,
    literal: stripped,
    matchKind: 'whole-entry',
    keep: (cell) =>
      cell.split(',').some((entry) => placeNameKey(stripCountySuffix(entry)) === targetKey),
  };
}

/**
 * A SEMS EPA ID: two letters, then ten letters or digits. Every sems.envirofacts_site epa_id has
 * this form and every site_id is seven digits (all 55,727 rows, live 2026-11-15), so the two never
 * overlap and an EPA ID names at most one site. DMAP's `equals` ignores case.
 */
const EPA_ID = /^[A-Za-z]{2}[A-Za-z0-9]{10}$/;

/**
 * The SEMS npl_status_code values each npl_status choice sends: `listed` covers sites on the final
 * NPL (F) and sites that are part of an NPL site (A). `all` sends no filter.
 */
export const NPL_STATUS_CODES: ReadonlyMap<string, string> = new Map([
  ['listed', 'F,A'],
  ['not-listed', 'N'],
  ['proposed', 'P'],
  ['deleted', 'D'],
  ['removed', 'R'],
  ['withdrawn', 'W'],
]);

/** Normalize a raw SEMS envirofacts_site record. */
function normalizeSemsSite(raw: RawSemsSite): SuperfundSite {
  const lat = parseNum(raw.primary_latitude_decimal_val);
  const lng = parseNum(raw.primary_longitude_decimal_val);
  return {
    siteId: raw.site_id ?? '',
    // actual field is `name`, not `site_name` (site_name is null in SEMS)
    name: raw.name ?? '',
    // actual field is `street_addr_txt`, not `street_address_1`
    ...(raw.street_addr_txt && { street: raw.street_addr_txt as string }),
    ...(raw.city_name && { city: raw.city_name as string }),
    ...(raw.fk_ref_state_code && { state: raw.fk_ref_state_code as string }),
    ...(raw.zip_code && { zip: raw.zip_code as string }),
    ...(raw.county_name && { county: raw.county_name as string }),
    // actual field is `fips_code`, not `county_fips_code`
    ...(raw.fips_code && { fipsCode: raw.fips_code as string }),
    ...(raw.npl_status_code && { nplStatus: raw.npl_status_code as string }),
    ...(raw.npl_status_name != null && { nplStatusName: raw.npl_status_name }),
    ...(raw.non_npl_status_name != null && { nonNplStatusName: raw.non_npl_status_name }),
    ...(raw.archived_ind != null && { archivedInd: raw.archived_ind }),
    ...(raw.epa_id != null && { epaId: raw.epa_id }),
    ...(raw.federal_facility_ind != null && { federalFacilityInd: raw.federal_facility_ind }),
    ...(lat !== undefined && { latitude: lat }),
    ...(lng !== undefined && { longitude: lng }),
  };
}

/**
 * Normalize a raw SDWIS water system record. `currentViolation` marks a has_violation result,
 * which holds only systems ECHO reports with a current violation.
 */
function normalizeSdwisWaterSystem(
  raw: RawSdwisWaterSystem,
  currentViolation = false,
): WaterSystem {
  const pop = parseNum(raw.population_served_count);
  return {
    pwsid: raw.pwsid ?? '',
    name: raw.pws_name ?? '',
    ...(raw.primacy_agency_code && { state: raw.primacy_agency_code as string }),
    // actual field is city_name, not city_served
    ...(raw.city_name && { city: raw.city_name as string }),
    ...(raw.zip_code && { zip: raw.zip_code as string }),
    ...(raw.pws_type_code && { type: raw.pws_type_code as string }),
    ...(raw.primary_source_code && { primarySourceCode: raw.primary_source_code as string }),
    ...(pop !== undefined && { populationServed: pop }),
    ...(currentViolation && { hasViolation: true }),
    // actual field is pws_activity_code, not active_flag; 'A' = active
    ...(raw.pws_activity_code !== undefined && { isActive: raw.pws_activity_code === 'A' }),
  };
}

/**
 * Conservative signed integer-degree coordinate prefixes intersecting an interval. DMAP compares
 * coordinates as text, so prefixes intentionally overfetch (9 also matches 90). Both signed
 * zero prefixes are needed at the equator; exact integer coordinates need no decimal suffix.
 */
function coordinatePrefixes(low: number, high: number, maximum: number): string[] {
  const prefixes: string[] = [];
  for (let degree = -maximum; degree <= maximum; degree++) {
    const bottom = degree < 0 ? degree - 1 : degree;
    const top = degree < 0 ? degree : degree + 1;
    if (bottom <= high && top >= low) prefixes.push(String(degree));
  }
  if (low <= 0 && high >= -1) prefixes.push('-0');
  return prefixes;
}

/**
 * Spherical radius bounds, expressed as text prefixes because DMAP compares coordinates as
 * strings. A circle touching a pole covers every longitude; otherwise its longitudinal
 * extremum is asin(sin(angular radius) / cos(latitude)), with date-line intervals wrapped.
 */
function proximityPrefixes(latitude: number, longitude: number, radiusMiles: number) {
  const angularRadius = radiusMiles / EARTH_RADIUS_MILES;
  const degrees = angularRadius * (180 / Math.PI);
  const low = Math.max(-90, latitude - degrees);
  const high = Math.min(90, latitude + degrees);
  const latitudes = coordinatePrefixes(low, high, 90);
  if (low <= -90 || high >= 90) return { latitudes, longitudes: [undefined] };
  const width =
    Math.asin(Math.min(1, Math.sin(angularRadius) / Math.cos((latitude * Math.PI) / 180))) *
    (180 / Math.PI);
  const center = ((((longitude + 180) % 360) + 360) % 360) - 180;
  const left = center - width;
  const right = center + width;
  const intervals: [number, number][] =
    left <= -180
      ? [
          [left + 360, 180],
          [-180, right],
        ]
      : right >= 180
        ? [
            [left, 180],
            [-180, right - 360],
          ]
        : [[left, right]];
  return {
    latitudes,
    longitudes: [
      ...new Set(intervals.flatMap(([start, end]) => coordinatePrefixes(start, end, 180))),
    ],
  };
}

export class DmapService {
  private readonly baseUrl: string;

  constructor(_config: AppConfig, _storage: StorageService) {
    this.baseUrl = getServerConfig().dmapBaseUrl;
  }

  /**
   * Build a DMAP REST JSON URL for a multi-filter query.
   * Format: {base}/{schema}.{table}/{col1}/{op1}/{val1}/and/{col2}/{op2}/{val2}/{first}:{last}/json
   * Rows are 1-based and inclusive: `1:50` is 50 rows. DMAP reads a `first` of 0 as row 1, so
   * `0:49` would return only 49.
   *
   * With `join`, an inner join follows the filters:
   * `/join/{schema}.{table}/{leftColumn}/equals/{rightColumn}/and/{filter}…`. Filters before the
   * join bind to the first table only (DMAP rejects a column the first table lacks); filters
   * after the join comparison bind to the joined table. The range then counts joined rows.
   *
   * With `sort`, `/sort/{column}:{asc|desc},…` follows the filters and join, before the range.
   *
   * An `equals` or `in` value goes through exactFilter, so one carrying a character DMAP cannot
   * match throws a ValidationError naming it (reason `unmatchable_filter`); `contains` values
   * arrive already rewritten by containsFilter.
   */
  private buildTableUrl(
    schema: string,
    table: string,
    filters: DmapFilter[],
    pagination: { first: number; last: number },
    options: {
      join?: {
        table: string;
        on: { left: string; right: string };
        filters: DmapFilter[];
      };
      sort?: DmapSortKey[];
    } = {},
  ): string {
    const { join, sort } = options;
    const toPath = (list: DmapFilter[]) =>
      list
        .map(exactFilter)
        .map((f) => `${encodeURIComponent(f.column)}/${f.operator}/${encodeURIComponent(f.value)}`)
        .join('/and/');
    const joinPath = join
      ? `/join/${join.table}/${join.on.left}/equals/${join.on.right}${join.filters.length > 0 ? `/and/${toPath(join.filters)}` : ''}`
      : '';
    const sortPath = sort ? `/sort/${sort.map((k) => `${k.column}:${k.direction}`).join(',')}` : '';
    const pagePath = `${pagination.first}:${pagination.last}`;
    return `${this.baseUrl}/${schema}.${table}/${toPath(filters)}${joinPath}${sortPath}/${pagePath}/json`;
  }

  /**
   * Fetch a DMAP table result as JSON array. Every attempt and backoff ends within `budget`
   * (shared by every request of one service call); expiry rejects with the budget's Timeout.
   *
   * A request line DMAP would count past DMAP_REQUEST_LINE_LIMIT is never sent: batched `in`
   * lists are chunked to fit and fetchPage narrows a row range to fit, so only caller-supplied
   * filter text too long for a one-record page pushes one over, and it fails as a ValidationError
   * with reason `filter_too_long`. DMAP answers HTTP 400 only from its front
   * end, for a request it cannot parse, never for a filter value — those are HTTP 500. A 400 that
   * still arrives is a request this server built wrong, not the caller's input, and maps to
   * InternalError rather than the default InvalidParams. A fully read 200 body that is not JSON
   * fails once as a SerializationError; transport and HTTP failures keep their retries.
   */
  private fetchTable<T>(url: string, ctx: Context, budget: CallBudget): Promise<T[]> {
    const countedBytes = countedRequestLineBytes(url);
    if (countedBytes > DMAP_REQUEST_LINE_LIMIT) {
      return Promise.reject(
        validationError(
          `The search filters are too long for EPA's DMAP service: the request would be ${countedBytes} bytes, over its ${DMAP_REQUEST_LINE_LIMIT}-byte limit. Shorten the text filters.`,
          { reason: 'filter_too_long', requestLineBytes: countedBytes },
        ),
      );
    }
    return withRetry(
      async ({ signal }) => {
        const response = await fetch(url, { signal });
        if (!response.ok) {
          throw await httpErrorFromResponse(response, {
            service: 'DMAP',
            codeOverride: (status) => (status === 400 ? JsonRpcErrorCode.InternalError : undefined),
          });
        }
        const text = await response.text();
        if (/^\s*<(!DOCTYPE\s+html|html[\s>])/i.test(text)) {
          throw serviceUnavailable(
            'DMAP API returned HTML instead of JSON — likely rate-limited or unavailable.',
          );
        }
        // A fully read body that does not parse fails once: withRetry would retry a bare SyntaxError.
        let parsed: unknown;
        try {
          parsed = JSON.parse(text);
        } catch (cause) {
          throw serializationError(
            'EPA DMAP returned a response that is not JSON. Call again later.',
            undefined,
            { cause },
          );
        }
        if (Array.isArray(parsed)) return parsed as T[];
        const [firstKey] = Object.keys(parsed as object);
        if (firstKey === undefined) return [] as T[];
        return ((parsed as Record<string, unknown[]>)[firstKey] ?? []) as T[];
      },
      {
        operation: 'DmapService.fetchTable',
        baseDelayMs: 1000,
        signal: ctx.signal,
        deadlineMs: budget.remainingMs(),
      },
    ).catch(budget.rethrow);
  }

  /**
   * Fetch up to `wanted` matching rows from zero-based upstream position `offset`. Without a
   * checked filter (`literal` set) that is one request ranged `offset+1:offset+wanted`. With one,
   * DMAP's rows can include near-variants that match only through the wildcard, or a `keep`
   * test drops, so pages of at least EXACT_TEXT_PAGE_ROWS are read and narrowed (passesChecks),
   * until `wanted` are found, DMAP runs out, or EXACT_TEXT_MAX_PAGES are read. A later page whose
   * row range no longer fits DMAP's request line ends the walk too (fetchPage fits only the
   * first). A walk either limit ends short of `wanted` carries a notice that more matches may
   * exist.
   */
  private async fetchMatchingRows<T extends Record<string, unknown>>(
    urlForRange: (range: { first: number; last: number }) => string,
    filters: DmapFilter[],
    offset: number,
    wanted: number,
    ctx: Context,
    budget: CallBudget,
  ): Promise<MatchedRows<T>> {
    const wildcarded = filters.filter((f): f is CheckedFilter => f.literal !== undefined);
    if (wildcarded.length === 0) {
      const rows = await this.fetchTable<T>(
        urlForRange({ first: offset + 1, last: offset + wanted }),
        ctx,
        budget,
      );
      return {
        rows,
        positions: rows.map((_, i) => offset + i),
        ...(rows.length === wanted && { scanEnd: offset + wanted }),
      };
    }
    const pageRows = rowsPerRead(wanted, true);
    const matches: T[] = [];
    const positions: number[] = [];
    let scanned = 0;
    let exhausted = false;
    for (let page = 0; page < EXACT_TEXT_MAX_PAGES && matches.length < wanted; page++) {
      const start = offset + scanned;
      const url = urlForRange({ first: start + 1, last: start + pageRows });
      if (page > 0 && countedRequestLineBytes(url) > DMAP_REQUEST_LINE_LIMIT) break;
      const rows = await this.fetchTable<T>(url, ctx, budget);
      rows.forEach((row, i) => {
        if (passesChecks(row, wildcarded) && matches.length < wanted) {
          matches.push(row);
          positions.push(start + i);
        }
      });
      scanned += pageRows;
      if (rows.length < pageRows) {
        exhausted = true;
        break;
      }
    }
    let notice: string | undefined;
    if (!exhausted && matches.length < wanted) {
      const texts = wildcarded.map((f) => `"${f.literal}"`).join(' and ');
      const kept = `${matches.length} ${matches.length === 1 ? 'match' : 'matches'}`;
      const verb = wildcarded.length === 1 ? 'was' : 'were';
      const isWholeEntry = wildcarded.some((f) => f.matchKind === 'whole-entry');
      const isPlace = !isWholeEntry && wildcarded.some((f) => f.matchKind === 'place');
      const kind = isWholeEntry
        ? 'containing it'
        : isPlace
          ? 'matching its distinctive word'
          : 'matching the wildcard';
      const span = scanned.toLocaleString('en-US');
      const read =
        offset === 0
          ? `the first ${span} rows ${kind}`
          : `the ${span} rows ${kind} after offset ${offset.toLocaleString('en-US')}`;
      notice = isWholeEntry
        ? `${texts} ${verb} matched as part of a longer value and kept only as a whole entry, and ${read} held ${kept}, so more may exist past them. Continue from nextOffset.`
        : isPlace
          ? `${texts} ${verb} searched by a distinctive word to match spelling variants, and ${read} held ${kept}, so more may exist past them. Continue from nextOffset or narrow the search with other filters.`
          : `${texts} ${verb} searched with a one-character wildcard in place of punctuation, and ${read} held ${kept} spelled as given, so more may exist past them. Narrow the search with other filters or more of the text.`;
    }
    return {
      rows: matches,
      positions,
      ...(!exhausted && { scanEnd: offset + scanned }),
      ...(notice && { notice }),
    };
  }

  /**
   * One page of `limit` matching rows from upstream position `offset`. It reads one match more
   * than it returns, so `nextOffset` is exact: the position of that extra match, which can skip
   * rows a wildcard pass dropped. A wildcard walk its page limit ends with no extra match
   * continues from where the walk stopped. A `limit` whose row range would carry the request line
   * past DMAP's limit is served at the largest one that fits (fitLimit), and `limitNotice` says so.
   * Any `extraNotice` is composed with a wildcard-scan notice into one `ctx.enrich.notice` call.
   */
  private async fetchPage<T extends Record<string, unknown>>(
    urlForRange: (range: { first: number; last: number }) => string,
    filters: DmapFilter[],
    { offset, limit: requested }: { offset: number; limit: number },
    ctx: Context,
    budget: CallBudget,
    extraNotice?: string,
  ): Promise<Page<T>> {
    const wildcarded = filters.some((f) => f.literal !== undefined);
    const limit = fitLimit(urlForRange, wildcarded, offset, requested);
    if (limit < requested) {
      ctx.enrich({
        limitNotice: `With these text filters, a page of more than ${limit} records would make a request longer than EPA's DMAP service accepts, so at most ${limit} records were returned. Shorten the text filters to read larger pages.`,
      });
    }
    const { rows, positions, scanEnd, notice } = await this.fetchMatchingRows<T>(
      urlForRange,
      filters,
      offset,
      limit + 1,
      ctx,
      budget,
    );
    const composedNotice = [notice, extraNotice].filter(Boolean).join(' ');
    if (composedNotice) ctx.enrich.notice(composedNotice);
    if (rows.length > limit) {
      return { items: rows.slice(0, limit), nextOffset: positions[limit] as number };
    }
    return { items: rows, ...(scanEnd !== undefined && { nextOffset: scanEnd }) };
  }

  /**
   * One page of a facility's TRI filings from tri.tri_form_r_ez, newest reporting year first, then
   * by submission number, in one upstream request per page; `limit` defaults to 25 and `offset` to
   * 0. `chemicalId` matches tri_chem_id exactly, in the form TRI records it (a CAS number
   * zero-padded to 10 digits).
   */
  async getTriReleases(
    params: {
      facilityId: string;
      year?: number;
      chemicalId?: string;
      chemicalName?: string;
      offset?: number;
      limit?: number;
    },
    ctx: Context,
  ): Promise<Page<TriRelease>> {
    const filters: DmapFilter[] = [
      { column: 'tri_facility_id', operator: 'equals', value: params.facilityId },
      ...triFormFilters(params),
    ];

    const budget = dmapBudget(
      'TRI release lookup',
      'Narrow it with year or chemical_name, or call again later.',
    );
    ctx.log.debug('DMAP TRI releases query', { facilityId: params.facilityId, year: params.year });

    const page = await this.fetchPage<RawTriFormREz>(
      (range) => this.buildTableUrl('tri', 'tri_form_r_ez', filters, range, { sort: NEWEST_FIRST }),
      filters,
      { offset: params.offset ?? 0, limit: params.limit ?? 25 },
      ctx,
      budget,
    );
    return { ...page, items: page.items.map((row) => normalizeTriRelease(row, true)) };
  }

  /**
   * Search TRI releases by state from tri.tri_form_r_ez in one upstream request per page (more
   * only for a punctuated text filter's walk), optionally filtered by county, year, or chemical.
   * Defaults to newest reporting year first, then submission number; `sortBy: "total_releases"`
   * ranks by EPA's combined on-site + off-site total descending (excluding gram-reported N150
   * with a notice whenever N150 could mix with pound-reported chemicals). Form R rows always carry
   * EPA's totals; `includeReleaseBreakdown` adds per-medium on-site fields from the same row.
   */
  async searchTriReleases(
    params: {
      state: string;
      county?: string;
      year?: number;
      chemicalId?: string;
      chemicalName?: string;
      sortBy?: 'reporting_year' | 'total_releases';
      offset?: number;
      limit?: number;
      includeReleaseBreakdown?: boolean;
    },
    ctx: Context,
  ): Promise<Page<TriSearchRelease>> {
    const filters: DmapFilter[] = [
      { column: 'state_abbr', operator: 'equals', value: params.state },
    ];
    if (params.county) {
      // DMAP matches county_name case-insensitively; strip county-equivalent suffixes while
      // preserving casing for camelCase prefix detection, then match spelling/spacing variants.
      filters.push(placeContainsFilter('county_name', stripCountySuffix(params.county)));
    }
    filters.push(...triFormFilters(params));

    const sortByTotal = params.sortBy === 'total_releases';
    const excludeDioxin =
      sortByTotal && shouldExcludeDioxinForTotalSort(params.chemicalId, params.chemicalName);
    if (excludeDioxin) {
      filters.push({
        column: 'tri_chem_id',
        operator: 'notEquals',
        value: GRAM_REPORTED_CHEM_ID,
      });
    }

    const budget = dmapBudget(
      'TRI release search',
      'Narrow it with year, county, or chemical_name, or call again later.',
    );
    ctx.log.debug('DMAP TRI form_r_ez query', {
      state: params.state,
      county: params.county,
      year: params.year,
      sortBy: params.sortBy ?? 'reporting_year',
    });

    const page = await this.fetchPage<RawTriFormREz>(
      (range) =>
        this.buildTableUrl('tri', 'tri_form_r_ez', filters, range, {
          sort: sortByTotal ? BY_TOTAL_RELEASES : NEWEST_FIRST,
        }),
      filters,
      { offset: params.offset ?? 0, limit: params.limit ?? 25 },
      ctx,
      budget,
      excludeDioxin ? DIOXIN_SORT_EXCLUSION_NOTICE : undefined,
    );
    const includeBreakdown = params.includeReleaseBreakdown ?? false;
    const items = page.items.map((row): TriSearchRelease => {
      const parent = row.standardized_parent_company;
      return {
        ...normalizeTriRelease(row, includeBreakdown),
        facilityName: row.facility_name ?? '',
        ...(row.county_name && { countyName: row.county_name }),
        ...(row.epa_registry_id && { registryId: row.epa_registry_id }),
        // TRI writes NA for a facility that reported no parent company.
        ...(parent && parent.trim() !== 'NA' && { parentCompany: parent }),
      };
    });

    return { ...page, items };
  }

  /**
   * One page of Superfund sites by state, city, ZIP, or site name, or by coordinates + radius;
   * `limit` defaults to 25 and `offset` to 0. `city` and `name` match by `contains`
   * (containsFilter). An administrative search reads its row range in site ID order (fetchPage),
   * so `nextOffset` is an upstream position and `totalCount` stays absent: DMAP reports no match
   * count. A proximity search scans every candidate on each call, ranks the matches nearest first
   * with a site ID tiebreak, and slices the page from that order, so its `totalCount` is the full
   * match, `nextOffset` a position in it, and each row carries the unrounded distance it was
   * ranked on.
   */
  async searchSuperfund(
    params: {
      state?: string;
      city?: string;
      name?: string;
      zipCode?: string;
      latitude?: number;
      longitude?: number;
      radiusMiles?: number;
      nplStatus?: string;
      excludeArchived?: boolean;
      offset?: number;
      limit?: number;
    },
    ctx: Context,
  ): Promise<Page<SuperfundSearchSite>> {
    const offset = params.offset ?? 0;
    const limit = params.limit ?? 25;
    const filters: DmapFilter[] = [];

    if (params.state) {
      filters.push({ column: 'fk_ref_state_code', operator: 'equals', value: params.state });
    }
    if (params.city) {
      filters.push(placeContainsFilter('city_name', params.city));
    }
    if (params.name) {
      filters.push(containsFilter('name', params.name));
    }
    if (params.zipCode) {
      // SEMS stores a ZIP+4 for some sites ("07631-2720"), so a 5-digit ZIP matches by prefix.
      filters.push({ column: 'zip_code', operator: 'beginsWith', value: params.zipCode });
    }
    const nplCode = params.nplStatus && NPL_STATUS_CODES.get(params.nplStatus);
    if (nplCode) {
      filters.push({
        column: 'npl_status_code',
        operator: nplCode.includes(',') ? 'in' : 'equals',
        value: nplCode,
      });
    }
    if (params.excludeArchived) {
      filters.push({ column: 'archived_ind', operator: 'equals', value: 'N' });
    }

    const { latitude, longitude, radiusMiles } = params;
    const proximity =
      latitude !== undefined && longitude !== undefined && radiusMiles !== undefined;
    // A coordinate search supplies its own latitude-prefix filter below.
    if (filters.length === 0 && !proximity) {
      ctx.log.debug('DMAP Superfund query: no filters, returning empty');
      return { items: [] };
    }

    ctx.log.debug('DMAP Superfund query', { state: params.state, lat: params.latitude });
    const budget = dmapBudget(
      'Superfund site search',
      'Narrow it with radius_miles, zip_code, city, name, or npl_status, or call again later.',
    );
    if (!proximity) {
      const page = await this.fetchPage<RawSemsSite>(
        (range) =>
          this.buildTableUrl('sems', 'envirofacts_site', filters, range, { sort: BY_SITE_ID }),
        filters,
        { offset, limit },
        ctx,
        budget,
      );
      return { ...page, items: page.items.map(normalizeSemsSite) };
    }

    const candidates = new Map<string, SuperfundSite & { distanceMiles: number }>();
    const wildcarded = filters.filter((f): f is CheckedFilter => f.literal !== undefined);
    const prefixes = proximityPrefixes(latitude, longitude, radiusMiles);
    /** Broad circles avoid multiplying latitude bands by many mostly empty longitude bins. */
    const broad = prefixes.longitudes.length > 4;
    const partitions = prefixes.latitudes.flatMap((latPrefix) =>
      (broad ? [undefined] : prefixes.longitudes).map((lonPrefix) => ({ latPrefix, lonPrefix })),
    );
    const pageRows = broad ? 2000 : 500;
    const siblings = new AbortController();
    const signal = AbortSignal.any([ctx.signal, siblings.signal]);
    const scanContext = { ...ctx, signal };
    const pendingPartitions = partitions.values();
    const scan = async () => {
      while (!signal.aborted) {
        const partition = pendingPartitions.next();
        if (partition.done) return;
        const { latPrefix, lonPrefix } = partition.value;
        const seen = new Set<string>();
        for (let first = 1; !signal.aborted; first += pageRows) {
          const page = await this.fetchTable<RawSemsSite>(
            this.buildTableUrl(
              'sems',
              'envirofacts_site',
              [
                ...filters,
                {
                  column: 'primary_latitude_decimal_val',
                  operator: 'beginsWith',
                  value: latPrefix,
                },
                ...(lonPrefix === undefined
                  ? []
                  : [
                      {
                        column: 'primary_longitude_decimal_val',
                        operator: 'beginsWith' as const,
                        value: lonPrefix,
                      },
                    ]),
              ],
              { first, last: first + pageRows - 1 },
              { sort: BY_SITE_ID },
            ),
            scanContext,
            budget,
          );
          if (
            page.length > 0 &&
            page.every((row) => seen.has(row.site_id || JSON.stringify(row)))
          ) {
            throw serviceUnavailable(
              'EPA DMAP repeated a Superfund candidate page. The proximity search could not be completed. Narrow the radius or add city, name, zip_code, or npl_status filters and retry.',
            );
          }
          for (const row of page) seen.add(row.site_id || JSON.stringify(row));
          for (const row of page) {
            if (!passesChecks(row, wildcarded)) continue;
            const site = normalizeSemsSite(row);
            if (site.latitude === undefined || site.longitude === undefined) continue;
            const distanceMiles = greatCircleMiles(
              latitude,
              longitude,
              site.latitude,
              site.longitude,
            );
            if (distanceMiles <= radiusMiles) {
              candidates.set(row.site_id || JSON.stringify(row), { ...site, distanceMiles });
            }
          }
          if (page.length < pageRows) break;
        }
      }
    };
    const concurrency = Math.min(
      broad ? BROAD_PROXIMITY_CONCURRENCY : PROXIMITY_CONCURRENCY,
      partitions.length,
    );
    const workers = Array.from({ length: concurrency }, async () => {
      try {
        await scan();
      } catch (error) {
        if (!siblings.signal.aborted) siblings.abort(error);
        throw error;
      }
    });
    await Promise.allSettled(workers);
    ctx.signal.throwIfAborted();
    if (siblings.signal.aborted) throw siblings.signal.reason;

    // Every call rescans the whole match, so each page is a slice of one nearest-first order.
    const ranked = [...candidates.values()].sort(
      (a, b) => a.distanceMiles - b.distanceMiles || a.siteId.localeCompare(b.siteId),
    );
    const page = slicePage(ranked, { limit, offset });
    const { items } = page;
    const coverage =
      'Proximity searches match only sites with usable coordinates. Administrative searches can also find sites without coordinates.';
    const position =
      items.length === 1 ? `site ${offset + 1}` : `sites ${offset + 1}–${offset + items.length}`;
    ctx.enrich.notice(
      items.length > 0 && items.length < ranked.length
        ? `${coverage} Showing ${position} of ${ranked.length.toLocaleString('en-US')} matching Superfund sites within the radius, nearest first.`
        : coverage,
    );
    return page;
  }

  /**
   * Fetch an exact site and exhaust its contaminant associations under one total deadline. `id` is
   * a SEMS site ID or an EPA ID: trimmed, end slashes dropped as every filter value drops them,
   * and of EPA_ID's form, it matches epa_id, uppercased; any other value matches site_id as
   * given. Contaminants are read by the resolved site's ID.
   */
  async getSuperfundSite(id: string, ctx: Context): Promise<SuperfundSiteDetail> {
    const budget = dmapBudget('Superfund site and contaminant lookup', 'Call again later.');
    const bare = trimSlashes(id.trim());
    const epaId = EPA_ID.test(bare) ? bare.toUpperCase() : undefined;
    const lookup: DmapFilter = epaId
      ? { column: 'epa_id', operator: 'equals', value: epaId }
      : { column: 'site_id', operator: 'equals', value: id };
    ctx.log.debug('DMAP Superfund site lookup', { [lookup.column]: lookup.value });
    const [row] = await this.fetchTable<RawSemsSite>(
      this.buildTableUrl('sems', 'envirofacts_site', [lookup], { first: 1, last: 1 }),
      ctx,
      budget,
    );
    if (!row) {
      throw notFound(
        epaId
          ? `No Superfund site found with EPA ID "${epaId}".`
          : `No Superfund site found with site ID "${id}".`,
        { reason: 'site_not_found', ...(epaId ? { epaId } : { siteId: id }) },
      );
    }
    const site = normalizeSemsSite(row);
    const allRows: z.infer<typeof contaminantRowsSchema> = [];
    for (let first = 1; ; first += CONTAMINANT_PAGE_ROWS) {
      const raw = await this.fetchTable<unknown>(
        this.buildTableUrl(
          'sems',
          'envirofacts_contaminants',
          [{ column: 'fk_site_id', operator: 'equals', value: site.siteId }],
          { first, last: first + CONTAMINANT_PAGE_ROWS - 1 },
          { sort: CONTAMINANT_ORDER },
        ),
        ctx,
        budget,
      );
      const parsed = contaminantRowsSchema.safeParse(raw);
      if (!parsed.success)
        throw serializationError(
          'EPA SEMS returned an invalid contaminant association. Call again later.',
          undefined,
          { cause: parsed.error },
        );
      allRows.push(...parsed.data);
      if (parsed.data.length < CONTAMINANT_PAGE_ROWS) break;
    }
    const { contaminants, associationsTotal } = groupContaminants(allRows);
    return { site, contaminants, associationsTotal };
  }

  /**
   * One page of drinking water systems by state, ZIP, county served, or system name, in PWSID
   * order; `limit` defaults to 25 and `offset` to 0. `state` is the primacy agency
   * (primacy_agency_code). `zipCode` matches the address of record by prefix, so a stored ZIP+4
   * matches its five-digit ZIP. `county`, stripped of county-equivalent suffixes (stripCountySuffix), joins
   * sdwis.geographic_area and keeps the systems that serve it (countyServedFilter). `name`
   * matches `sdwis.water_system.pws_name` by case-insensitive `contains` (containsFilter) on the
   * base table. `activeOnly` keeps pws_activity_code A.
   *
   * With `currentViolators`, the page holds only systems it reports with a current violation: a
   * state-only search asks it for the state's violators first (pageCurrentViolatorsInState); any
   * ZIP, county, or name search reads its systems first and asks about them by PWSID
   * (pageCurrentViolatorsAmong). Its requests and DMAP's share one deadline. Without it, no ECHO
   * request is made.
   *
   * `nextOffset` is an upstream position — a row in the PWSID-ordered match, or for a state
   * violation search a place in the violator list — so it can skip rows a check dropped.
   * `totalCount` is set only when the call saw the whole match: offset 0 and nothing past it.
   */
  async searchWaterSystems(
    params: {
      state?: string;
      zipCode?: string;
      county?: string;
      name?: string;
      pwsType?: WaterSystemType;
      activeOnly?: boolean;
      currentViolators?: CurrentViolatorLookup;
      offset?: number;
      limit?: number;
    },
    ctx: Context,
  ): Promise<Page<WaterSystem>> {
    const offset = params.offset ?? 0;
    const limit = params.limit ?? 25;
    const filters: DmapFilter[] = [];

    if (params.state) {
      filters.push({ column: 'primacy_agency_code', operator: 'equals', value: params.state });
    }
    if (params.zipCode) {
      // SDWIS stores ZIP+4 and nine-digit forms beside five-digit ZIPs (98104-3122, 985093400).
      filters.push({ column: 'zip_code', operator: 'beginsWith', value: params.zipCode });
    }
    const nameFilter = params.name ? containsFilter('pws_name', params.name) : undefined;
    if (nameFilter) {
      filters.push(nameFilter);
    }
    if (params.pwsType) {
      filters.push({
        column: 'pws_type_code',
        operator: 'equals',
        value: WATER_TYPE_CODES[params.pwsType],
      });
    }
    if (params.activeOnly) {
      filters.push({ column: 'pws_activity_code', operator: 'equals', value: 'A' });
    }
    const county = params.county === undefined ? undefined : countyServedFilter(params.county);
    if (filters.length === 0 && !county) return { items: [] };

    const lookup = params.currentViolators;
    const budget = callBudget(
      lookup ? 'DMAP and ECHO' : 'DMAP',
      'water system search',
      CALL_DEADLINE_MS,
      'Narrow it with zip_code, county, name, pws_type, or active_only, or call again later.',
    );
    const joinFilters = county ? [county] : [];
    const checked = [...filters, ...joinFilters].filter(
      (f): f is CheckedFilter => f.literal !== undefined,
    );
    const urlForRange = (range: { first: number; last: number }) =>
      this.buildTableUrl('sdwis', 'water_system', filters, range, {
        ...(county && {
          join: {
            table: 'sdwis.geographic_area',
            on: { left: 'pwsid', right: 'pwsid' },
            filters: joinFilters,
          },
        }),
        sort: BY_PWSID,
      });
    ctx.log.debug('DMAP water systems query', {
      state: params.state,
      zipCode: params.zipCode,
      county: params.county,
      name: params.name,
      offset,
    });

    if (lookup && params.state && !params.zipCode && !county && !nameFilter) {
      return this.pageCurrentViolatorsInState(
        { state: params.state, pwsType: params.pwsType, filters, lookup },
        { offset, limit },
        ctx,
        budget,
      );
    }
    if (lookup) {
      return this.pageCurrentViolatorsAmong(
        urlForRange,
        checked,
        lookup,
        { offset, limit },
        ctx,
        budget,
      );
    }
    const page = await this.fetchPage<RawSdwisWaterSystem>(
      urlForRange,
      checked,
      { offset, limit },
      ctx,
      budget,
    );
    const items = page.items.map((row) => normalizeSdwisWaterSystem(row));
    return {
      items,
      ...(page.nextOffset !== undefined
        ? { nextOffset: page.nextOffset }
        : offset === 0 && { totalCount: items.length }),
    };
  }

  /**
   * One page of `state`'s systems with a current violation. The violator list comes first, in
   * PWSID order: ECHO's `p_st` (the system's location; an EPA region code or NN selects that
   * primacy agency's systems) narrowed by `p_systyp`. Each PWSID_CHUNK_SIZE slice of it from
   * `offset` is then read whole with `pwsid in` and the search's own filters, which keep `state`
   * a primacy-agency filter (WA's list also names systems in WA under EPA Region 10 primacy, and
   * those drop out here) and apply active_only. The walk stops once `limit + 1` systems are kept;
   * `nextOffset` is the list position of the first one left over. `totalCount` is exact when the
   * walk read the whole list from position 0: WA's 166 violators are one slice.
   */
  private async pageCurrentViolatorsInState(
    search: {
      state: string;
      pwsType: WaterSystemType | undefined;
      filters: DmapFilter[];
      lookup: CurrentViolatorLookup;
    },
    { offset, limit }: { offset: number; limit: number },
    ctx: Context,
    budget: CallBudget,
  ): Promise<Page<WaterSystem>> {
    const { state, pwsType, filters, lookup } = search;
    const { pwsids } = await lookup({ state, ...(pwsType && { systemType: pwsType }) }, budget);
    const violators = [...pwsids];
    const kept: KeptSystem[] = [];
    let start = offset;
    for (; start < violators.length && kept.length <= limit; start += PWSID_CHUNK_SIZE) {
      const chunk = violators.slice(start, start + PWSID_CHUNK_SIZE);
      const url = this.buildTableUrl(
        'sdwis',
        'water_system',
        [...filters, { column: 'pwsid', operator: 'in', value: chunk.join(',') }],
        { first: 1, last: chunk.length },
      );
      ctx.log.debug('DMAP water systems lookup', { state, start, chunkSize: chunk.length });
      const rows = await this.fetchTable<RawSdwisWaterSystem>(url, ctx, budget);
      const byPwsid = new Map(rows.map((row) => [row.pwsid, row]));
      for (const [i, pwsid] of chunk.entries()) {
        const row = byPwsid.get(pwsid);
        if (row) kept.push({ row, position: start + i });
      }
    }
    return violatorPage(kept, limit, offset === 0 && start >= violators.length);
  }

  /**
   * One page of a ZIP, county, or name search's systems with a current violation. It reads
   * VIOLATION_CHECK_ROWS rows of the PWSID-ordered match from `offset` in one request, keeps the
   * rows passing `checked` (county and/or punctuated name checks), and looks them up
   * PWSID_CHUNK_SIZE at a time until `limit + 1` violators are found; `nextOffset` is the row
   * position of the first one left over. A full read that leaves the page short has rows past it
   * unchecked, so `nextOffset` is the next row and a notice says so. `totalCount` is exact when
   * every row from position 0 was checked.
   */
  private async pageCurrentViolatorsAmong(
    urlForRange: (range: { first: number; last: number }) => string,
    checked: CheckedFilter[],
    lookup: CurrentViolatorLookup,
    { offset, limit }: { offset: number; limit: number },
    ctx: Context,
    budget: CallBudget,
  ): Promise<Page<WaterSystem>> {
    const rows = await this.fetchTable<RawSdwisWaterSystem>(
      urlForRange({ first: offset + 1, last: offset + VIOLATION_CHECK_ROWS }),
      ctx,
      budget,
    );
    const candidates = rows.flatMap((row, i) =>
      row.pwsid !== undefined && passesChecks(row, checked)
        ? [{ row, pwsid: row.pwsid, position: offset + i }]
        : [],
    );
    const kept: KeptSystem[] = [];
    let start = 0;
    for (; start < candidates.length && kept.length <= limit; start += PWSID_CHUNK_SIZE) {
      const batch = candidates.slice(start, start + PWSID_CHUNK_SIZE);
      const { pwsids } = await lookup({ pwsids: batch.map((c) => c.pwsid) }, budget);
      kept.push(...batch.filter((c) => pwsids.has(c.pwsid)));
    }
    const fullRead = rows.length === VIOLATION_CHECK_ROWS;
    const page = violatorPage(kept, limit, offset === 0 && !fullRead && start >= candidates.length);
    if (page.nextOffset !== undefined || !fullRead) return page;
    const next = offset + VIOLATION_CHECK_ROWS;
    ctx.enrich.notice(
      `The violation check read ${VIOLATION_CHECK_ROWS.toLocaleString('en-US')} systems from offset ${offset.toLocaleString('en-US')} and found ${kept.length} with a current violation; systems from offset ${next.toLocaleString('en-US')} on were not checked in this call.`,
    );
    return { ...page, nextOffset: next };
  }
}

/** A water system a violation check kept, with its upstream position. */
interface KeptSystem {
  position: number;
  row: RawSdwisWaterSystem;
}

/**
 * The page a violation check returns: the first `limit` kept systems, `nextOffset` at the first
 * one past them, and `totalCount` when `sawWholeMatch`.
 */
function violatorPage(
  kept: KeptSystem[],
  limit: number,
  sawWholeMatch: boolean,
): Page<WaterSystem> {
  const next = kept[limit];
  return {
    items: kept.slice(0, limit).map(({ row }) => normalizeSdwisWaterSystem(row, true)),
    ...(next && { nextOffset: next.position }),
    ...(sawWholeMatch && { totalCount: kept.length }),
  };
}

// --- Init/accessor pattern ---

let _service: DmapService | undefined;

export function initDmapService(config: AppConfig, storage: StorageService): void {
  _service = new DmapService(config, storage);
}

export function getDmapService(): DmapService {
  if (!_service) {
    throw new Error('DmapService not initialized — call initDmapService() in setup()');
  }
  return _service;
}
