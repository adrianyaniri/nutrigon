import { metrics, trace } from '@opentelemetry/api';
import { logs } from '@opentelemetry/api-logs';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { BatchLogRecordProcessor, LoggerProvider } from '@opentelemetry/sdk-logs';
import { MeterProvider, PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { BatchSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace';

export interface OpenTelemetryConfig {
  endpoint?: string;
  headers?: string;
  serviceName: string;
  environment: string;
}

export interface OpenTelemetryHandle {
  enabled: boolean;
  shutdown: () => Promise<void>;
}

export function parseOtlpHeaders(raw?: string): Record<string, string> {
  if (!raw || !raw.trim()) {
    return {};
  }

  const headers: Record<string, string> = {};
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;

    const key = trimmed.slice(0, eqIndex).trim();
    const rawValue = trimmed.slice(eqIndex + 1).trim();
    if (!key || !rawValue) continue;

    try {
      headers[key] = decodeURIComponent(rawValue);
    } catch {
      headers[key] = rawValue;
    }
  }
  return headers;
}

export function initOpenTelemetry(
  config: OpenTelemetryConfig,
): OpenTelemetryHandle {
  if (!config.endpoint) {
    return {
      enabled: false,
      shutdown: async () => {},
    };
  }

  const baseUrl = config.endpoint.replace(/\/+$/, '');
  const headers = parseOtlpHeaders(config.headers);
  const resource = resourceFromAttributes({
    'service.name': config.serviceName,
    'deployment.environment': config.environment,
  });

  const tracerProvider = new TracerProvider({
    resource,
    spanProcessors: [
      new BatchSpanProcessor({
        exporter: new OTLPTraceExporter({
          url: `${baseUrl}/v1/traces`,
          headers,
        }),
      }),
    ],
  });
  trace.setGlobalTracerProvider(tracerProvider);

  const meterProvider = new MeterProvider({
    resource,
    readers: [
      new PeriodicExportingMetricReader({
        exporter: new OTLPMetricExporter({
          url: `${baseUrl}/v1/metrics`,
          headers,
        }),
        exportIntervalMillis: 15_000,
      }),
    ],
  });
  metrics.setGlobalMeterProvider(meterProvider);

  const loggerProvider = new LoggerProvider({
    resource,
    processors: [
      new BatchLogRecordProcessor({
        exporter: new OTLPLogExporter({
          url: `${baseUrl}/v1/logs`,
          headers,
        }),
      }),
    ],
  });
  logs.setGlobalLoggerProvider(loggerProvider);

  return {
    enabled: true,
    shutdown: async () => {
      await Promise.allSettled([
        tracerProvider.shutdown(),
        meterProvider.shutdown(),
        loggerProvider.shutdown(),
      ]);
    },
  };
}
