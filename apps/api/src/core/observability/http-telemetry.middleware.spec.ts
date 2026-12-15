import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { HttpTelemetryMiddleware } from './http-telemetry.middleware.js';

function createMockResponse(statusCode: number) {
  const res = new EventEmitter() as EventEmitter & { statusCode: number };
  res.statusCode = statusCode;
  return res;
}

describe('HttpTelemetryMiddleware', () => {
  it('records RED metrics and skips 2xx healthcheck logs', () => {
    const addRequests = vi.fn();
    const recordDuration = vi.fn();
    const addErrors = vi.fn();
    const addBranchVisits = vi.fn();
    const emitLog = vi.fn();

    const middleware = new HttpTelemetryMiddleware(
      {
        requestCounter: { add: addRequests },
        durationHistogram: { record: recordDuration },
        errorCounter: { add: addErrors },
        branchVisitCounter: { add: addBranchVisits },
        logger: { emit: emitLog },
        tracer: {
          startActiveSpan: (_name, _opts, fn) =>
            fn({
              setAttribute: vi.fn(),
              setStatus: vi.fn(),
              end: vi.fn(),
            } as never),
        },
      } as never,
    );

    const res = createMockResponse(200);
    const next = vi.fn(() => {
      res.emit('finish');
    });

    middleware.use(
      {
        method: 'GET',
        originalUrl: '/api/v1/health',
        baseUrl: '/api/v1',
        route: { path: '/health' },
      } as never,
      res as never,
      next,
    );

    expect(next).toHaveBeenCalledTimes(1);
    expect(addRequests).toHaveBeenCalledWith(1, {
      method: 'GET',
      route: '/api/v1/health',
      status_code: 200,
    });
    expect(recordDuration).toHaveBeenCalledTimes(1);
    expect(addErrors).not.toHaveBeenCalled();
    expect(emitLog).not.toHaveBeenCalled();
  });

  it('increments error counter and emits an error log for 5xx responses', () => {
    const addRequests = vi.fn();
    const recordDuration = vi.fn();
    const addErrors = vi.fn();
    const addBranchVisits = vi.fn();
    const emitLog = vi.fn();

    const middleware = new HttpTelemetryMiddleware(
      {
        requestCounter: { add: addRequests },
        durationHistogram: { record: recordDuration },
        errorCounter: { add: addErrors },
        branchVisitCounter: { add: addBranchVisits },
        logger: { emit: emitLog },
        tracer: {
          startActiveSpan: (_name, _opts, fn) =>
            fn({
              setAttribute: vi.fn(),
              setStatus: vi.fn(),
              end: vi.fn(),
            } as never),
        },
      } as never,
    );

    const res = createMockResponse(503);
    const next = vi.fn(() => {
      res.emit('finish');
    });

    middleware.use(
      {
        method: 'GET',
        originalUrl: '/api/v1/branches/centro/catalog',
        baseUrl: '/api/v1/branches',
        route: { path: '/:slug/catalog' },
      } as never,
      res as never,
      next,
    );

    expect(addErrors).toHaveBeenCalledWith(1, {
      method: 'GET',
      route: '/api/v1/branches/:slug/catalog',
      status_code: 503,
    });
    expect(addBranchVisits).not.toHaveBeenCalled();
    expect(emitLog).toHaveBeenCalledTimes(1);
    expect(emitLog.mock.calls[0]![0]).toMatchObject({
      severityText: 'ERROR',
    });
  });

  it('records valid branch catalog visits by branch_slug and ignores 404 slugs', () => {
    const addBranchVisits = vi.fn();
    const middleware = new HttpTelemetryMiddleware(
      {
        requestCounter: { add: vi.fn() },
        durationHistogram: { record: vi.fn() },
        errorCounter: { add: vi.fn() },
        branchVisitCounter: { add: addBranchVisits },
        logger: { emit: vi.fn() },
        tracer: {
          startActiveSpan: (_name, _opts, fn) =>
            fn({
              setAttribute: vi.fn(),
              setStatus: vi.fn(),
              end: vi.fn(),
            } as never),
        },
      } as never,
    );

    const okRes = createMockResponse(200);
    middleware.use(
      {
        method: 'GET',
        originalUrl: '/api/v1/branches/gibraltar/catalog',
        baseUrl: '/api/v1/branches',
        route: { path: '/:slug/catalog' },
        params: { slug: 'gibraltar' },
      } as never,
      okRes as never,
      () => okRes.emit('finish'),
    );

    const notFoundRes = createMockResponse(404);
    middleware.use(
      {
        method: 'GET',
        originalUrl: '/api/v1/branches/inexistente/catalog',
        baseUrl: '/api/v1/branches',
        route: { path: '/:slug/catalog' },
        params: { slug: 'inexistente' },
      } as never,
      notFoundRes as never,
      () => notFoundRes.emit('finish'),
    );

    expect(addBranchVisits).toHaveBeenCalledTimes(1);
    expect(addBranchVisits).toHaveBeenCalledWith(1, { branch_slug: 'gibraltar' });
  });

  it('attaches error_type and error_message from res.locals.telemetryError onto 5xx logs and spans', () => {
    const emitLog = vi.fn();
    const setAttribute = vi.fn();
    const middleware = new HttpTelemetryMiddleware(
      {
        requestCounter: { add: vi.fn() },
        durationHistogram: { record: vi.fn() },
        errorCounter: { add: vi.fn() },
        branchVisitCounter: { add: vi.fn() },
        logger: { emit: emitLog },
        tracer: {
          startActiveSpan: (_name, _opts, fn) =>
            fn({
              setAttribute,
              setStatus: vi.fn(),
              end: vi.fn(),
            } as never),
        },
      } as never,
    );

    const res = Object.assign(createMockResponse(500), {
      locals: {
        telemetryError: {
          errorType: 'QueryFailedError',
          errorMessage: 'connection refused',
        },
      },
    });

    middleware.use(
      {
        method: 'GET',
        originalUrl: '/api/v1/branches/centro/catalog',
        baseUrl: '/api/v1/branches',
        route: { path: '/:slug/catalog' },
      } as never,
      res as never,
      () => res.emit('finish'),
    );

    expect(setAttribute).toHaveBeenCalledWith('error.type', 'QueryFailedError');
    expect(emitLog).toHaveBeenCalledWith(
      expect.objectContaining({
        severityText: 'ERROR',
        body: 'GET /api/v1/branches/:slug/catalog -> 500 — QueryFailedError: connection refused',
        attributes: expect.objectContaining({
          error_type: 'QueryFailedError',
          error_message: 'connection refused',
        }),
      }),
    );
  });
});
