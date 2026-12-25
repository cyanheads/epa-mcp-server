# Changelog

All notable changes to this project. Each entry links to its full per-version file in [changelog/](changelog/).

## [0.9.0](changelog/0.9.x/0.9.0.md) — 2026-12-25 · ⚠️ Breaking

Single-request TRI Form R EZ totals and sorting, ECHO sorting, criminal case reports, DFR lead/copper, sanitary surveys, and informal actions, SDWIS name search, grouped Superfund contaminants, accent and place-variant folding, and mcp-ts-core 0.13.27 adoption.

## [0.8.2](changelog/0.8.x/0.8.2.md) — 2026-12-07

Full US state and territory names across search tools, startup configuration-error banner for invalid server env values, 3-worker concurrent non-broad Superfund proximity scans, opt-in usage reporting, and mcp-ts-core 0.13.26 adoption.

## [0.8.1](changelog/0.8.x/0.8.1.md) — 2026-11-15

Several states or ZIP codes per ECHO search, effluent exceedances and RCRA violations on the facility profile, Superfund lookup by EPA ID and name, TRI chemical IDs, paged case reports, per-tool limit caps, and distanceMiles on proximity rows.

## [0.8.0](changelog/0.8.x/0.8.0.md) — 2026-11-01 · ⚠️ Breaking

New epa_echo_get_case tool, offset paging on every list, shared state/ZIP/date checks, deterministic result order, and corrected TRI, drinking-water, and EJScreen data.

## [0.7.0](changelog/0.7.x/0.7.0.md) — 2026-10-31 · ⚠️ Breaking

Superfund site detail with contaminant associations and complete proximity searches.

## [0.6.0](changelog/0.6.x/0.6.0.md) — 2026-10-24 · ⚠️ Breaking

Program-grouped tool names and complete, nearest-first Superfund proximity searches.

## [0.5.0](changelog/0.5.x/0.5.0.md) — 2026-10-18 · ⚠️ Breaking

Superfund proximity searches retrieve nearby candidates; TRI lookups disclose capped results and give usable empty-result guidance.

## [0.4.1](changelog/0.4.x/0.4.1.md) — 2026-10-16

epa_get_facility builds its profile from one detailed facility report, with compliance status, per-statute summaries, inspections, enforcement, and TRI IDs; ECHO search filters, TRI search ordering, and punctuated text filters work as documented; every tool call ends before the 60 s client timeout.

## [0.4.0](changelog/0.4.x/0.4.0.md) — 2026-10-08 · ⚠️ Breaking

epa_get_air_quality moves to AirNow's 2026 web services (breaking: distance_miles removed, observation coordinates removed, aqi optional); TRI search runs as one DMAP join with a working county filter and opt-in release breakdown; water-system has_violation counts open violations; hosted endpoint at epa.caseyjhand.com.

## [0.3.3](changelog/0.3.x/0.3.3.md) — 2026-10-07 · 🛡️ Security

ECHO debug logs use endpoint labels instead of request URLs, with framework recovery and error privacy updates.

## [0.3.2](changelog/0.3.x/0.3.2.md) — 2026-09-19 · ⚠️ Breaking · 🛡️ Security

Stateless HTTP defaults, private upstream errors, and mcp-ts-core 0.13.6 adoption.

## [0.3.1](changelog/0.3.x/0.3.1.md) — 2026-08-22

Modern MCP protocol support and bounded EPA search pagination.

## [0.3.0](changelog/0.3.x/0.3.0.md) — 2026-07-10

New epa_get_ejscreen tool: EJScreen environmental-justice indicators (13 environmental + 6 demographic, each with national/state percentiles and EJ Index) for a point + buffer, served via the community-maintained EJAM API rehosting EJScreen v2.2 (2022).

## [0.2.1](changelog/0.2.x/0.2.1.md) — 2026-07-10

Per-medium TRI release breakdown on epa_get_tri_releases, ECHO proximity search radius fix, and mcp-ts-core 0.10.14 adoption clearing 9 dependency advisories

## [0.2.0](changelog/0.2.x/0.2.0.md) — 2026-06-21

Optional AIRNOW_API_KEY (server runs the 7 keyless tools without it) and latitude/longitude/radius proximity search on epa_search_facilities

## [0.1.5](changelog/0.1.x/0.1.5.md) — 2026-06-12

Adopt mcp-ts-core ^0.10.6 — ValidationError codes, explicit server identity, TRI truncation enrichment, Docker healthcheck, plugin manifests

## [0.1.4](changelog/0.1.x/0.1.4.md) — 2026-06-10

AirNow cache key fix, ECHO facility DFR endpoint fix, ECHO violations two-step case query fix

## [0.1.3](changelog/0.1.x/0.1.3.md) — 2026-05-26

Ecosystem metadata alignment — scoped package scripts, author/funding fields, FUNDING.yml, README install badges

## [0.1.2](changelog/0.1.x/0.1.2.md) — 2026-05-26

mcpName for MCP Registry, publish-mcp script, Dockerfile build-stage fix

## [0.1.1](changelog/0.1.x/0.1.1.md) — 2026-05-25

Bug fixes from field testing — TRI field mapping, Superfund site lookup, SDWIS query, AirNow cache keys, ECHO headers, and server.json env var config

## [0.1.0](changelog/0.1.x/0.1.0.md) — 2026-05-25

Initial release — EPA environmental data server (ECHO, TRI, Superfund, SDWIS, AirNow)
