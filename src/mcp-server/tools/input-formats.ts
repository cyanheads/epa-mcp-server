/**
 * @fileoverview Shared input formats for state codes, ZIP codes (single values, and the lists the
 * ECHO searches take), calendar dates, and TRI facility and chemical IDs: the advertised schemas,
 * and the normalizers that turn a parsed value into what the upstreams match.
 * @module mcp-server/tools/input-formats
 */

import { z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode, validationError } from '@cyanheads/mcp-ts-core/errors';
import { formatNotice } from '@/mcp-server/tools/format-notice.js';

/**
 * Every postal state and territory code filed across all EPA datasets: the 50 states, DC, the
 * five inhabited territories (PR, VI, GU, AS, MP), the freely associated states (FM, MH, PW), and
 * UM (US Minor Outlying Islands).
 */
export const POSTAL_STATE_CODES: ReadonlySet<string> = new Set(
  'AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC PR VI GU AS MP FM MH PW UM'.split(
    ' ',
  ),
);

/**
 * Tribal and EPA region codes (`NN` for Navajo Nation and `01`–`10` for EPA regions) used as
 * `primacy_agency_code` in SDWIS (`epa_water_search_systems`), never in TRI or Superfund.
 */
const TRIBAL_STATE_CODES: ReadonlySet<string> = new Set([
  'NN',
  '01',
  '02',
  '03',
  '04',
  '05',
  '06',
  '07',
  '08',
  '09',
  '10',
]);

/**
 * Every code an EPA upstream files records under: {@link POSTAL_STATE_CODES} plus
 * {@link TRIBAL_STATE_CODES} (`NN` and EPA region codes `01`–`10` for SDWIS tribal systems).
 */
export const STATE_CODES: ReadonlySet<string> = new Set([
  ...POSTAL_STATE_CODES,
  ...TRIBAL_STATE_CODES,
]);

/**
 * Unambiguous full names (lowercased, single-space separated) for every non-region code in
 * {@link STATE_CODES}: the 50 states, DC, the five inhabited territories, the three freely
 * associated states, UM, and NN, plus documented variants for DC, VI, FM, and UM. EPA region codes
 * 01–10 have no name aliases.
 */
const STATE_NAMES: ReadonlyMap<string, string> = new Map([
  ['alabama', 'AL'],
  ['alaska', 'AK'],
  ['arizona', 'AZ'],
  ['arkansas', 'AR'],
  ['california', 'CA'],
  ['colorado', 'CO'],
  ['connecticut', 'CT'],
  ['delaware', 'DE'],
  ['florida', 'FL'],
  ['georgia', 'GA'],
  ['hawaii', 'HI'],
  ['idaho', 'ID'],
  ['illinois', 'IL'],
  ['indiana', 'IN'],
  ['iowa', 'IA'],
  ['kansas', 'KS'],
  ['kentucky', 'KY'],
  ['louisiana', 'LA'],
  ['maine', 'ME'],
  ['maryland', 'MD'],
  ['massachusetts', 'MA'],
  ['michigan', 'MI'],
  ['minnesota', 'MN'],
  ['mississippi', 'MS'],
  ['missouri', 'MO'],
  ['montana', 'MT'],
  ['nebraska', 'NE'],
  ['nevada', 'NV'],
  ['new hampshire', 'NH'],
  ['new jersey', 'NJ'],
  ['new mexico', 'NM'],
  ['new york', 'NY'],
  ['north carolina', 'NC'],
  ['north dakota', 'ND'],
  ['ohio', 'OH'],
  ['oklahoma', 'OK'],
  ['oregon', 'OR'],
  ['pennsylvania', 'PA'],
  ['rhode island', 'RI'],
  ['south carolina', 'SC'],
  ['south dakota', 'SD'],
  ['tennessee', 'TN'],
  ['texas', 'TX'],
  ['utah', 'UT'],
  ['vermont', 'VT'],
  ['virginia', 'VA'],
  ['washington', 'WA'],
  ['west virginia', 'WV'],
  ['wisconsin', 'WI'],
  ['wyoming', 'WY'],
  ['district of columbia', 'DC'],
  ['washington dc', 'DC'],
  ['washington, dc', 'DC'],
  ['washington,dc', 'DC'],
  ['washington d.c.', 'DC'],
  ['washington, d.c.', 'DC'],
  ['washington,d.c.', 'DC'],
  ['puerto rico', 'PR'],
  ['virgin islands', 'VI'],
  ['u.s. virgin islands', 'VI'],
  ['us virgin islands', 'VI'],
  ['united states virgin islands', 'VI'],
  ['guam', 'GU'],
  ['american samoa', 'AS'],
  ['northern mariana islands', 'MP'],
  ['micronesia', 'FM'],
  ['federated states of micronesia', 'FM'],
  ['marshall islands', 'MH'],
  ['palau', 'PW'],
  ['u.s. minor outlying islands', 'UM'],
  ['us minor outlying islands', 'UM'],
  ['united states minor outlying islands', 'UM'],
  ['navajo nation', 'NN'],
]);

