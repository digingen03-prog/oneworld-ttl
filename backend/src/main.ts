import { NestFactory } from '@nestjs/core';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Logger } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import fastifyHelmet from '@fastify/helmet';
import fastifyCors from '@fastify/cors';
import fastifyMultipart from '@fastify/multipart';
import { loadProductionRuntimeSecrets, isStrongSecret } from './config/production-secrets';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';

async function bootstrap() {
  const logger = new Logger('Bootstrap');

  try {
    await loadProductionRuntimeSecrets();
  } catch (err: any) {
    logger.error(`FATAL: ${err?.message || 'Unable to load required production secrets.'}`);
    process.exit(1);
  }

  const port = parseInt(process.env.API_PORT || '4000', 10);
  const webUrl = process.env.WEB_URL || 'http://localhost:3000';
  const isProd = process.env.NODE_ENV === 'production';

  // Production Startup Security Validation
  if (isProd) {
    const accessSecret = process.env.JWT_ACCESS_SECRET || '';
    const refreshSecret = process.env.JWT_REFRESH_SECRET || '';
    const docKey = process.env.DOCUMENT_ENCRYPTION_KEY || '';
    if (!isStrongSecret(accessSecret) || !isStrongSecret(refreshSecret)) {
      logger.error(
        'FATAL: Production deployment requires strong (>=32 char) non-development JWT_ACCESS_SECRET and JWT_REFRESH_SECRET.',
      );
      process.exit(1);
    }
    if (!isStrongSecret(docKey)) {
      logger.error(
        'FATAL: Production deployment requires a dedicated (>=32 char) DOCUMENT_ENCRYPTION_KEY.',
      );
      process.exit(1);
    }
  }

  // Dynamically import AppModule AFTER Secrets Manager populates DATABASE_URL & JWT/encryption keys
  const { AppModule } = await import('./app.module');

  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({
      logger: false,
      requestIdHeader: 'x-request-id',
      trustProxy: true,
    }),
    { rawBody: true },
  );

  // Security Headers via Fastify Helmet
  await app.register(fastifyHelmet, {
    contentSecurityPolicy: isProd,
  });

  // Strict CORS Configuration (production restricts to configured origins only)
  const configuredOrigins = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const allowedOrigins = isProd
    ? Array.from(new Set([webUrl, ...configuredOrigins]))
    : Array.from(
        new Set([webUrl, ...configuredOrigins, 'http://localhost:3000', 'http://127.0.0.1:3000']),
      );

  await app.register(fastifyCors, {
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'x-request-id'],
  });

  // Strict Multipart Upload Limits (Company Logos <= 2MB, 1 file per request)
  await app.register(fastifyMultipart, {
    limits: {
      fileSize: 2 * 1024 * 1024,
      files: 1,
      fields: 10,
    },
  });

  // Global API Prefix
  app.setGlobalPrefix('api/v1');

  // Global Interceptors and Filters
  app.useGlobalInterceptors(
    new LoggingInterceptor(),
    new TransformInterceptor(),
  );
  app.useGlobalFilters(new HttpExceptionFilter());

  // Swagger / OpenAPI Documentation
  if (process.env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('ONE WORLD TOURS AND TRAVEL — API')
      .setDescription(
        'Core Flight Booking Engine, TBO Provider Integration, and Double-Entry Wallet Ledger API',
      )
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);
    logger.log(`Swagger OpenAPI documentation mounted at: http://localhost:${port}/api/docs`);
  }

  // Graceful Shutdown
  app.enableShutdownHooks();

  await app.listen(port, '0.0.0.0');
  logger.log(`🚀 ONE WORLD API engine running on: http://localhost:${port}/api/v1`);
}

bootstrap();
