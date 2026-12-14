import {
  MiddlewareConsumer,
  Module,
  type NestModule,
} from '@nestjs/common';
import { AnalyticsEventsController } from './analytics-events.controller.js';
import { HttpTelemetryMiddleware } from './http-telemetry.middleware.js';

@Module({
  controllers: [AnalyticsEventsController],
  providers: [HttpTelemetryMiddleware],
})
export class ObservabilityModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(HttpTelemetryMiddleware).forRoutes('*');
  }
}
