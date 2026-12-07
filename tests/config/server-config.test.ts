/**
 * @fileoverview Server environment normalization and optional AirNow configuration.
 * @module tests/config/server-config.test
 */
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => vi.unstubAllEnvs());

describe('server environment configuration', () => {
  it.each(['', '   ', `\${AIRNOW_API_KEY}`])('treats %j as an absent key', async (value) => {
    vi.resetModules();
    vi.stubEnv('AIRNOW_API_KEY', value);
    vi.stubEnv('EJSCREEN_API_BASE_URL', value);
    const { airNowKeyConfigured, getServerConfig } = await import('@/config/server-config.js');
    expect(airNowKeyConfigured()).toBe(false);
    expect(getServerConfig().airNowApiKey).toBeUndefined();
    expect(getServerConfig().ejscreenBaseUrl).toBe('https://api.ejanalysis.com');
  });

  it('preserves an explicitly configured key and URL', async () => {
    vi.resetModules();
    vi.stubEnv('AIRNOW_API_KEY', 'synthetic-key');
    vi.stubEnv('EJSCREEN_API_BASE_URL', 'https://example.com/ejam');
    const { airNowKeyConfigured, getServerConfig } = await import('@/config/server-config.js');
    expect(airNowKeyConfigured()).toBe(true);
    expect(getServerConfig().airNowApiKey).toBe('synthetic-key');
    expect(getServerConfig().ejscreenBaseUrl).toBe('https://example.com/ejam');
  });

  it('defers invalid env validation in import-time gates so getServerConfig rejects it in setup', async () => {
    vi.resetModules();
    vi.stubEnv('EPA_CLAMP_LIMITS', 'nope');
    vi.stubEnv('EPA_ECHO_BASE_URL', 'notaurl');
    vi.stubEnv('AIRNOW_API_KEY', 'synthetic-key');
    const { airNowKeyConfigured, clampLimitsEnabled, getServerConfig } = await import(
      '@/config/server-config.js'
    );
    expect(clampLimitsEnabled()).toBe(true);
    expect(airNowKeyConfigured()).toBe(true);
    expect(() => getServerConfig()).toThrow(
      expect.objectContaining({
        code: JsonRpcErrorCode.ConfigurationError,
        message: expect.stringMatching(/EPA_ECHO_BASE_URL.*EPA_CLAMP_LIMITS/s),
      }),
    );
  });

  it.each([
    ['false', false],
    ['0', false],
    ['no', false],
    ['true', true],
    ['', true],
    [`\${EPA_CLAMP_LIMITS}`, true],
  ] as const)('clampLimitsEnabled parses %j as %s', async (value, expected) => {
    vi.resetModules();
    vi.stubEnv('EPA_CLAMP_LIMITS', value);
    const { clampLimitsEnabled } = await import('@/config/server-config.js');
    expect(clampLimitsEnabled()).toBe(expected);
  });
});
