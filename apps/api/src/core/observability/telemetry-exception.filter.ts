import { Catch, HttpException, type ArgumentsHost } from '@nestjs/common';
import { BaseExceptionFilter, HttpAdapterHost } from '@nestjs/core';
import type { Response } from 'express';

export interface TelemetryErrorSummary {
  errorType: string;
  errorMessage: string;
}

const MAX_ERROR_MESSAGE_LENGTH = 200;

function sanitizeErrorMessage(raw: string): string {
  const cleaned = raw
    .replace(/[\r\n]+/g, ' ')
    .replace(/\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [redacted]')
    .replace(/\b(?:postgres(?:ql)?|mysql|redis|https?):\/\/\S+/gi, '[redacted-url]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length <= MAX_ERROR_MESSAGE_LENGTH) {
    return cleaned;
  }
  return `${cleaned.slice(0, MAX_ERROR_MESSAGE_LENGTH - 1)}…`;
}

export function extractSafeErrorSummary(
  exception: unknown,
): TelemetryErrorSummary {
  if (exception instanceof HttpException) {
    const response = exception.getResponse();
    let rawMessage = exception.message;
    if (typeof response === 'string') {
      rawMessage = response;
    } else if (response && typeof response === 'object' && 'message' in response) {
      const msg = (response as { message?: unknown }).message;
      if (Array.isArray(msg)) {
        rawMessage = msg.map(String).join('; ');
      } else if (typeof msg === 'string') {
        rawMessage = msg;
      }
    }
    return {
      errorType: exception.name || 'HttpException',
      errorMessage: sanitizeErrorMessage(rawMessage),
    };
  }

  if (exception instanceof Error) {
    return {
      errorType: exception.name || 'Error',
      errorMessage: sanitizeErrorMessage(exception.message || 'Unhandled error'),
    };
  }

  return {
    errorType: 'UnknownError',
    errorMessage: sanitizeErrorMessage(String(exception ?? 'Unknown error')),
  };
}

@Catch()
export class TelemetryExceptionFilter extends BaseExceptionFilter {
  constructor(adapterHost: HttpAdapterHost) {
    super(adapterHost.httpAdapter);
  }

  override catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() === 'http') {
      const res = host.switchToHttp().getResponse<Response>();
      if (res && typeof res === 'object') {
        const locals = (res.locals ??= {});
        (locals as { telemetryError?: TelemetryErrorSummary }).telemetryError =
          extractSafeErrorSummary(exception);
      }
    }
    super.catch(exception, host);
  }
}
