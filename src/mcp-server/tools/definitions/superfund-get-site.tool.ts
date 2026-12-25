/**
 * @fileoverview Retrieve a Superfund site and its grouped contaminant associations by exact SEMS
 * site ID or EPA ID.
 * @module mcp-server/tools/definitions/superfund-get-site.tool
 */
import { tool, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { escapeMarkdownInline } from '@cyanheads/mcp-ts-core/utils';
import { superfundContaminantsSchema } from '@/mcp-server/superfund-contaminants-schema.js';
import { superfundSiteSchema } from '@/mcp-server/superfund-site-schema.js';
import { formatSuperfundSite } from '@/mcp-server/tools/format-superfund-site.js';
import {
  nextOffsetLine,
  offsetSchema,
  pageLabel,
  wholeListLimitSchema,
} from '@/mcp-server/tools/paging.js';
import { getDmapService } from '@/services/dmap/dmap-service.js';
import { slicePage } from '@/services/page.js';

type FormattedAssociation = z.infer<
  typeof superfundContaminantsSchema
>[number]['associations'][number];

/** Render one grouped association with every present field, escaping upstream text. */
function formatAssociation(association: FormattedAssociation): string {
  const action =
    association.action !== undefined ? escapeMarkdownInline(association.action) : undefined;
  const typeCode =
    association.typeCode !== undefined ? escapeMarkdownInline(association.typeCode) : undefined;
  const actionPart = action && typeCode ? `${action} (${typeCode})` : (action ?? typeCode);
  const ouPart =
    association.operableUnits && association.operableUnits.length > 0
      ? `OU ${association.operableUnits.map(escapeMarkdownInline).join(', ')}`
      : undefined;
  const detail = [actionPart, ouPart].filter(Boolean).join('; ');
  const medium =
    association.medium !== undefined ? escapeMarkdownInline(association.medium) : undefined;
  if (medium && detail) return `${medium} (${detail})`;
  return medium ?? (detail || 'details not recorded');
}

/** Tool access to site metadata and paged, grouped contaminant associations. */
export const superfundGetSiteTool = tool('epa_superfund_get_site', {
  title: 'Get Superfund Site',
  description:
    'Superfund: Retrieve a site by exact SEMS site ID from epa_superfund_search_sites or by EPA ID, the SEMS program ID epa_echo_get_case lists, with its recorded contaminants grouped by chemical (deduplicated media, EPA actions, action type codes, and operable units). Contaminants come a page at a time (default 25 chemicals; page with contaminants_offset and contaminantsNextOffset, or pass a larger contaminants_limit in one call since each call reads the full contaminant table). An existing site without contaminant records returns an empty array. Associations do not establish current exposure, concentrations, or current risk. Site and contaminant requests share a 50-second deadline.',
  annotations: { readOnlyHint: true, openWorldHint: true, idempotentHint: true },
  input: z.object({
    site_id: z
      .string()
      .trim()
      .min(1)
      .describe(
        "SEMS siteId from epa_superfund_search_sites (7 digits; preserve leading zeros), or the site's EPA ID (2 letters and 10 letters or digits, any case)",
      ),
    contaminants_limit: wholeListLimitSchema({
      defaultLimit: 25,
      noun: 'contaminants',
      offsetParam: 'contaminants_offset',
      nextOffsetField: 'contaminantsNextOffset',
    }),
    contaminants_offset: offsetSchema('contaminants', 'contaminantsNextOffset'),
  }),
  output: z.object({
    site: superfundSiteSchema,
    contaminants: superfundContaminantsSchema,
    contaminantsTotal: z.number().describe('Distinct chemicals'),
    associationsTotal: z.number().describe('Distinct associations'),
    contaminantsNextOffset: z
      .number()
      .optional()
      .describe('Next contaminants_offset; absent on last page'),
  }),
  enrichment: {
    truncated: z
      .boolean()
      .optional()
      .describe('True when more chemicals follow; absent otherwise.'),
  },
  enrichmentTrailer: {
    truncated: { label: 'Truncated' },
  },
  errors: [
    {
      reason: 'site_not_found',
      code: JsonRpcErrorCode.NotFound,
      when: 'No SEMS site has this site ID or EPA ID.',
      recovery:
        'Pass a SEMS site ID (7 digits) or an EPA ID (2 letters and 10 letters or digits), or find the site with epa_superfund_search_sites by name or location, and retry.',
      thrownBy: 'service',
    },
    {
      reason: 'unmatchable_filter',
      code: JsonRpcErrorCode.ValidationError,
      when: 'site_id holds a character DMAP cannot match exactly.',
      recovery: 'Pass one SEMS site ID exactly as epa_superfund_search_sites returns it.',
      thrownBy: 'service',
    },
    {
      reason: 'filter_too_long',
      code: JsonRpcErrorCode.ValidationError,
      when: 'site_id makes the request too long.',
      recovery: 'Pass one SEMS site ID exactly as epa_superfund_search_sites returns it.',
      thrownBy: 'service',
    },
  ],
  async handler(input, ctx) {
    const { site, contaminants, associationsTotal } = await getDmapService().getSuperfundSite(
      input.site_id,
      ctx,
    );
    const page = slicePage(contaminants, {
      limit: input.contaminants_limit,
      offset: input.contaminants_offset,
    });
    if (page.nextOffset !== undefined) {
      ctx.enrich({ truncated: true });
    }
    return {
      site,
      contaminants: page.items,
      contaminantsTotal: page.totalCount,
      associationsTotal,
      ...(page.nextOffset !== undefined && { contaminantsNextOffset: page.nextOffset }),
    };
  },
  format(result) {
    const shown = pageLabel(
      result.contaminants.length,
      result.contaminantsTotal,
      result.contaminantsNextOffset,
    );
    const assocLabel = `${result.associationsTotal} ${result.associationsTotal === 1 ? 'association' : 'associations'}`;
    const lines = [
      '## Superfund Site',
      ...formatSuperfundSite(result.site),
      `\n## Contaminants (${shown}; ${assocLabel})`,
    ];
    if (result.contaminantsNextOffset !== undefined) {
      lines.push(nextOffsetLine(result.contaminantsNextOffset, 'contaminants_offset'));
    }
    if (result.contaminantsTotal === 0) {
      lines.push('No contaminant associations recorded for this site.');
    } else if (result.contaminants.length === 0) {
      lines.push('No contaminants on this page.');
    }
    for (const contaminant of result.contaminants) {
      const label =
        contaminant.name !== undefined
          ? `**${escapeMarkdownInline(contaminant.name)}**`
          : 'Unnamed contaminant';
      const assocText = contaminant.associations.map(formatAssociation).join('; ');
      lines.push(assocText ? `- ${label}: ${assocText}` : `- ${label}`);
    }
    return [{ type: 'text', text: lines.join('\n') }];
  },
});