const MAX_STATE_NAME_LENGTH = Math.max(...[...STATE_NAMES.keys()].map((key) => key.length));

/**
 * Trims surrounding whitespace and collapses internal whitespace runs to single spaces in one
 * pass, stopping as soon as the collapsed length passes `MAX_STATE_NAME_LENGTH`.
 */
function collapseStateName(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  let out = '';
  let inSpace = false;
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if (code === 32 || (code >= 9 && code <= 13) || (code > 127 && /\s/.test(trimmed.charAt(i)))) {
      inSpace = true;
      continue;
    }
    if (inSpace) {
      if (out.length + 1 >= MAX_STATE_NAME_LENGTH) return undefined;
      out += ' ';
      inSpace = false;
    }
    if (out.length >= MAX_STATE_NAME_LENGTH) return undefined;
    out += trimmed.charAt(i);
  }
  return out;
}

/**
 * Resolves a full US state or territory name (or listed unambiguous variant) to its 2-letter code,
 * ignoring case and surrounding/internal whitespace. Returns `undefined` for unknown names and
 * for EPA region codes (01–10 have no name aliases).
 */
export function resolveStateName(raw: string): string | undefined {
  const collapsed = collapseStateName(raw);
  return collapsed ? STATE_NAMES.get(collapsed.toLowerCase()) : undefined;
}

/*
 * Advertised patterns accept every form the server answers. Zod drops regex flags from the JSON
 * Schema, so case lives in the character class. The optional variants also accept a blank value,
 * which the normalizers read as omitted. Each pattern is linear: no two adjacent quantified parts
 * can match the same character.
 */
const STATE_PATTERN = /^\s*[A-Za-z0-9]{2}\s*$/;
const OPTIONAL_STATE_PATTERN = /^\s*(?:[A-Za-z0-9]{2}\s*)?$/;
const ZIP_PATTERN = /^\s*\d{5}(?:-?\d{4})?\s*$/;
const OPTIONAL_ZIP_PATTERN = /^\s*(?:\d{5}(?:-?\d{4})?\s*)?$/;
const OPTIONAL_DATE_PATTERN = /^\s*(?:\d{4}-\d{2}-\d{2}\s*)?$/;
/**
 * Every tri.tri_facility ID is 15 letters or digits (all 64,990 rows, 2026-11-15); DMAP answers
 * one the same with surrounding whitespace, end slashes, or lowercase letters.
 */
const TRI_FACILITY_ID_PATTERN = /^\s*\/*[0-9A-Za-z]{15}\/*\s*$/;
/**
 * A TRI chemical ID (all 860 tri.tri_chem_info rows, 2026-11-15): a CAS Registry Number of at
 * most 10 digits, hyphenated or not, leading zeros optional; a category code, N and three digits;
 * or one of TRI's four placeholders.
 */
const OPTIONAL_CHEMICAL_ID_PATTERN =
  /^\s*(?:(?:\d{2,7}-\d{2}-\d|\d{5,10}|[Nn]\d{3}|MIXTURE|TRD SECRT|NA|INVALID)\s*)?$/;

const STATE_FORM =
  'Expected a 2-letter USPS code such as "WA" or "PR". Tribal water systems, searched with epa_water_search_systems, file under an EPA region code 01–10 or NN.';
