/**
 * @fileoverview The bare county name every county filter matches on, shared by the tool inputs and
 * the SDWIS `county_served` row check.
 * @module services/county-name
 */

/** County-equivalent suffixes; "city and borough" precedes "borough" so Juneau keeps no "CITY AND". */
const COUNTY_SUFFIX = /\s(city and borough|county|parish|borough|census area|municipality)$/i;

/**
 * Strip a trailing county-equivalent suffix (County, Parish, Borough, City and Borough, Census
 * Area, Municipality) after NFC normalization and space collapse, preserving input casing so
 * camelCase names ("DuPage", "McLean", "DeKalb", "DeWitt") stay intact for DMAP prefix detection.
 * Linear in the name: whitespace collapses in one pass before the suffix check anchors on one
 * space.
 */
export function stripCountySuffix(county: string): string {
  const collapsed = county.normalize('NFC').trim().replace(/\s+/g, ' ');
  const suffix = COUNTY_SUFFIX.exec(collapsed);
  return suffix ? collapsed.slice(0, suffix.index).trimEnd() : collapsed;
}

/**
 * A county name trimmed, uppercased, and without a trailing county-equivalent suffix (County,
 * Parish, Borough, City and Borough, Census Area, Municipality): "KING", never "KING COUNTY", so a
 * suffixed input still matches. Linear in the name.
 */
export function bareCountyName(county: string): string {
  return stripCountySuffix(county).toUpperCase();
}
