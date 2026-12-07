/**
 * @fileoverview Server-specific environment variable configuration for epa-mcp-server.
 * @module config/server-config
 */

import { z } from '@cyanheads/mcp-ts-core';
import { parseEnvConfig } from '@cyanheads/mcp-ts-core/config';

const ServerConfigSchema = z.object({
  airNowApiKey: z
    .string()
    .min(1)
    .optional()
    .describe(
      'AirNow API key (free registration at docs.airnowapi.org). Optional — when unset, epa_airnow_get_conditions is not registered and the other tools run without it.',
    ),
  echoBaseUrl: z
    .string()
    .url()
    .default('https://echodata.epa.gov/echo')
    .describe('ECHO API base URL'),
  dmapBaseUrl: z
    .string()
    .url()
    .default('https://data.epa.gov/dmapservice')
    .describe('DMAP API base URL'),
  airNowBaseUrl: z
    .string()
    .url()
    .default('https://www.airnowapi.org/aq')
    .describe('AirNow API base URL'),
  ejscreenBaseUrl: z
    .string()
    .url()
    .default('https://api.ejanalysis.com')
    .describe('EJScreen (EJAM) API base URL — the community-maintained EJScreen rehost'),
  clampLimits: z
    .stringbool()
    .default(true)
    .describe(
      'Serve a count input above its cap at the cap with a notice. false advertises each cap as a strict schema maximum, so a larger value fails validation.',
    ),
});

const SERVER_ENV_MAP = {
  airNowApiKey: 'AIRNOW_API_KEY',
  echoBaseUrl: 'EPA_ECHO_BASE_URL',
  dmapBaseUrl: 'EPA_DMAP_BASE_URL',
  airNowBaseUrl: 'EPA_AIRNOW_BASE_URL',
  ejscreenBaseUrl: 'EJSCREEN_API_BASE_URL',
  clampLimits: 'EPA_CLAMP_LIMITS',
} as const;

const ClampLimitsGateSchema = z.object({
  clampLimits: ServerConfigSchema.shape.clampLimits.catch(true),
});

const AirNowKeyGateSchema = z.object({
  airNowApiKey: ServerConfigSchema.shape.airNowApiKey.catch(undefined),
});

export type ServerConfig = z.infer<typeof ServerConfigSchema>;

let _config: ServerConfig | undefined;

export function getServerConfig(): ServerConfig {
  _config ??= parseEnvConfig(ServerConfigSchema, SERVER_ENV_MAP);
  return _config;
}

/**
 * Import-time gate for count-input schemas (`limitSchema`). Falls back to `true` on an invalid
 * value so module evaluation does not throw before `createApp()`'s startup error boundary;
 * `getServerConfig()` in `setup()` rejects invalid values through the configuration banner.
 */
export function clampLimitsEnabled(): boolean {
  return parseEnvConfig(ClampLimitsGateSchema, { clampLimits: SERVER_ENV_MAP.clampLimits })
    .clampLimits;
}

/**
 * Import-time gate for AirNow tool registration in `src/index.ts`. Falls back to `false` on an
 * invalid value so module evaluation does not throw before `createApp()`'s startup error boundary;
 * `getServerConfig()` in `setup()` validates the full server config.
 */
export function airNowKeyConfigured(): boolean {
  return (
    parseEnvConfig(AirNowKeyGateSchema, { airNowApiKey: SERVER_ENV_MAP.airNowApiKey })
      .airNowApiKey !== undefined
  );
}