const ZIP_FORM =
  'Expected a 5-digit ZIP code such as "98108"; a ZIP+4 such as "98108-1234" is also accepted.';
const DATE_FORM = 'Expected a calendar date as YYYY-MM-DD, such as "2026-11-02".';
const TRI_FACILITY_ID_FORM =
  'Expected a 15-character TRI facility ID such as "98108THBNG7500E", the facilityId epa_tri_search_releases returns. A 12-digit EPA Registry ID is a different identifier; epa_echo_get_facility lists its TRI facility IDs as triFacilityIds.';
const CHEMICAL_ID_FORM =
  'Expected a CAS Registry Number such as "71-43-2" (hyphens and leading zeros optional, at most 10 digits), a TRI category code such as "N420", or a chemicalId as the TRI tools return it.';

/** Advertises the 2-character code `pattern` while also accepting full state/territory names. */
const stateValueSchema = (pattern: RegExp) =>
  z
    .string()
    .meta({ pattern: pattern.source })
    .refine((value) => pattern.test(value) || resolveStateName(value) !== undefined, STATE_FORM);

/** Required `state` input. Pair with {@link normalizeState} and spread {@link invalidStateError} into `errors[]`. */
export const stateSchema = (description: string) =>
  stateValueSchema(STATE_PATTERN).describe(description);

/** Optional `state` input; a blank value reads as omitted. */
export const optionalStateSchema = (description: string) =>
  stateValueSchema(OPTIONAL_STATE_PATTERN).optional().describe(description);

/** Optional `zip_code` input: 5 digits or a ZIP+4, hyphenated or not; a blank value reads as omitted. */
export const optionalZipSchema = (description: string) =>
  z.string().regex(OPTIONAL_ZIP_PATTERN, ZIP_FORM).optional().describe(description);

/**
 * Most codes one ECHO search list takes. ECHO stops processing a request's filter values at about
 * 2,900 characters, shared across parameters (487 ZIP codes pass, 496 fail), and 100 state codes
 * beside 300 ZIP codes pass on both ECHO searches with every other filter set. Time sets the lower
 * ZIP bound: ECHO's facility discovery grows faster than the ZIP list (150 ZIPs 2–3 s, 200 ZIPs
 * 9–13 s, 300 ZIPs 41–58 s against the 58 s search budget). A state list costs by its match, not
 * its length, so its bound stays at the character limit.
 */
const STATE_LIST_MAX = 100;
const ZIP_LIST_MAX = 200;

/**
 * Splits a comma-joined string into up to `max + 1` non-blank elements in a single linear pass
 * without allocating an array for skipped empty segments. When `mergeDc` is true, adjacent
 * `Washington` + `DC` / `D.C.` segments rejoin into one DC entry before blank filtering and the
 * `max + 1` cap, so `"Washington, D.C."` stays intact while `"Washington, Oregon"` stays two.
 */
function scanCommaList(text: string, max: number, mergeDc: boolean): string[] | undefined {
  const kept: string[] = [];
  const limit = max + 1;
  let start = 0;
  const len = text.length;
  while (start <= len && kept.length < limit) {
    let comma = text.indexOf(',', start);
    if (comma === -1) comma = len;
    if (comma > start) {
      const segment = text.slice(start, comma);
      const trimmed = segment.trim();
      if (trimmed.length > 0) {
        if (
          mergeDc &&
          comma < len &&
          trimmed.length === 10 &&
          trimmed.toLowerCase() === 'washington'
        ) {
          let nextComma = text.indexOf(',', comma + 1);
          if (nextComma === -1) nextComma = len;
          const right = text.slice(comma + 1, nextComma).trim();
          const rightLower = right.length === 2 || right.length === 4 ? right.toLowerCase() : '';
          if (rightLower === 'dc' || rightLower === 'd.c.') {
            kept.push(`${trimmed}, ${right}`);
            start = nextComma + 1;
            continue;
          }
        }
        kept.push(segment);
      }
    }
    start = comma + 1;
  }
  return kept.length > 0 ? kept : undefined;
}

