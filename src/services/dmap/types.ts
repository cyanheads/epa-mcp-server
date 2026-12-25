/**
 * @fileoverview DMAP (Envirofacts) API response types and normalized domain types.
 * @module services/dmap/types
 */

/**
 * Raw row from tri.tri_form_r_ez (Envirofacts Form R / Form A easy view).
 * Declares only the non-PII columns read by DmapService; the 12 PII/contact columns
 * (`asgn_public_*`, `public_contact_*`, `public_phone_ext`, `certif_*`), `water_release_1..3`
 * (stored in pounds on N150), and `uninj_total_release` (stored in pounds on N150) are excluded.
 */
export interface RawTriFormREz {
  air_total_release?: string | number | null;
  /** Chemical name — actual field name in tri.tri_form_r_ez */
  cas_chem_name?: string;
  /** County name as the state reported it — usually bare and uppercase ("KING"), sometimes suffixed ("CALCASIEU PARISH") */
  county_name?: string;
  /** Submission control number — deterministic tiebreak for paging */
  doc_ctrl_num?: string;
  /** 12-digit EPA Facility Registry Service ID — the registry_id epa_echo_get_facility takes */
  epa_registry_id?: string | null;
  facility_name?: string;
  /** "L" for Form R (long form with quantities), "S" for Form A (short certification form) */
  form_type_ind?: string | null;
  fugitive_release_na?: string | null;
  fugitive_release_range_code?: string | null;
  land_total_release?: string | number | null;
  land_trea_release_na?: string | null;
  land_trea_release_range_code?: string | null;
  landf_8795_release_na?: string | null;
  landf_8795_release_range_code?: string | null;
  /**
   * Form R Section 8.8 one-time release quantity: releases from remedial actions, catastrophic
   * events, or one-time events not associated with production. Already counted in Section 5
   * per-medium releases and off-site transfers.
   */
  one_time_release_qty?: string | number | null;
  one_time_release_qty_na?: string | null;
  oth_disp_release_na?: string | null;
  oth_disp_release_range_code?: string | null;
  oth_landf_release_na?: string | null;
  oth_landf_release_range_code?: string | null;
  oth_surf_imp_release_na?: string | null;
  oth_surf_release_range_code?: string | null;
  rcra_c_release_na?: string | null;
  rcra_c_release_range_code?: string | null;
  reporting_year?: string | number;
  stack_release_na?: string | null;
  stack_release_range_code?: string | null;
  /** Parent company as TRI standardizes it; "NA" or null when the facility reported none */
  standardized_parent_company?: string | null;
  state_abbr?: string;
  sub_surf_imp_release_na?: string | null;
  sub_surf_release_range_code?: string | null;
  surf_imp_release_na?: string | null;
  surf_release_range_code?: string | null;
  total_off_site_release?: string | number | null;
  total_on_off_site_release?: string | number | null;
  total_on_site_release?: string | number | null;
  /**
   * TRI chemical or category ID: a CAS number zero-padded to 10 digits (`0000071432`), an
   * N-prefixed category code (`N420`), or a placeholder. N150 (dioxin and dioxin-like compounds)
   * is reported in grams; every other chemical in pounds.
   */
  tri_chem_id?: string;
  tri_facility_id?: string;
  uninj_8795_release_na?: string | null;
  uninj_8795_release_range_code?: string | null;
  uninj_8795_tot_rel?: string | number | null;
  uninj_i_release_na?: string | null;
  uninj_i_release_range_code?: string | null;
  uninj_i_tot_rel?: string | number | null;
  uninj_iiv_release_na?: string | null;
  uninj_iiv_release_range_code?: string | null;
  uninj_iiv_tot_rel?: string | number | null;
  water_release_na_1?: string | null;
  water_release_na_2?: string | null;
  water_release_na_3?: string | null;
  water_release_range_code_1?: string | null;
  water_release_range_code_2?: string | null;
  water_release_range_code_3?: string | null;
  water_total_release?: string | number | null;
  [key: string]: string | number | null | undefined;
}

/** Raw row from sems.envirofacts_site table. */
export interface RawSemsSite {
  archived_ind?: string | null;
  city_name?: string;
  county_name?: string;
  epa_id?: string | null;
  federal_facility_ind?: string | null;
  /** Actual FIPS field name — county_fips_code does not exist */
  fips_code?: string;
  fk_ref_state_code?: string;
  /** Actual site name field — site_name is null in SEMS */
  name?: string;
  non_npl_status_name?: string | null;
  npl_status_code?: string;
  npl_status_name?: string | null;
  primary_latitude_decimal_val?: string | number;
  primary_longitude_decimal_val?: string | number;
  site_id?: string;
  /** Actual street address field — street_address_1 does not exist */
  street_addr_txt?: string;
  zip_code?: string;
  [key: string]: string | number | null | undefined;
}

/**
 * Raw row from sdwis.water_system table. A county search's rows also carry the joined
 * sdwis.geographic_area columns; DMAP prefixes the ones both tables have
 * (`sdwis.geographic_area.pwsid`), so the water_system columns keep their names.
 */
