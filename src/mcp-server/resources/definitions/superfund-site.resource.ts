/**
 * @fileoverview Resource for fetching a Superfund site record by SEMS site ID or EPA ID.
 * @module mcp-server/resources/definitions/superfund-site.resource
 */

import { resource, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { superfundContaminantsSchema } from '@/mcp-server/superfund-contaminants-schema.js';
import { superfundSiteSchema } from '@/mcp-server/superfund-site-schema.js';
import { getDmapService } from '@/services/dmap/dmap-service.js';

export const superfundSiteResource = resource('epa://superfund/{site_id}', {
  name: 'epa-superfund-site',
  description:
    'Superfund site record from EPA SEMS by exact site ID or EPA ID. Returns source status and assessment metadata, location, coordinates, and all recorded contaminants grouped by chemical (deduplicated media, EPA actions, action type codes, and operable units) with contaminantsTotal and associationsTotal. Associations do not establish current exposure or concentrations.',
  mimeType: 'application/json',
  output: superfundSiteSchema.extend({
    contaminants: superfundContaminantsSchema,
    contaminantsTotal: z.number().describe('Distinct chemicals'),
    associationsTotal: z.number().describe('Distinct associations'),
  }),
  errors: [
    {
      reason: 'site_not_found',
      code: JsonRpcErrorCode.NotFound,
      when: 'No SEMS site matches the exact site ID or EPA ID.',
      recovery:
        'Pass a SEMS site ID (7 digits) or an EPA ID (2 letters and 10 letters or digits), or find the site with epa_superfund_search_sites by name or location, and retry.',
      thrownBy: 'service',
    },
    {
      reason: 'unmatchable_filter',
      code: JsonRpcErrorCode.ValidationError,
      when: "site_id holds a character EPA's DMAP service cannot match exactly.",
      recovery: 'Pass one SEMS site ID exactly as epa_superfund_search_sites returns it.',
      thrownBy: 'service',
    },
    {
      reason: 'filter_too_long',
      code: JsonRpcErrorCode.ValidationError,
      when: "site_id makes a request longer than EPA's DMAP service accepts.",
      recovery: 'Pass one SEMS site ID exactly as epa_superfund_search_sites returns it.',
      thrownBy: 'service',
    },
  ],
  params: z.object({
    site_id: z
      .string()
      .describe(
        "EPA SEMS Superfund site ID (obtained from epa_superfund_search_sites), or the site's EPA ID",
      ),
  }),

  async handler(params, ctx) {
    ctx.log.info('epa://superfund resource', { siteId: params.site_id });

    const { site, contaminants, associationsTotal } = await getDmapService().getSuperfundSite(
      params.site_id,
      ctx,
    );
    return {
      ...site,
      contaminants,
      contaminantsTotal: contaminants.length,
      associationsTotal,
    };
  },
});