/**
 * A list input's elements, before the schema checks them: a string is a comma-joined list, or a
 * JSON-stringified one when it opens with `[`. Blank elements drop out, and an empty list reads as
 * omitted. A list longer than `max` keeps one element past it, so the schema rejects its length
 * without checking and reporting every element.
 */
const asList =
  (max: number, mergeDc = false) =>
  (value: unknown): unknown => {
    if (typeof value === 'string') {
      if (value.trimStart().startsWith('[')) {
        try {
          const parsed: unknown = JSON.parse(value);
          if (!Array.isArray(parsed)) return parsed;
          return filterArrayList(parsed, max);
        } catch {
          // Not JSON ("[WA"): split like any other string, so the element fails the code form.
        }
      }
      return scanCommaList(value, max, mergeDc);
    }
    if (!Array.isArray(value)) return value;
    return filterArrayList(value, max);
  };

/** Drops blank string elements and keeps at most `max + 1` entries so length validation stays bounded. */
function filterArrayList(list: readonly unknown[], max: number): unknown[] | undefined {
  const kept: unknown[] = [];
  const limit = max + 1;
  for (const element of list) {
    if (typeof element === 'string' && element.trim() === '') continue;
    kept.push(element);
    if (kept.length >= limit) break;
  }
  return kept.length > 0 ? kept : undefined;
}

/**
 * Optional list of 2-character `state` codes (or full US state/territory names) for the ECHO
 * searches, at most 100. A plain or comma-joined string is read as the list it names, keeping
 * comma-bearing DC forms (`"Washington, D.C."`, `"Washington, DC"`) intact. Pair with
 * {@link normalizeStateList}.
 */
export const stateListSchema = (description: string) =>
  z
    .preprocess(
      asList(STATE_LIST_MAX, true),
      z
        .array(stateValueSchema(STATE_PATTERN))
        .max(
          STATE_LIST_MAX,
          `Pass at most ${STATE_LIST_MAX} state codes; split a longer list across calls.`,
        )
        .optional(),
    )
    .describe(description);

/**
 * Optional list of `zip_code` values (5 digits or a ZIP+4) for the ECHO searches, at most 200. A
 * plain or comma-joined string is read as the list it names. Pair with {@link normalizeZipList}.
 */
export const zipListSchema = (description: string) =>
  z
    .preprocess(
      asList(ZIP_LIST_MAX),
      z
        .array(z.string().regex(ZIP_PATTERN, ZIP_FORM))
        .max(
          ZIP_LIST_MAX,
          `Pass at most ${ZIP_LIST_MAX} ZIP codes; split a longer list across calls.`,
        )
        .optional(),
    )
    .describe(description);

/** Optional YYYY-MM-DD input that must name a real calendar day; a blank value reads as omitted. */
export const optionalDateSchema = (description: string) =>
  z
    .string()
    // A value that fails the form never reaches the calendar check, so it carries one message.
    .regex(OPTIONAL_DATE_PATTERN, { message: DATE_FORM, abort: true })
    .refine((value) => {
      const date = value.trim();
      return date === '' || isCalendarDate(date);
    }, `Not a calendar date. ${DATE_FORM}`)
    .optional()
    .describe(description);

/** Required TRI `facility_id` input. Pair with {@link normalizeTriFacilityId}. */
export const triFacilityIdSchema = (description: string) =>
  z
    .string({ error: TRI_FACILITY_ID_FORM })
    .regex(TRI_FACILITY_ID_PATTERN, TRI_FACILITY_ID_FORM)
    .describe(description);

/**
 * Optional `chemical_id` input whose CAS number must carry a valid check digit; a blank value reads
 * as omitted. Pair with {@link normalizeChemicalId}.
 */
export const optionalChemicalIdSchema = (description: string) =>
  z
    .string()
    // A value that fails the form never reaches the check digit, so it carries one message.
    .regex(OPTIONAL_CHEMICAL_ID_PATTERN, { message: CHEMICAL_ID_FORM, abort: true })
    .refine((value) => {
      const id = value.trim();
      return !/^\d/.test(id) || casCheckDigitHolds(id.replaceAll('-', ''));
    }, `The CAS Registry Number fails its check digit. ${CHEMICAL_ID_FORM}`)
    .optional()
    .describe(description);

