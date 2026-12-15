import { monitorEventLoopDelay } from 'node:perf_hooks';
import { metrics, trace, type Meter } from '@opentelemetry/api';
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

export function registerRuntimeMetrics(meter: Meter): () => void {
  const eventLoopDelay = monitorEventLoopDelay({ resolution: 20 });
  eventLoopDelay.enable();

  const rssGauge = meter.createObservableGauge(
    'nodejs_process_memory_rss_bytes',
    {
      description: 'Resident Set Size memory of the API Node.js process in bytes',
    },
  );
  rssGauge.addCallback((observable) => {
    observable.observe(process.memoryUsage().rss);
  });

  const heapGauge = meter.createObservableGauge(
    'nodejs_process_memory_heap_used_bytes',
    {
      description: 'V8 heap used memory of the API Node.js process in bytes',
    },
  );
  heapGauge.addCallback((observable) => {
    observable.observe(process.memoryUsage().heapUsed);
  });

  const lagGauge = meter.createObservableGauge('nodejs_eventloop_lag_p95_ms', {
    description: 'Node.js event loop lag p95 in milliseconds',
  });
  lagGauge.addCallback((observable) => {
    const p95Ms = Number((eventLoopDelay.percentile(95) / 1_000_000).toFixed(2));
    observable.observe(Number.isFinite(p95Ms) && p95Ms >= 0 ? p95Ms : 0);
    eventLoopDelay.reset();
  });

  return () => {
    eventLoopDelay.disable();
  };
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
  const stopRuntimeMetrics = registerRuntimeMetrics(
    metrics.getMeter(config.serviceName),
  );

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
      stopRuntimeMetrics();
      await Promise.allSettled([
        tracerProvider.shutdown(),
        meterProvider.shutdown(),
        loggerProvider.shutdown(),
      ]);
    },
  };
}
