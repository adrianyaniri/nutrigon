import { describe, expect, it } from 'vitest';
import { initOpenTelemetry, parseOtlpHeaders } from './otel.js';

describe('parseOtlpHeaders', () => {
  it('returns an empty object when headers are omitted or blank', () => {
    expect(parseOtlpHeaders(undefined)).toEqual({});
    expect(parseOtlpHeaders('   ')).toEqual({});
  });

  it('parses comma-separated key=value pairs and decodes percent-encoded values', () => {
    expect(
      parseOtlpHeaders(
        'Authorization=Basic%20dXNlcjpwYXNz==, X-Custom=hello%20world',
      ),
    ).toEqual({
      Authorization: 'Basic dXNlcjpwYXNz==',
      'X-Custom': 'hello world',
    });
  });
});

describe('initOpenTelemetry', () => {
  it('acts as a safe no-op when OTEL_EXPORTER_OTLP_ENDPOINT is unset', async () => {
    const handle = initOpenTelemetry({
      endpoint: undefined,
      headers: undefined,
      serviceName: 'nutrigon-api',
      environment: 'test',
    });

    expect(handle.enabled).toBe(false);
    await expect(handle.shutdown()).resolves.toBeUndefined();
  });
});