/**
 * Whether a CAS number's last digit is its check digit: the other digits, each times its place
 * counted from the right, summed mod 10. Leading zeros add nothing.
 */
function casCheckDigitHolds(digits: string): boolean {
  let sum = 0;
  for (let place = 1; place < digits.length; place++) {
    sum += Number(digits[digits.length - 1 - place]) * place;
  }
  return sum % 10 === Number(digits.at(-1));
}

/** True when `date` (YYYY-MM-DD) names a day that exists, so "2026-02-30" is false. */
export function isCalendarDate(date: string): boolean {
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

/**
 * Error contract entry for {@link normalizeState}'s membership check on drinking-water searches
 * (which accept EPA region codes `01`–`10` and `NN`). Spread into `errors[]`.
 */
export const invalidStateError = {
  reason: 'invalid_state',
  code: JsonRpcErrorCode.ValidationError,
  when: 'state is not a US state, territory, or EPA region code.',
  recovery:
    'Use a 2-letter USPS code such as WA, DC, or PR. Tribal water systems, searched with epa_water_search_systems, file under an EPA region code 01–10 or NN.',
  thrownBy: 'service',
} as const;

/**
 * Error contract entry for {@link normalizePostalState}'s membership check on TRI and Superfund
 * searches (postal state/territory codes only; `01`–`10` and `NN` hold no rows there).
 */
export const invalidPostalStateError = {
  reason: 'invalid_state',
  code: JsonRpcErrorCode.ValidationError,
  when: 'state is not a US state or territory postal code.',
  recovery:
    'Use a 2-letter USPS state or territory code such as WA, DC, or PR (EPA region codes 01–10 and NN apply only to epa_water_search_systems).',
  thrownBy: 'service',
} as const;

const NAVAJO_POSTAL_RECOVERY =
  'Search by the 2-letter USPS code of the state the site or facility is in (AZ, NM, or UT for Navajo Nation).';

/**
 * Enrichment field for tools that normalize full state or territory names. Pair with
 * {@link stateNoticeTrailer}.
 */
export const stateNoticeEnrichment = {
  stateNotice: z
    .string()
    .optional()
    .describe('Present when a state or territory name mapped to its code.'),
};

/** `enrichmentTrailer` entry for {@link stateNoticeEnrichment}. */
export const stateNoticeTrailer = {
  stateNotice: { render: formatNotice },
};

/**
 * A parsed `state` value for datasets that use USPS state/territory postal codes only (TRI and
 * Superfund): rejects EPA region codes `01`–`10` and `NN` (including `"Navajo Nation"`) as
 * `invalid_state` with dataset-specific recovery, without emitting a `stateNotice`.
 * @throws McpError `ValidationError` with reason `invalid_state` when not in {@link POSTAL_STATE_CODES}.
 */
export function normalizePostalState(raw: string): { state: string; notice?: string };
export function normalizePostalState(raw: string | undefined): { state?: string; notice?: string };
export function normalizePostalState(raw: string | undefined): { state?: string; notice?: string } {
  const normalized = normalizeState(raw);
  if (!normalized.state || POSTAL_STATE_CODES.has(normalized.state)) return normalized;
  if (normalized.state === 'NN') {
    throw validationError(
      'state "NN" (Navajo Nation) is not used by this dataset; search by the state the site is in (AZ, NM, or UT).',
      {
        reason: invalidPostalStateError.reason,
        state: 'NN',
        recovery: { hint: NAVAJO_POSTAL_RECOVERY },
      },
    );
  }
  throw validationError(
    `state "${normalized.state}" is an EPA region code used only by epa_water_search_systems, not a US state or territory postal code.`,
    {
      reason: invalidPostalStateError.reason,
      state: normalized.state,
      recovery: { hint: invalidPostalStateError.recovery },
    },
  );
}

/**
 * A parsed `state` value as the upstreams match it: trimmed and uppercased 2-character code, or a
 * full US state/territory name resolved to its code with a mapping `notice`. Returns `{}` for a
 * blank optional value.
 * @throws McpError `ValidationError` with reason `invalid_state` when the code is not in {@link STATE_CODES}.
 */
export function normalizeState(raw: string): { state: string; notice?: string };
export function normalizeState(raw: string | undefined): { state?: string; notice?: string };
export function normalizeState(raw: string | undefined): { state?: string; notice?: string } {
  const trimmed = raw?.trim();
  if (!trimmed) return {};
  let invalid: string;
  if (STATE_PATTERN.test(trimmed)) {
    const code = trimmed.toUpperCase();
    if (STATE_CODES.has(code)) return { state: code };
    invalid = code;
  } else {
    const collapsed = collapseStateName(trimmed);
    const mapped = collapsed ? STATE_NAMES.get(collapsed.toLowerCase()) : undefined;
    if (mapped && collapsed) {
      return { state: mapped, notice: `state "${collapsed}" read as ${mapped}` };
    }
    invalid = collapsed ?? trimmed;
  }
  throw validationError(
    `state "${invalid}" is not a US state, DC, territory, or EPA region code.`,
    { reason: invalidStateError.reason, state: invalid },
  );
}

/**
 * A parsed state list as ECHO matches it: each code trimmed and uppercased (or full US
 * state/territory name resolved to its code with a deduplicated mapping `notice`), once, in
 * first-seen order, or `{}` when the list is omitted or empty. No membership check on 2-character
 * codes: ECHO files records under codes outside {@link STATE_CODES} (DM for offshore Gulf of
 * Mexico platforms, Canadian provinces, MX), so a well-formed code it holds nothing under is an
 * empty result, not an error.
 */
export function normalizeStateList(list: readonly string[] | undefined): {
  states?: string[];
  notice?: string;
} {
  if (!list?.length) return {};
  const codes = new Set<string>();
  const seenNames = new Set<string>();
  const notices: string[] = [];
  for (const raw of list) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (STATE_PATTERN.test(trimmed)) {
      codes.add(trimmed.toUpperCase());
      continue;
    }
    const collapsed = collapseStateName(trimmed);
    if (collapsed) {
      const key = collapsed.toLowerCase();
      const mapped = STATE_NAMES.get(key);
      if (mapped) {
        codes.add(mapped);
        if (!seenNames.has(key)) {
          seenNames.add(key);
          notices.push(`state "${collapsed}" read as ${mapped}`);
        }
        continue;
      }
    }
    codes.add(trimmed.toUpperCase());
  }
  if (codes.size === 0) return {};
  return {
    states: [...codes],
    ...(notices.length > 0 && { notice: notices.join('; ') }),
  };
}

