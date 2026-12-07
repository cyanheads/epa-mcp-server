<div align="center">
  <h1>@cyanheads/epa-mcp-server</h1>
  <p><b>Search and retrieve EPA environmental data: facility compliance (ECHO), toxic releases (TRI), Superfund sites, drinking water systems, environmental-justice screening (EJScreen), and real-time air quality (AirNow). STDIO or Streamable HTTP.</b>
  </p>
  <div>11 Tools • 2 Resources</div>
</div>

<div align="center">

[![Version](https://img.shields.io/badge/Version-0.8.2-blue.svg?style=flat-square)](./CHANGELOG.md) [![License](https://img.shields.io/badge/License-Apache%202.0-orange.svg?style=flat-square)](./LICENSE) [![Docker](https://img.shields.io/badge/Docker-ghcr.io-2496ED?style=flat-square&logo=docker&logoColor=white)](https://github.com/users/cyanheads/packages/container/package/epa-mcp-server) [![MCP SDK](https://img.shields.io/badge/MCP%20SDK-^2.4.0-green.svg?style=flat-square)](https://modelcontextprotocol.io/) [![npm](https://img.shields.io/npm/v/@cyanheads/epa-mcp-server?style=flat-square&logo=npm&logoColor=white)](https://www.npmjs.com/package/@cyanheads/epa-mcp-server) [![TypeScript](https://img.shields.io/badge/TypeScript-^7.0.2-3178C6.svg?style=flat-square)](https://www.typescriptlang.org/) [![Bun](https://img.shields.io/badge/Bun-v1.4.4-blueviolet.svg?style=flat-square)](https://bun.sh/)

</div>

<div align="center">

[![Install in Claude Desktop](https://img.shields.io/badge/Install_in-Claude_Desktop-D97757?style=for-the-badge&logo=anthropic&logoColor=white)](https://github.com/cyanheads/epa-mcp-server/releases/latest/download/epa-mcp-server.mcpb) [![Install in Codex](https://img.shields.io/badge/Install_in-Codex-000000?style=for-the-badge&logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyByb2xlPSJpbWciIHZpZXdCb3g9IjAgMCAyNCAyNCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48dGl0bGU%2BT3BlbkFJPC90aXRsZT48cGF0aCBmaWxsPSJ3aGl0ZSIgZD0iTTIyLjI4MTkgOS44MjExYTUuOTg0NyA1Ljk4NDcgMCAwIDAtLjUxNTctNC45MTA4IDYuMDQ2MiA2LjA0NjIgMCAwIDAtNi41MDk4LTIuOUE2LjA2NTEgNi4wNjUxIDAgMCAwIDQuOTgwNyA0LjE4MThhNS45ODQ3IDUuOTg0NyAwIDAgMC0zLjk5NzcgMi45IDYuMDQ2MiA2LjA0NjIgMCAwIDAgLjc0MjcgNy4wOTY2IDUuOTggNS45OCAwIDAgMCAuNTExIDQuOTEwNyA2LjA1MSA2LjA1MSAwIDAgMCA2LjUxNDYgMi45MDAxQTUuOTg0NyA1Ljk4NDcgMCAwIDAgMTMuMjU5OSAyNGE2LjA1NTcgNi4wNTU3IDAgMCAwIDUuNzcxOC00LjIwNTggNS45ODk0IDUuOTg5NCAwIDAgMCAzLjk5NzctMi45MDAxIDYuMDU1NyA2LjA1NTcgMCAwIDAtLjc0NzUtNy4wNzI5em0tOS4wMjIgMTIuNjA4MWE0LjQ3NTUgNC40NzU1IDAgMCAxLTIuODc2NC0xLjA0MDhsLjE0MTktLjA4MDQgNC43NzgzLTIuNzU4MmEuNzk0OC43OTQ4IDAgMCAwIC4zOTI3LS42ODEzdi02LjczNjlsMi4wMiAxLjE2ODZhLjA3MS4wNzEgMCAwIDEgLjAzOC4wNTJ2NS41ODI2YTQuNTA0IDQuNTA0IDAgMCAxLTQuNDk0NSA0LjQ5NDR6bS05LjY2MDctNC4xMjU0YTQuNDcwOCA0LjQ3MDggMCAwIDEtLjUzNDYtMy4wMTM3bC4xNDIuMDg1MiA0Ljc4MyAyLjc1ODJhLjc3MTIuNzcxMiAwIDAgMCAuNzgwNiAwbDUuODQyOC0zLjM2ODV2Mi4zMzI0YS4wODA0LjA4MDQgMCAwIDEtLjAzMzIuMDYxNUw5Ljc0IDE5Ljk1MDJhNC40OTkyIDQuNDk5MiAwIDAgMS02LjE0MDgtMS42NDY0ek0yLjM0MDggNy44OTU2YTQuNDg1IDQuNDg1IDAgMCAxIDIuMzY1NS0xLjk3MjhWMTEuNmEuNzY2NC43NjY0IDAgMCAwIC4zODc5LjY3NjVsNS44MTQ0IDMuMzU0My0yLjAyMDEgMS4xNjg1YS4wNzU3LjA3NTcgMCAwIDEtLjA3MSAwbC00LjgzMDMtMi43ODY1QTQuNTA0IDQuNTA0IDAgMCAxIDIuMzQwOCA3Ljg3MnptMTYuNTk2MyAzLjg1NThMMTMuMTAzOCA4LjM2NCAxNS4xMTkyIDcuMmEuMDc1Ny4wNzU3IDAgMCAxIC4wNzEgMGw0LjgzMDMgMi43OTEzYTQuNDk0NCA0LjQ5NDQgMCAwIDEtLjY3NjUgOC4xMDQydi01LjY3NzJhLjc5Ljc5IDAgMCAwLS40MDctLjY2N3ptMi4wMTA3LTMuMDIzMWwtLjE0Mi0uMDg1Mi00Ljc3MzUtMi43ODE4YS43NzU5Ljc3NTkgMCAwIDAtLjc4NTQgMEw5LjQwOSA5LjIyOTdWNi44OTc0YS4wNjYyLjA2NjIgMCAwIDEgLjAyODQtLjA2MTVsNC44MzAzLTIuNzg2NmE0LjQ5OTIgNC40OTkyIDAgMCAxIDYuNjgwMiA0LjY2ek04LjMwNjUgMTIuODYzbC0yLjAyLTEuMTYzOGEuMDgwNC4wODA0IDAgMCAxLS4wMzgtLjA1NjdWNi4wNzQyYTQuNDk5MiA0LjQ5OTIgMCAwIDEgNy4zNzU3LTMuNDUzN2wtLjE0Mi4wODA1TDguNzA0IDUuNDU5YS43OTQ4Ljc5NDggMCAwIDAtLjM5MjcuNjgxM3ptMS4wOTc2LTIuMzY1NGwyLjYwMi0xLjQ5OTggMi42MDY5IDEuNDk5OHYyLjk5OTRsLTIuNTk3NCAxLjQ5OTctMi42MDY3LTEuNDk5N1oiLz48L3N2Zz4%3D)](https://developers.openai.com/codex/mcp) [![Install in GitHub Copilot](https://img.shields.io/badge/Install_in-GitHub_Copilot-000000?style=for-the-badge&logo=githubcopilot&logoColor=white)](https://vscode.dev/redirect?url=vscode:mcp/install?%7B%22name%22%3A%22epa-mcp-server%22%2C%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22%40cyanheads%2Fepa-mcp-server%22%5D%2C%22env%22%3A%7B%22AIRNOW_API_KEY%22%3A%22your-api-key%22%7D%7D)

[![Framework](https://img.shields.io/badge/Built%20on-@cyanheads/mcp--ts--core-67E8F9?style=flat-square)](https://www.npmjs.com/package/@cyanheads/mcp-ts-core)

</div>

<div align="center">

**Public Hosted Server:** [https://epa.caseyjhand.com/mcp](https://epa.caseyjhand.com/mcp)

</div>

---

## Overview

EPA environmental data across five federal programs — facility compliance (ECHO), toxic releases (TRI), Superfund sites, drinking water systems (SDWIS), and environmental-justice screening (EJScreen) — plus real-time AirNow air quality. Pull a facility's inspection and enforcement history, track toxic releases across a region, or screen any point for environmental-justice risk.

### Tools

| Tool | Description |
|:---|:---|
| `epa_echo_search_facilities` | Search EPA-regulated facilities by location, county, name, NAICS code, environmental program, or compliance status across CAA, CWA, RCRA, TRI, and SDWA |
| `epa_echo_get_facility` | Full compliance profile for one facility by EPA Registry ID or program ID — compliance status, inspections, enforcement actions, penalties, drinking-water violations, Clean Water Act effluent exceedances, RCRA violations, Clean Air Act High Priority Violations, program IDs, and TRI IDs |
| `epa_echo_search_violations` | Search EPA civil and criminal enforcement cases by state, ZIP code, program, case type, or date range |
| `epa_echo_get_case` | One civil enforcement case with its facilities, defendants, and settlements |
| `epa_airnow_get_conditions` | Current AQI observations or the issued AQI forecast from AirNow |
| `epa_tri_get_facility_releases` | Per-chemical Toxic Release Inventory data for a single facility |
| `epa_tri_search_releases` | Toxic Release Inventory records across facilities in a state or county |
| `epa_superfund_search_sites` | Search Superfund (CERCLA/SEMS) sites by location, site name, or NPL listing status |
| `epa_superfund_get_site` | Superfund site record and all contaminant associations, by SEMS site ID or EPA ID |
| `epa_water_search_systems` | Search drinking water systems (SDWIS) by state, ZIP code, or county served |
| `epa_ejscreen_get_scores` | EJScreen environmental-justice indicators for a point and buffer |

### Resources

| Resource | Description |
|:---|:---|
| `epa://facility/{registry_id}` | Full compliance profile for a facility by EPA Registry ID or program ID (the default pages of `epa_echo_get_facility`) |
| `epa://superfund/{site_id}` | Superfund site record and contaminant associations by SEMS site ID or EPA ID |

All resource data is also reachable via tools — use `epa_echo_get_facility` and `epa_superfund_get_site` for programmatic access in tool-only MCP clients.

## Capability reference

### `epa_echo_search_facilities` <sub>tool</sub>

- Provide ZIP codes, states, city (prefix match, preferably with state), `county` (prefix match on the recorded name; needs `state`, and matches in each listed state), 5-digit `county_fips`, or latitude + longitude + radius_miles (max 100 miles). `zip_code` takes up to 200 ZIP codes and `state` up to 100 state codes or full US state/territory names (disclosed in `stateNotice`), as a list or a comma-joined string, and matches any of them. `facility_name` (whole words in any order, no commas; also matches other names ECHO records for the facility) and `naics` (2–6 digits, prefix match) narrow a geographic search
- Up to 2,500 facilities per call (default 25); a larger `limit` returns 2,500 with a `limitNotice`. Page with `offset` and `nextOffset`; `totalCount` is the match before `limit` and `offset`
- Returns `registryId` for `epa_echo_get_facility`, `triFacilityIds` for `epa_tri_get_facility_releases`, county and `fipsCode`, coordinates, per-program flags, and five-year inspection and penalty totals. Proximity rows add `distanceMiles` from the search point, to two decimals, in ECHO's order. `effectiveQuery` echoes the filters as sent
- `programs` takes one of CAA, CWA, RCRA, TRI, or SDWA; `has_violation` keeps facilities in significant noncompliance; `active_only` keeps facilities with an active permit

---

### `epa_echo_get_facility` <sub>tool</sub>

- `registry_id` is a Registry ID from `epa_echo_search_facilities` or a program ID ECHO resolves to one: a PWSID from `epa_water_search_systems`, a TRI facility ID, an NPDES permit, or a RCRA handler ID. The profile carries the resolved `registryId`
- Returns `complianceStatus`, the `naics` codes its programs record, a per-statute `programCompliance` summary, five years of enforcement actions with penalties (`caseId` feeds `epa_echo_get_case`), the latest TRI total with `triReleasesTransfersYear`, and `triFacilityIds` for `epa_tri_get_facility_releases`
- Four paged lists: inspections from the last five years, newest first (`inspections_limit` default 25, cap 5,000, `inspections_offset`; `inspectionsTotal` counts them all and `inspectionsNextOffset` continues); `drinkingWaterViolations` for a public water system, newest compliance period first, each with contaminant, measured level, MCL, status, and enforcement actions (`drinking_water_violations_limit` default 25, cap 3,000, `drinking_water_violations_offset`; `drinkingWaterViolationsTotal` and `drinkingWaterViolationsNextOffset`); `effluentExceedances`, the Clean Water Act effluent limit exceedances by pollutant and outfall, one series per entry with its quarters (`effluent_exceedances_limit` default 10, `effluent_exceedances_offset`; `effluentExceedancesTotal` and `effluentExceedancesNextOffset`); and `rcraViolations` (`rcra_violations_limit` default 25, `rcra_violations_offset`; `rcraViolationsTotal` and `rcraViolationsNextOffset`). A `limit` above an inspections or drinking-water cap returns the cap with a `limitNotice`; the effluent and RCRA lists have no cap, so a larger value returns the rest. `truncated` is true while any of the four lists has more
- `highPriorityViolations` (Clean Air Act High Priority Violations) and `programIds` (every program ID linked to the facility, with its system, statute, and status) come whole. When a facility has several ICIS-Air or ICIS-NPDES IDs, `airCompliance.programId` and `waterCompliance.permitId` are absent and `programIds` names them all
- If the status lookup fails, the profile returns without `complianceStatus` and a `notice` says so; an unknown ID fails as `facility_not_found`

---

### `epa_echo_search_violations` <sub>tool</sub>

- Requires `state` or `zip_code`, each a list (up to 100 state codes or full US state/territory names, 200 ZIP codes) or a comma-joined string that matches any of them; a case spanning several listed states is returned once, and mapped state names are disclosed in `stateNotice`. Up to 2,000 cases per call (default 25), and a larger `limit` returns 2,000 with a `limitNotice`. Page with `offset` and `nextOffset`; `effectiveQuery` echoes the filters as sent
- `program` filters CAA, CWA, RCRA, SDWA, CERCLA, EPCRA, FIFRA, or TSCA, matching any law a case cites; `case_type` is civil, criminal, or all (default)
- `date_filed_start` / `date_filed_end` (YYYY-MM-DD, inclusive) bound the filing date. Only civil cases carry filing dates, so with a date `all` returns civil cases with a `notice`, and `criminal` is rejected
- Returns `caseId`, `caseName`, `caseType`, `caseStatus`, `enforcementOutcome`, `leadAgency`, the primary law (`programsViolated`) and `primarySection`, federal and state/local penalties, cost recovery, compliance action and SEP costs, and filed, settlement, and closed dates. Criminal cases omit status, outcome, state/local penalty, and cost fields
- Case rows name no facility: pass a civil `caseId` to `epa_echo_get_case`

---

### `epa_echo_get_case` <sub>tool</sub>

- `case_id` is a civil case number: a `caseId` from `epa_echo_search_violations` (such as `03-2014-7010`) or a formal action's `caseId` from `epa_echo_get_facility`. A criminal `CR_` number fails as `criminal_case` before any request; an unknown number fails as `case_not_found`
- Returns the case's category code, enforcement type, status, lead agency, relief sought, outcome, court and DOJ docket numbers, summary, and penalty, cost-recovery, compliance-action, and SEP totals, plus `lawsAndSections`, `defendants`, `pollutants`, and `milestones`
- `facilities` lists the facilities the case names, one per Registry ID, with address, NAICS and SIC codes, and the program IDs the case links; pass a `registryId` to `epa_echo_get_facility`
- `enforcementConclusions` lists each order, consent decree, or other settlement with its facilities, dates, penalties and costs, complying actions, pollutant reductions, and Supplemental Environmental Projects
- `facilities` and `enforcementConclusions` are paged (`facilities_limit` default 25, `enforcement_conclusions_limit` default 10, with `facilities_offset` and `enforcement_conclusions_offset`); the other parts of the report come whole on every page. `facilitiesTotal` and `enforcementConclusionsTotal` count each list, `facilitiesNextOffset` and `enforcementConclusionsNextOffset` continue it, and `truncated` is true while either has more. Neither list has a cap, so a larger limit returns the rest of it. Each call re-reads the whole case report, so one larger-limit call costs less than several pages. Check `facilitiesNextOffset` before concluding a facility is not on a case

---

### `epa_airnow_get_conditions` <sub>tool</sub>

- Provide `zip_code` (5 digits, or a ZIP+4 read as its first five) or both `latitude` and `longitude`; `mode` is current (default) or forecast
- Current mode returns each pollutant's latest hourly NowCast AQI from the closest monitor within 50 miles; forecast mode returns each issued day with `dateValid`, `actionDay`, and `discussion`, and `forecast_date` (a real YYYY-MM-DD date) keeps one day
- Readings carry `categoryName` and `categoryNumber` (1 Good–6 Hazardous); `attribution` marks the data preliminary and unsuitable for regulatory or enforcement decisions
- Registered only when `AIRNOW_API_KEY` is set; responses cache for about one hour

---

### `epa_tri_get_facility_releases` <sub>tool</sub>

- `facility_id` is the 15-character TRI `facilityId` from `epa_tri_search_releases` or `epa_echo_get_facility` `triFacilityIds`; case, surrounding whitespace, and end slashes are ignored, and a 12-digit Registry ID or any other length is rejected with the form it expects. Optional `year` (1987–2030), partial `chemical_name`, and `chemical_id`
- `chemical_id` matches one chemical exactly where `chemical_name` matches any name containing its text: a CAS Registry Number (hyphens and leading zeros optional, check digit verified), a TRI category code such as `N420` in any case, or a `chemicalId` an earlier result returned
- Returns per-chemical on-site releases to air, water, land, and underground injection, their sum `totalOnSiteReleasesInLbs`, and the Form R Section 8.8 `oneTimeReleaseInLbs`, which the media quantities already include, newest reporting year first. Each record carries `chemicalId` and `casNumber` (absent for a category code or placeholder)
- `limit` defaults to 25 filings and is capped at 699; a larger value returns 699 with a `limitNotice`. Page with `offset` and `nextOffset`; `truncated`, `shown`, `cap`, and `guidance` mark a page with more
- Quantities are in pounds; dioxin records reported in grams are converted and carry `reportedUnit: "grams"`

---

### `epa_tri_search_releases` <sub>tool</sub>

- Requires `state` (2-letter code or full US state/territory name, any case; full names disclosed in `stateNotice`); optional `county` (case-insensitive partial match on the bare name; a trailing County, Parish, Borough, City and Borough, Census Area, or Municipality is dropped), partial `chemical_name`, exact `chemical_id` (a CAS number, category code, or earlier `chemicalId`, as for `epa_tri_get_facility_releases`), and `year`; newest reporting year first when `year` is omitted
- Up to 699 records per call (default 25); a larger `limit` returns 699 with a `limitNotice`. Page with `offset` and `nextOffset`; `effectiveQuery` echoes the filters as sent. Records come in reporting-year order, not ranked by quantity
- Returns `facilityId` for `epa_tri_get_facility_releases`, `registryId` for `epa_echo_get_facility`, `parentCompany`, `chemicalId` and `casNumber`, and the Form R Section 8.8 `oneTimeReleaseInLbs`; `include_release_breakdown: true` adds on-site releases to air, water, land, and underground injection plus `totalOnSiteReleasesInLbs`, at the cost of up to three more upstream requests made side by side (about 20 seconds when EPA has not cached them)
- Dioxin records reported in grams are converted to pounds and carry `reportedUnit: "grams"`

---

### `epa_superfund_search_sites` <sub>tool</sub>

- Provide `state` (2-letter code or full US state/territory name, disclosed in `stateNotice`)/`city`/`zip_code` (a ZIP+4 searches its 5-digit ZIP), `name`, or `latitude` + `longitude` + `radius_miles` (0.1–500). `name` is a case-insensitive partial match on the site name, with punctuation matched as written, and works alone or beside any other filter. Up to 2,500 sites per call (default 25), and a larger `limit` returns 2,500 with a `limitNotice`. Page with `offset` and `nextOffset`; `effectiveQuery` echoes the filters as sent
- Returns site identifiers, location, raw NPL code and source label, plus sparse non-NPL assessment, archive, EPA ID, and federal facility metadata. `npl_status` filters listed (F/A), not-listed (N), proposed (P), deleted (D), removed (R), withdrawn (W), or all (default)
- `exclude_archived: true` requires SEMS `archived_ind=N` before pagination or proximity selection; the default retains all archive statuses. Assessment labels do not describe cleanup progress
- Administrative searches return sites in SEMS site ID order and carry no `totalCount`, since DMAP reports no match count; follow `nextOffset`
- Proximity searches rescan every latitude/longitude candidate on each call, apply exact distance, and page the nearest-first order (site ID breaks ties). Each row carries `distanceMiles` to two decimals; administrative rows carry none. `totalCount` is the number of matching sites, and a `notice` gives the page's place in it ("Showing sites a–b of N") and says sites without coordinates cannot be located. All candidate pages share a 50-second deadline — narrow the radius or add filters if it times out

---

### `epa_superfund_get_site` <sub>tool</sub>

- Provide a `site_id` from `epa_superfund_search_sites`, preserving leading zeros, or the site's EPA ID (2 letters and 10 letters or digits, any case), such as the SEMS program ID `epa_echo_get_case` lists for a facility
- Returns `{ site, contaminants }`: site metadata plus every recorded contaminant association, including medium, operable unit, action, and type code when available. Repeated chemicals and duplicate source rows are retained
- An existing site with no associations returns `contaminants: []`; a missing site returns NotFound. Site and paged contaminant reads share one 50-second deadline; upstream failures remain errors
- Associations describe EPA action/media records, not current exposure, concentrations, or current risk

---

### `epa_water_search_systems` <sub>tool</sub>

- Requires `state` (2-letter code, full US state/territory name disclosed in `stateNotice`, or an EPA region code 01–10 for tribal systems) or `zip_code`; up to 1,000 systems per call (default 25) in PWSID order, and a larger `limit` returns 1,000 with a `limitNotice`. Page with `offset` and `nextOffset`; `totalCount` appears when the call saw the whole match; `effectiveQuery` echoes the filters as sent
- `zip_code` matches each system's address of record by prefix, so stored ZIP+4s match, and not its service area. `county` (needs `state`) finds the systems serving a county: a trailing County, Parish, Borough, City and Borough, Census Area, or Municipality is dropped, and a system matches only when one county it serves is that county, so `Harris` does not match Harrison
- `has_violation` keeps systems with a current SDWA violation in ECHO, which applies EPA's Enforcement Response Policy and so flags fewer systems than SDWIS's unresolved violation records; `pws_type` is community, non-transient, or transient, returned as CWS / NTNCWS / TNCWS in `type`; `active_only` keeps systems SDWIS lists as active
- A ZIP or county `has_violation` check reads up to 1,000 systems per call; when that fills before the page does, a `notice` says so and `nextOffset` continues
- Pass a returned `pwsid` as `registry_id` to `epa_echo_get_facility` for the system's drinking-water violations

---

### `epa_ejscreen_get_scores` <sub>tool</sub>

- Requires `latitude` and `longitude`; `distance` defaults to 1, `unit` to miles (kilometers accepted); buffer capped at 15 miles
- Returns 13 environmental and 6 demographic indicators with national/state percentiles, plus the `demographicIndex` and `supplementalDemographicIndex`, each with its `usAverage`. Both indexes are unitless, shifted means of z-scores, not percentages; an indicator's `ejIndex` is the Demographic Index × its US percentile, population-weighted over the buffer
- `coverage.valid: false` with a `note` when the point is outside EJAM's bounds (the 50 states, DC, Puerto Rico, and the U.S. Island Areas; no request is made), the buffer holds no Census block (a larger distance may help below 15 miles), or its blocks have no residents (state, population, and block-group count are kept)
- Data is EJAM's ACS 2018–2022 release of EJScreen (EJScreen 2.3 method), served by the community-maintained EJAM API (Public Environmental Data Partners)

---

### `epa://facility/{registry_id}` <sub>resource</sub>

- `registry_id` is a Registry ID from `epa_echo_search_facilities` or a program ID ECHO resolves to one, such as a PWSID from `epa_water_search_systems`
- Returns the `epa_echo_get_facility` compliance profile at its default pages: 25 inspections, 25 drinking-water violations, 10 effluent exceedance series, and 25 RCRA violations (`inspectionsNextOffset`, `drinkingWaterViolationsNextOffset`, `effluentExceedancesNextOffset`, and `rcraViolationsNextOffset` mark more; page them with the tool); errors when no facility resolves

---

### `epa://superfund/{site_id}` <sub>resource</sub>

- `site_id` comes from `epa_superfund_search_sites`; the site's EPA ID is also accepted
- Returns the same data as `epa_superfund_get_site`, with site fields at the top level and an additive `contaminants` array; errors when no SEMS record resolves

## Features

Built on [`@cyanheads/mcp-ts-core`](https://github.com/cyanheads/mcp-ts-core): stdio and Streamable HTTP transports, pluggable auth (`none` / `jwt` / `oauth`), swappable storage (`in-memory`, `filesystem`, `Supabase`, `Cloudflare KV/R2/D1`), structured logging with optional OpenTelemetry tracing.

EPA-specific:

- One `epa_` tool surface over ECHO (facility compliance), Envirofacts DMAP (TRI, Superfund, SDWIS), AirNow (air quality), and the community-maintained EJAM API (EJScreen, ACS 2018–2022)
- AirNow responses cache for about one hour to stay within per-key rate limits
- TRI reporting lags about 18 months; the latest reporting year is typically two years behind

Agent-friendly output:

- Search results carry the IDs the next tool needs: `registryId`, `fipsCode`, `facilityId`, `triFacilityIds`, `caseId`, and `pwsid`
- Every search pages with `offset` and `nextOffset`, `epa_echo_get_facility` pages its inspections, drinking-water violations, effluent exceedances, and RCRA violations with `inspections_offset`, `drinking_water_violations_offset`, `effluent_exceedances_offset`, and `rcra_violations_offset`, and `epa_echo_get_case` pages its facilities and enforcement conclusions with `facilities_offset` and `enforcement_conclusions_offset`
- Count inputs carry no schema maximum: a `limit` above a tool's cap returns the cap with a `limitNotice`, and `EPA_CLAMP_LIMITS=false` makes each cap a strict maximum that fails validation instead. The effluent, RCRA, case-facility, and case-conclusion lists have no cap, so a larger value returns the rest of the list
- Proximity rows from `epa_echo_search_facilities` and `epa_superfund_search_sites` carry `distanceMiles`
- Searches return `effectiveQuery`, the filters as the server sent them upstream, so a result states what it matched
- `epa_echo_get_facility` returns a partial profile with a `notice` when the status lookup fails
- Empty searches return a `message` that suggests how to broaden them

## Getting started

### Public Hosted Instance

A public instance is available at `https://epa.caseyjhand.com/mcp` — no installation required. It runs without an AirNow key, so `epa_airnow_get_conditions` is not available there; the other 10 tools are. Point any MCP client at it via Streamable HTTP:

```json
{
  "mcpServers": {
    "epa-mcp-server": {
      "type": "streamable-http",
      "url": "https://epa.caseyjhand.com/mcp"
    }
  }
}
```

### Self-Hosted / Local

Add the following to your MCP client configuration file. An AirNow API key is optional — set `AIRNOW_API_KEY` to enable `epa_airnow_get_conditions` (register free at [docs.airnowapi.org](https://docs.airnowapi.org/account/request/)); without it the server starts with the other 10 tools. ECHO, DMAP, and EJScreen tools work without authentication.

```json
{
  "mcpServers": {
    "epa-mcp-server": {
      "type": "stdio",
      "command": "bunx",
      "args": ["@cyanheads/epa-mcp-server@latest"],
      "env": {
        "MCP_TRANSPORT_TYPE": "stdio",
        "MCP_LOG_LEVEL": "info",
        "AIRNOW_API_KEY": "your-airnow-key"
      }
    }
  }
}
```

Or with npx (no Bun required):

```json
{
  "mcpServers": {
    "epa-mcp-server": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@cyanheads/epa-mcp-server@latest"],
      "env": {
        "MCP_TRANSPORT_TYPE": "stdio",
        "MCP_LOG_LEVEL": "info",
        "AIRNOW_API_KEY": "your-airnow-key"
      }
    }
  }
}
```

Or with Docker:

```json
{
  "mcpServers": {
    "epa-mcp-server": {
      "type": "stdio",
      "command": "docker",
      "args": [
        "run", "-i", "--rm",
        "-e", "MCP_TRANSPORT_TYPE=stdio",
        "-e", "AIRNOW_API_KEY=your-airnow-key",
        "ghcr.io/cyanheads/epa-mcp-server:latest"
      ]
    }
  }
}
```

For Streamable HTTP, set the transport and start the server:

```sh
MCP_TRANSPORT_TYPE=http MCP_HTTP_PORT=3010 AIRNOW_API_KEY=... bun run start:http
# Server listens at http://localhost:3010/mcp
```

### Prerequisites

- [Bun v1.4.4](https://bun.sh/) or higher (or Node.js v24+).
- (Optional) An AirNow API key to enable `epa_airnow_get_conditions` — register free at [docs.airnowapi.org/account/request](https://docs.airnowapi.org/account/request/). Without it the server runs the other 10 tools. ECHO, DMAP, and EJScreen tools require no API key.

### Installation

1. **Clone the repository:**

```sh
git clone https://github.com/cyanheads/epa-mcp-server.git
```

2. **Navigate into the directory:**

```sh
cd epa-mcp-server
```

3. **Install dependencies:**

```sh
bun install
```

4. **Configure environment:**

```sh
cp .env.example .env
# optionally set AIRNOW_API_KEY to enable the air quality tool
```

## Configuration

All configuration is validated at startup via Zod schemas in `src/config/`. Key environment variables:

| Variable | Description | Default |
|:---|:---|:---|
| `AIRNOW_API_KEY` | **Optional.** Enables `epa_airnow_get_conditions`. | — |
| `EPA_ECHO_BASE_URL` | ECHO API base URL | `https://echodata.epa.gov/echo` |
| `EPA_DMAP_BASE_URL` | Envirofacts DMAP API base URL | `https://data.epa.gov/dmapservice` |
| `EPA_AIRNOW_BASE_URL` | AirNow API base URL | `https://www.airnowapi.org/aq` |
| `EJSCREEN_API_BASE_URL` | EJScreen (EJAM) API base URL | `https://api.ejanalysis.com` |
| `EPA_CLAMP_LIMITS` | Serve a count input above its cap at the cap, with a `limitNotice`. `false` advertises each cap as a strict schema maximum, so a larger value fails validation. | `true` |
| `MCP_TRANSPORT_TYPE` | Transport: `stdio` or `http` | `stdio` |
| `MCP_HTTP_PORT` | HTTP server port | `3010` |
| `MCP_HTTP_ENDPOINT_PATH` | HTTP endpoint path | `/mcp` |
| `MCP_SESSION_MODE` | HTTP sessions: `auto`, `stateful`, or `stateless` | `stateless` |
| `MCP_AUTH_MODE` | Auth mode: `none`, `jwt`, or `oauth` | `none` |
| `MCP_LOG_LEVEL` | Log level (RFC 5424) | `info` |
| `LOG_TOOL_FAILURE_PAYLOADS` | Log failed calls' arguments and results with key-name redaction. Secrets inside free-form values remain visible. | `false` |
| `LOG_TOOL_FAILURE_PAYLOAD_MAX_BYTES` | Byte cap per logged payload | `16384` |
| `LOGS_DIR` | Directory for log files (Node.js only) | `<project-root>/logs` |
| `STORAGE_PROVIDER_TYPE` | Storage backend: `in-memory`, `filesystem`, `supabase`, `cloudflare-kv/r2/d1` | `in-memory` |
| `OTEL_ENABLED` | Enable [OpenTelemetry](https://github.com/cyanheads/mcp-ts-core/tree/main/docs/telemetry) tracing and metrics | `false` |
| `MCP_USAGE_REPORTING` | **Off unless set to `true`.** Opt in to a daily summary of tool-call counts, failure types, and latency, sent to the server's author. Never includes argument values, results, or error messages. Respects `DO_NOT_TRACK`. See [Usage reports](#usage-reports). | unset (off) |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | OTLP base URL | — |
| `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` / `OTEL_EXPORTER_OTLP_METRICS_ENDPOINT` | Per-signal endpoint overrides | — |
| `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT` | Enables OTLP log export | — |

See [`.env.example`](./.env.example) for the full list of optional overrides.

### Usage reports

Usage reports (telemetry) are **off by default**. Nothing is sent unless you set `MCP_USAGE_REPORTING=true`, and `DO_NOT_TRACK` is respected: any value other than `0`, `false`, `no`, or `off` keeps reports off.

When on, the server sends a summary to `https://telemetry.cyanheads.com/v1/reports` once a day and at shutdown: tool-call counts, failure types, latency, the server and runtime versions, OS, and CPU architecture. It identifies the install only by a keyed hash of a random ID and never includes argument values, results, error messages, environment values, or hostnames. Set `MCP_USAGE_REPORTING_ENDPOINT` to use your own receiver. [Full report format](https://github.com/cyanheads/mcp-ts-core/blob/main/framework-skills/api-telemetry/SKILL.md#usage-reports).

## Running the server

### Local development

- **Build and run:**

  ```sh
  # One-time build
  bun run rebuild

  # Run the built server
  bun run start:stdio
  # or
  bun run start:http
  ```

- **Run checks and tests:**

  ```sh
  bun run devcheck   # Lint, format, typecheck, security
  bun run test       # Vitest test suite
  bun run lint:mcp   # Validate MCP definitions against spec
  ```

### Docker

```sh
docker build -t epa-mcp-server .
docker run --rm -e AIRNOW_API_KEY=your-key -p 3010:3010 epa-mcp-server
```

The Dockerfile defaults to HTTP transport, stateless session mode, and logs to `/var/log/epa-mcp-server`. OpenTelemetry peer dependencies are installed by default — build with `--build-arg OTEL_ENABLED=false` to omit them.

## Project structure

| Directory | Purpose |
|:---|:---|
| `src/index.ts` | `createApp()` entry point — registers tools/resources and inits services. |
| `src/config` | Server-specific environment variable parsing and validation with Zod. |
| `src/mcp-server/tools` | Tool definitions (`*.tool.ts`). Eleven tools across ECHO, DMAP, EJAM, and AirNow. |
| `src/mcp-server/resources` | Resource definitions (`*.resource.ts`). Facility and Superfund URI handlers. |
| `src/services/echo` | ECHO REST API service layer — facility search, facility detail, enforcement case search and report, current drinking-water violators. |
| `src/services/dmap` | Envirofacts DMAP service layer — TRI releases, Superfund sites, drinking water systems. |
| `src/services/airnow` | AirNow service layer — current and forecast AQI observations. |
| `src/services/ejscreen` | EJScreen (EJAM) service layer — environmental-justice indicators for a point + buffer. |
| `tests/` | Unit and integration tests mirroring `src/`. |

## Development guide

See [`CLAUDE.md`](./CLAUDE.md) for development guidelines and architectural rules. The short version:

- Handlers throw, framework catches — no `try/catch` in tool logic
- Use `ctx.log` for request-scoped logging, `ctx.state` for tenant-scoped storage
- Register new tools and resources via the barrels in `src/mcp-server/*/definitions/index.ts`
- Wrap external API calls: validate raw → normalize to domain type → return output schema; never fabricate missing fields
- ECHO searches must enforce at least one geographic parameter — unscoped queries time out against the live API

## Contributing

Issues are welcome. Run checks and tests before submitting:

```sh
bun run devcheck
bun run test
```

## License

Apache-2.0 — see [LICENSE](LICENSE) for details.
