/**
 * @fileoverview Grouped SEMS contaminant output schema shared by tool and resource.
 * @module mcp-server/superfund-contaminants-schema
 */
import { z } from '@cyanheads/mcp-ts-core';

/** Deduplicated SEMS contaminant associations grouped by chemical, without inferring exposure or risk. */
export const superfundContaminantsSchema = z
  .array(
    z
      .object({
        name: z.string().optional().describe('Preferred name'),
        associations: z
          .array(
            z
              .object({
                medium: z.string().optional().describe('Environmental medium'),
                action: z.string().optional().describe('EPA action'),
                typeCode: z.string().optional().describe('Action type code'),
                operableUnits: z
                  .array(z.string())
                  .optional()
                  .describe('Operable units, leading zeros kept'),
              })
              .describe('One medium/action context'),
          )
          .describe('Media and actions for this chemical'),
      })
      .describe('One chemical'),
  )
  .describe('Contaminants grouped by chemical');