/** A parsed `zip_code` value as its first five digits, or `undefined` for a blank optional value. */
export function normalizeZip(raw: string): string;
export function normalizeZip(raw: string | undefined): string | undefined;
export function normalizeZip(raw: string | undefined): string | undefined {
  return raw?.trim().slice(0, 5) || undefined;
}

/**
 * A parsed ZIP list as each code's first five digits (ECHO matches a ZIP+4 element to nothing),
 * once, in first-seen order, or `undefined` when the list is omitted or empty.
 */
export function normalizeZipList(list: readonly string[] | undefined): string[] | undefined {
  return list?.length ? [...new Set(list.map((zip) => normalizeZip(zip)))] : undefined;
}

/** A parsed optional date, trimmed, or `undefined` for a blank value. */
export function normalizeDate(raw: string | undefined): string | undefined {
  return raw?.trim() || undefined;
}

/**
 * A parsed TRI `facility_id` as DMAP matches it: its 15 characters, uppercased. The schema admits
 * only whitespace and slashes around them, so dropping both leaves the ID.
 */
export function normalizeTriFacilityId(raw: string): string {
  return raw.replace(/[\s/]/g, '').toUpperCase();
}

/**
 * A parsed `chemical_id` as DMAP matches tri_chem_id, or `undefined` for a blank value: a CAS
 * number as 10 zero-padded digits (DMAP matches no other form of it), a category code uppercased,
 * a placeholder as given.
 */
export function normalizeChemicalId(raw: string | undefined): string | undefined {
  const id = raw?.trim();
  if (!id) return;
  return /^\d/.test(id) ? id.replaceAll('-', '').padStart(10, '0') : id.toUpperCase();
}
