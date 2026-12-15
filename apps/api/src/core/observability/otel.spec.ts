import { describe, expect, it, vi } from 'vitest';
import {
  initOpenTelemetry,
  parseOtlpHeaders,
  registerRuntimeMetrics,
} from './otel.js';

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

  it('registers Node.js memory and event loop lag observable gauges and cleans up safely', () => {
    const callbacks: Array<() => void> = [];
    const createdNames: string[] = [];
    const meter = {
      createObservableGauge: vi.fn((name: string) => {
        createdNames.push(name);
        return {
          addCallback: vi.fn((cb: (obs: { observe: (v: number) => void }) => void) => {
            callbacks.push(() => cb({ observe: vi.fn() }));
          }),
        };
      }),
    };

    const cleanup = registerRuntimeMetrics(meter as never);
    expect(createdNames).toEqual([
      'nodejs_process_memory_rss_bytes',
      'nodejs_process_memory_heap_used_bytes',
      'nodejs_eventloop_lag_p95_ms',
    ]);
    for (const invoke of callbacks) {
      expect(() => invoke()).not.toThrow();
    }
    expect(() => cleanup()).not.toThrow();
  });
});
