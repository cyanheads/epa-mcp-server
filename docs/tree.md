# epa-mcp-server - Directory Structure

Generated on: 2026-12-25 16:14:51

```text
epa-mcp-server/
├── .claude-plugin/
│   └── plugin.json
├── .codex-plugin/
│   ├── mcp.json
│   └── plugin.json
├── .github/
│   ├── ISSUE_TEMPLATE/
│   │   ├── bug_report.yml
│   │   ├── config.yml
│   │   └── feature_request.yml
│   ├── workflows/
│   │   └── codeql.yml
│   ├── CODE_OF_CONDUCT.md
│   ├── CONTRIBUTING.md
│   ├── FUNDING.yml
│   └── SECURITY.md
├── .vscode/
│   ├── extensions.json
│   └── settings.json
├── changelog/
│   ├── 0.1.x/
│   ├── 0.2.x/
│   ├── 0.3.x/
│   ├── 0.4.x/
│   ├── 0.5.x/
│   ├── 0.6.x/
│   ├── 0.7.x/
│   ├── 0.8.x/
│   ├── 0.9.x/
│   └── template.md
├── docs/
│   ├── design.md
│   └── idea.md
├── framework-skills/
│   ├── add-app-tool/
│   │   └── SKILL.md
│   ├── add-prompt/
│   │   └── SKILL.md
│   ├── add-resource/
│   │   └── SKILL.md
│   ├── add-service/
│   │   └── SKILL.md
│   ├── add-skill/
│   │   └── SKILL.md
│   ├── add-test/
│   │   └── SKILL.md
│   ├── add-tool/
│   │   └── SKILL.md
│   ├── api-auth/
│   │   └── SKILL.md
│   ├── api-canvas/
│   │   └── SKILL.md
│   ├── api-config/
│   │   └── SKILL.md
│   ├── api-context/
│   │   └── SKILL.md
│   ├── api-errors/
│   │   └── SKILL.md
│   ├── api-linter/
│   │   └── SKILL.md
│   ├── api-mirror/
│   │   └── SKILL.md
│   ├── api-services/
│   │   ├── references/
│   │   │   ├── graph.md
│   │   │   ├── llm.md
│   │   │   └── speech.md
│   │   └── SKILL.md
│   ├── api-telemetry/
│   │   └── SKILL.md
│   ├── api-testing/
│   │   └── SKILL.md
│   ├── api-utils/
│   │   ├── references/
│   │   │   ├── formatting.md
│   │   │   ├── parsing.md
│   │   │   └── security.md
│   │   └── SKILL.md
│   ├── api-workers/
│   │   └── SKILL.md
│   ├── code-simplifier/
│   │   └── SKILL.md
│   ├── design-mcp-server/
│   │   └── SKILL.md
│   ├── field-test/
│   │   └── SKILL.md
│   ├── git-wrapup/
│   │   └── SKILL.md
│   ├── maintenance/
│   │   └── SKILL.md
│   ├── orchestrations/
│   │   ├── workflows/
│   │   │   ├── field-test-fix.md
│   │   │   ├── fix-wrapup-release.md
│   │   │   ├── greenfield-build.md
│   │   │   └── maintenance-release.md
│   │   └── SKILL.md
│   ├── polish-docs-meta/
│   │   ├── references/
│   │   │   ├── agent-protocol.md
│   │   │   ├── package-meta.md
│   │   │   ├── readme.md
│   │   │   └── server-json.md
│   │   └── SKILL.md
│   ├── release-and-publish/
│   │   └── SKILL.md
│   ├── release-pr-review/
│   │   └── SKILL.md
│   ├── report-issue-framework/
│   │   └── SKILL.md
│   ├── report-issue-local/
│   │   └── SKILL.md
│   ├── security-pass/
│   │   └── SKILL.md
│   ├── setup/
│   │   └── SKILL.md
│   ├── techniques/
│   │   ├── references/
│   │   │   └── outline-on-overflow.md
│   │   └── SKILL.md
│   └── tool-defs-analysis/
│       └── SKILL.md
├── scripts/
│   ├── build-changelog.ts
│   ├── build.ts
│   ├── check-dependency-specifiers.ts
│   ├── check-docs-sync.ts
│   ├── check-framework-antipatterns.ts
│   ├── check-skill-versions.ts
│   ├── check-skills-sync.ts
│   ├── clean-mcpb.ts
│   ├── clean.ts
│   ├── devcheck.ts
│   ├── install-otel.ts
│   ├── lint-mcp.ts
│   ├── lint-packaging.ts
│   ├── list-skills.ts
│   ├── prune-musl-packages.ts
│   ├── release-github.ts
│   └── tree.ts
├── skills/
│   └── epa-guide/
│       └── SKILL.md
├── src/
│   ├── config/
│   │   └── server-config.ts
│   ├── mcp-server/
│   │   ├── prompts/
│   │   │   └── definitions/
│   │   ├── resources/
│   │   │   └── definitions/
│   │   │       ├── facility.resource.ts
│   │   │       ├── index.ts
│   │   │       └── superfund-site.resource.ts
│   │   ├── tools/
│   │   │   ├── definitions/
│   │   │   │   ├── airnow-get-conditions.tool.ts
│   │   │   │   ├── echo-get-case.tool.ts
│   │   │   │   ├── echo-get-facility.tool.ts
│   │   │   │   ├── echo-search-facilities.tool.ts
│   │   │   │   ├── echo-search-violations.tool.ts
│   │   │   │   ├── ejscreen-get-scores.tool.ts
│   │   │   │   ├── index.ts
│   │   │   │   ├── superfund-get-site.tool.ts
│   │   │   │   ├── superfund-search-sites.tool.ts
│   │   │   │   ├── tri-get-facility-releases.tool.ts
│   │   │   │   ├── tri-search-releases.tool.ts
│   │   │   │   └── water-search-systems.tool.ts
│   │   │   ├── distance-field.ts
│   │   │   ├── effective-query.ts
│   │   │   ├── format-dollars.ts
│   │   │   ├── format-heading.ts
│   │   │   ├── format-lbs.ts
│   │   │   ├── format-location.ts
│   │   │   ├── format-notice.ts
│   │   │   ├── format-superfund-site.ts
│   │   │   ├── format-tri-release.ts
│   │   │   ├── input-formats.ts
│   │   │   ├── paging.ts
│   │   │   └── tri-filters.ts
│   │   ├── superfund-contaminants-schema.ts
│   │   ├── superfund-site-schema.ts
│   │   └── tri-release-schema.ts
│   ├── services/
│   │   ├── airnow/
│   │   │   ├── airnow-service.ts
│   │   │   └── types.ts
│   │   ├── dmap/
│   │   │   ├── dmap-service.ts
│   │   │   └── types.ts
│   │   ├── echo/
│   │   │   ├── echo-service.ts
│   │   │   └── types.ts
│   │   ├── ejscreen/
│   │   │   ├── ejscreen-service.ts
│   │   │   └── types.ts
│   │   ├── call-budget.ts
│   │   ├── county-name.ts
│   │   ├── great-circle.ts
│   │   └── page.ts
│   └── index.ts
├── tests/
│   ├── config/
│   │   └── server-config.test.ts
│   ├── mcp-server/
│   │   ├── resources/
│   │   │   └── definitions/
│   │   │       ├── facility.resource.test.ts
│   │   │       └── superfund-site.resource.test.ts
│   │   └── tools/
│   │       ├── definitions/
│   │       │   ├── airnow-get-conditions.tool.test.ts
│   │       │   ├── echo-get-case.tool.test.ts
│   │       │   ├── echo-get-facility.tool.test.ts
│   │       │   ├── echo-search-facilities.tool.test.ts
│   │       │   ├── echo-search-violations.tool.test.ts
│   │       │   ├── ejscreen-get-scores.tool.test.ts
│   │       │   ├── output-description-budget.test.ts
│   │       │   ├── superfund-search-sites.tool.test.ts
│   │       │   ├── tool-definitions.test.ts
│   │       │   ├── tri-get-facility-releases.tool.test.ts
│   │       │   ├── tri-search-releases.tool.test.ts
│   │       │   └── water-search-systems.tool.test.ts
│   │       ├── distance-field.test.ts
│   │       ├── effective-query.test.ts
│   │       ├── input-formats.test.ts
│   │       ├── markdown-output.test.ts
│   │       └── paging.test.ts
│   ├── prompts/
│   ├── resources/
│   ├── scripts/
│   │   └── bundle-agent-docs.test.ts
│   ├── services/
│   │   ├── airnow/
│   │   │   ├── airnow-fixtures.ts
│   │   │   └── airnow-service.test.ts
│   │   ├── dmap/
│   │   │   ├── fixtures/
│   │   │   │   ├── newark-superfund-coordinates.json
│   │   │   │   └── seattle-superfund-coordinates.json
│   │   │   ├── dmap-service.test.ts
│   │   │   ├── epa-id-failure-map.test.ts
│   │   │   ├── proximity-contract.test.ts
│   │   │   └── superfund-detail.test.ts
│   │   ├── echo/
│   │   │   ├── echo-fixtures.ts
│   │   │   └── echo-service.test.ts
│   │   ├── ejscreen/
│   │   │   ├── ejam-fixtures.ts
│   │   │   └── ejscreen-service.test.ts
│   │   ├── county-name.test.ts
│   │   ├── error-responses.test.ts
│   │   └── great-circle.test.ts
│   ├── tools/
│   ├── helpers.ts
│   ├── http-session.test.ts
│   ├── maintenance-contracts.test.ts
│   └── startup-env.test.ts
├── .dockerignore
├── .env.example
├── .gitattributes
├── .gitignore
├── .mcpbignore
├── AGENTS.md
├── biome.json
├── bun.lock
├── bunfig.toml
├── CHANGELOG.md
├── CITATION.cff
├── CLAUDE.md
├── devcheck.config.json
├── Dockerfile
├── LICENSE
├── manifest.json
├── mcp.json
├── package.json
├── plugin.json
├── README.md
├── server.json
├── tsconfig.build.json
├── tsconfig.json
├── tsconfig.scripts.json
└── vitest.config.ts
```

_Note: This tree excludes files and directories matched by .gitignore and default patterns._
