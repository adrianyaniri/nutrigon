import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { env } from './core/config/env.js';
import { initOpenTelemetry } from './core/observability/otel.js';

async function bootstrap() {
  const otel = initOpenTelemetry({
    endpoint: env.OTEL_EXPORTER_OTLP_ENDPOINT,
    headers: env.OTEL_EXPORTER_OTLP_HEADERS,
    serviceName: env.OTEL_SERVICE_NAME,
    environment: env.NODE_ENV,
  });

  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();

  app.use(helmet());
  app.setGlobalPrefix('api/v1');
  app.enableCors({
    origin: env.CORS_ORIGINS.split(',').map((o) => o.trim()),
    credentials: true,
  });

  const shutdownOtel = () => {
    void otel.shutdown();
  };
  process.once('SIGINT', shutdownOtel);
  process.once('SIGTERM', shutdownOtel);

  await app.listen(env.PORT, '0.0.0.0');
  console.log(`[NestApplication] Server listening on 0.0.0.0:${env.PORT}`);
}
await bootstrap();