export interface RawSdwisWaterSystem {
  /** Actual city field — city_served does not exist */
  city_name?: string;
  /** sdwis.geographic_area: the counties served, comma-joined ("Dallas,Johnson") */
  county_served?: string;
  population_served_count?: string | number;
  primacy_agency_code?: string;
  primary_source_code?: string;
  /** Actual activity field — active_flag does not exist; 'A' = active */
  pws_activity_code?: string;
  pws_name?: string;
  pws_type_code?: string;
  pwsid?: string;
  zip_code?: string;
  [key: string]: string | number | undefined;
}

/**
 * Normalized TRI chemical release record from tri.tri_form_r_ez.
 * Form R rows carry EPA's published totals (`totalOnSiteReleasesInLbs`, `offSiteReleasesInLbs`,
 * `totalReleasesInLbs`), `includesRangeEstimate` when any on-site release range-code column is
 * set, and `oneTimeReleaseInLbs` when reported; per-medium `releasesTo*InLbs` fields are included
 * on `getTriReleases` and opt-in on `searchTriReleases`. Form A certifications (`formType: 'A'`)
 * omit all quantity fields and `includesRangeEstimate`. Every quantity is in pounds: dioxin
 * (`N150`) is converted from grams and marked with `reportedUnit: 'grams'`.
 */
export interface TriRelease {
  /** CAS Registry Number, hyphenated, derived from a numeric `chemicalId`; absent otherwise */
  casNumber?: string;
  /** tri_chem_id as TRI records it: a 10-digit zero-padded CAS number, an N-prefixed category code, or a placeholder (MIXTURE, TRD SECRT, NA, INVALID) */
  chemicalId?: string;
  chemicalName: string;
  facilityId: string;
  /** 'A' for a Form A certification (quantities not reported); absent for Form R */
  formType?: 'A';
  /** True when at least one of the 16 on-site release range-code columns is set (totals use EPA midpoint) */
  includesRangeEstimate?: boolean;
  /** EPA's published off-site release total (total_off_site_release) in lbs */
  offSiteReleasesInLbs?: number;
  /** Form R Section 8.8 one-time release quantity (one_time_release_qty) in lbs */
  oneTimeReleaseInLbs?: number;
  /** On-site air releases (air_total_release) in lbs */
  releasesToAirInLbs?: number;
  /** On-site land releases excluding underground injection (`land_total_release - uninj`) in lbs */
  releasesToLandInLbs?: number;
  /** On-site releases via underground injection wells (`uninj_{i,iiv,8795}_tot_rel`) in lbs */
  releasesToUndergroundInjectionInLbs?: number;
  /** On-site releases to surface water (`water_total_release`) in lbs */
  releasesToWaterInLbs?: number;
  /** 'grams' when TRI had the facility report this chemical in grams (dioxin and dioxin-like compounds); the *InLbs quantities are converted. Absent for pound-reported chemicals. */
  reportedUnit?: 'grams';
  reportingYear: number;
  /** EPA's published on-site release total (total_on_site_release) in lbs */
  totalOnSiteReleasesInLbs?: number;
  /** EPA's published combined on-site + off-site release total (total_on_off_site_release) in lbs */
  totalReleasesInLbs?: number;
}

/** A TRI release from a regional search, carrying the facility columns from tri.tri_form_r_ez. */
export interface TriSearchRelease extends TriRelease {
  countyName?: string;
  facilityName: string;
  /** Parent company as TRI standardizes it; absent when TRI holds its "NA" placeholder */
  parentCompany?: string;
  /** 12-digit EPA Facility Registry Service ID */
  registryId?: string;
}

/** Normalized Superfund site record. */
export interface SuperfundSite {
  archivedInd?: string;
  city?: string;
  county?: string;
  epaId?: string;
  federalFacilityInd?: string;
  fipsCode?: string;
  latitude?: number;
  longitude?: number;
  name: string;
  nonNplStatusName?: string;
  nplStatus?: string;
  nplStatusName?: string;
  siteId: string;
  state?: string;
  street?: string;
  zip?: string;
}

/** A Superfund search row: the site, and on a proximity search its distance from the point. */
export interface SuperfundSearchSite extends SuperfundSite {
  /** Unrounded great-circle miles from the search point, the value the match is ranked on */
  distanceMiles?: number;
}

/** One deduplicated (medium, action, typeCode) context for a Superfund contaminant. */
export interface SuperfundContaminantAssociation {
  action?: string;
  medium?: string;
  operableUnits?: string[];
  typeCode?: string;
}

/** One SEMS contaminant chemical and its deduplicated media/action/OU associations. */
export interface SuperfundContaminant {
  associations: SuperfundContaminantAssociation[];
  name?: string;
}

/** Exact site lookup, grouped contaminants, and distinct 5-tuple association count. */
export interface SuperfundSiteDetail {
  associationsTotal: number;
  contaminants: SuperfundContaminant[];
  site: SuperfundSite;
}

/** Normalized drinking water system record. */
export interface WaterSystem {
  city?: string;
  hasViolation?: boolean;
  isActive?: boolean;
  name: string;
  populationServed?: number;
  primarySourceCode?: string;
  pwsid: string;
  state?: string;
  type?: string;
  zip?: string;
}
