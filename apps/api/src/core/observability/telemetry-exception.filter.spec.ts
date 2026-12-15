import { BadRequestException, InternalServerErrorException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import {
  TelemetryExceptionFilter,
  extractSafeErrorSummary,
} from './telemetry-exception.filter.js';

describe('extractSafeErrorSummary', () => {
  it('extracts error type and message from HttpException and masks sensitive patterns', () => {
    const httpErr = new BadRequestException(['price must be positive', 'invalid email user@example.com']);
    expect(extractSafeErrorSummary(httpErr)).toEqual({
      errorType: 'BadRequestException',
      errorMessage: 'price must be positive; invalid email [redacted-email]',
    });

    const authErr = new Error(
      'Failed with Bearer eyJhbGciOiJIUzI1NiJ9.abc.def on postgres://admin:secret@db.internal:5432/nutrigon',
    );
    const summary = extractSafeErrorSummary(authErr);
    expect(summary.errorType).toBe('Error');
    expect(summary.errorMessage).not.toContain('eyJhbGci');
    expect(summary.errorMessage).not.toContain('secret');
    expect(summary.errorMessage).toContain('Bearer [redacted]');
    expect(summary.errorMessage).toContain('[redacted-url]');
  });

  it('handles unknown non-Error throwables safely', () => {
    expect(extractSafeErrorSummary('unexpected failure')).toEqual({
      errorType: 'UnknownError',
      errorMessage: 'unexpected failure',
    });
  });

  it('attaches sanitized error summary onto res.locals before delegating to BaseExceptionFilter', () => {
    const reply = vi.fn();
    const adapter = {
      reply,
      isHeadersSent: vi.fn(() => false),
      getRequestUrl: vi.fn(() => '/api/v1/test'),
    };
    const filter = new TelemetryExceptionFilter({ httpAdapter: adapter } as never);
    const res = { locals: {} as Record<string, unknown> };
    const host = {
      getType: () => 'http',
      getArgByIndex: (index: number) => (index === 1 ? res : {}),
      switchToHttp: () => ({
        getResponse: () => res,
        getRequest: () => ({}),
      }),
    };

    filter.catch(new InternalServerErrorException('DB pool timeout'), host as never);

    expect(res.locals.telemetryError).toEqual({
      errorType: 'InternalServerErrorException',
      errorMessage: 'DB pool timeout',
    });
    expect(reply).toHaveBeenCalledTimes(1);
  });
});
