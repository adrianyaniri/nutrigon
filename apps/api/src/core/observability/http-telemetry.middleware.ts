import { Inject, Injectable, Optional, type NestMiddleware } from '@nestjs/common';
import {
  metrics,
  SpanKind,
  SpanStatusCode,
  trace,
  type Counter,
  type Histogram,
  type Tracer,
} from '@opentelemetry/api';
import { logs, SeverityNumber, type Logger } from '@opentelemetry/api-logs';
import type { NextFunction, Request, Response } from 'express';

export const TELEMETRY_SINKS = Symbol('TELEMETRY_SINKS');

export interface TelemetrySinks {
  requestCounter: Pick<Counter, 'add'>;
  durationHistogram: Pick<Histogram, 'record'>;
  errorCounter: Pick<Counter, 'add'>;
  branchVisitCounter: Pick<Counter, 'add'>;
  logger: Pick<Logger, 'emit'>;
  tracer: Pick<Tracer, 'startActiveSpan'>;
}

function createDefaultSinks(): TelemetrySinks {
  const meter = metrics.getMeter('nutrigon-api');
  return {
    requestCounter: meter.createCounter('http_server_requests_total', {
      description: 'Total HTTP requests processed by the API',
    }),
    durationHistogram: meter.createHistogram('http_server_request_duration_ms', {
      description: 'HTTP request duration in milliseconds',
      unit: 'ms',
      advice: {
        explicitBucketBoundaries: [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000],
      },
    }),
    errorCounter: meter.createCounter('http_server_errors_total', {
      description: 'Total HTTP 5xx responses returned by the API',
    }),
    branchVisitCounter: meter.createCounter('catalog_branch_visits_total', {
      description: 'Successful public catalog/offers requests grouped by branch slug',
    }),
    logger: logs.getLogger('nutrigon-api'),
    tracer: trace.getTracer('nutrigon-api'),
  };
}

function extractPublicBranchSlug(
  req: Request,
  route: string,
): string | null {
  if (req.method !== 'GET') return null;

  const isCatalogRoute =
    route === '/api/v1/branches/:slug/catalog' ||
    route === '/api/v1/branches/:slug/offers';
  if (isCatalogRoute && typeof req.params?.slug === 'string' && req.params.slug) {
    return req.params.slug;
  }

  const pathOnly = (req.originalUrl ?? '').split('?', 1)[0] ?? '';
  const match = pathOnly.match(/^\/api\/v1\/branches\/([^/]+)\/(?:catalog|offers)$/);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

function resolveRouteLabel(req: Request): string {
  const routePath =
    typeof (req as Request & { route?: { path?: unknown } }).route?.path === 'string'
      ? ((req as Request & { route: { path: string } }).route.path)
      : null;

  if (routePath) {
    const base = req.baseUrl ?? '';
    return `${base}${routePath}` || '/';
  }

  return 'unmatched';
}

function isHealthPath(route: string, originalUrl: string): boolean {
  const pathOnly = originalUrl.split('?', 1)[0] ?? '';
  return (
    route === '/api/v1/health' ||
    route === '/health' ||
    pathOnly === '/api/v1/health' ||
    pathOnly === '/health'
  );
}

@Injectable()
export class HttpTelemetryMiddleware implements NestMiddleware {
  private readonly sinks: TelemetrySinks;

  constructor(
    @Optional()
    @Inject(TELEMETRY_SINKS)
    sinks?: TelemetrySinks,
  ) {
    this.sinks = sinks ?? createDefaultSinks();
  }

  use(req: Request, res: Response, next: NextFunction): void {
    const startNs = process.hrtime.bigint();
    const method = req.method;

    this.sinks.tracer.startActiveSpan(
      `${method} ${req.originalUrl.split('?', 1)[0] || '/'}`,
      { kind: SpanKind.SERVER },
      (span) => {
        res.on('finish', () => {
          const durationMs =
            Number(process.hrtime.bigint() - startNs) / 1_000_000;
          const statusCode = res.statusCode;
          const route = resolveRouteLabel(req);
          const attrs = { method, route, status_code: statusCode };

          this.sinks.requestCounter.add(1, attrs);
          this.sinks.durationHistogram.record(durationMs, attrs);

          if (statusCode < 400) {
            const branchSlug = extractPublicBranchSlug(req, route);
            if (branchSlug) {
              this.sinks.branchVisitCounter.add(1, { branch_slug: branchSlug });
            }
          }

          span.setAttribute('http.request.method', method);
          span.setAttribute('http.route', route);
          span.setAttribute('http.response.status_code', statusCode);

          const telemetryError = (
            res.locals as
              | { telemetryError?: { errorType: string; errorMessage: string } }
              | undefined
          )?.telemetryError;
          const errorSuffix = telemetryError
            ? ` — ${telemetryError.errorType}: ${telemetryError.errorMessage}`
            : '';
          const errorAttrs = telemetryError
            ? {
                error_type: telemetryError.errorType,
                error_message: telemetryError.errorMessage,
              }
            : {};

          if (statusCode >= 500) {
            this.sinks.errorCounter.add(1, attrs);
            span.setStatus({ code: SpanStatusCode.ERROR });
            if (telemetryError) {
              span.setAttribute('error.type', telemetryError.errorType);
            }
            this.sinks.logger.emit({
              severityNumber: SeverityNumber.ERROR,
              severityText: 'ERROR',
              body: `${method} ${route} -> ${statusCode}${errorSuffix}`,
              attributes: {
                ...attrs,
                ...errorAttrs,
                duration_ms: Math.round(durationMs),
              },
            });
          } else if (statusCode >= 400) {
            this.sinks.logger.emit({
              severityNumber: SeverityNumber.WARN,
              severityText: 'WARN',
              body: `${method} ${route} -> ${statusCode}${errorSuffix}`,
              attributes: {
                ...attrs,
                ...errorAttrs,
                duration_ms: Math.round(durationMs),
              },
            });
          } else if (!isHealthPath(route, req.originalUrl)) {
            span.setStatus({ code: SpanStatusCode.OK });
          }

          span.end();
        });

        next();
      },
    );
  }
}
