import {
  MiddlewareConsumer,
  Module,
  type NestModule,
} from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { AnalyticsEventsController } from './analytics-events.controller.js';
import { HttpTelemetryMiddleware } from './http-telemetry.middleware.js';
import { TelemetryExceptionFilter } from './telemetry-exception.filter.js';

@Module({
  controllers: [AnalyticsEventsController],
  providers: [
    HttpTelemetryMiddleware,
    {
      provide: APP_FILTER,
      useClass: TelemetryExceptionFilter,
    },
  ],
})
export class ObservabilityModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(HttpTelemetryMiddleware).forRoutes('*');
  }
}
