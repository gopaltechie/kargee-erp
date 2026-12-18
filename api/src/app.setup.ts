import { type INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { ValidationFailedError } from './common/errors/domain-error.js';
import { flattenValidationErrors } from './common/errors/validation-errors.js';
import { ProblemDetailsFilter } from './common/filters/problem-details.filter.js';
import { requestId } from './common/middleware/request-id.middleware.js';
import { BEARER_AUTH } from './app.constants.js';
import { type Env, NodeEnv } from './config/env.validation.js';

/**
 * Everything that makes the app behave like production: request IDs, security headers, CORS, versioning,
 * validation and the error shape. main.ts and the e2e tests both call it so they cannot drift.
 */
export function configureApp(app: INestApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  app.use(requestId);
  app.use(securityHeaders());

  const origins = parseOrigins(config.get('CORS_ORIGINS', { infer: true }));
  if (origins.length > 0) {
    app.enableCors({ origin: origins, exposedHeaders: ['X-Request-Id'] });
  }

  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors) => new ValidationFailedError(flattenValidationErrors(errors)),
    }),
  );
  app.useGlobalFilters(new ProblemDetailsFilter());
  app.enableShutdownHooks();

  const nodeEnv = config.get('NODE_ENV', { infer: true });
  const swaggerEnabled = config.get('SWAGGER_ENABLED', { infer: true }) ?? nodeEnv !== NodeEnv.Production;
  if (swaggerEnabled) setupSwagger(app);
}

export function parseOrigins(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

/** Helmet's default CSP blocks Swagger UI's inline scripts, so the docs path gets headers without it. */
function securityHeaders(): (req: Request, res: Response, next: NextFunction) => void {
  const strict = helmet();
  const relaxed = helmet({ contentSecurityPolicy: false });
  return (req, res, next) => (req.path.startsWith('/docs') ? relaxed(req, res, next) : strict(req, res, next));
}

function setupSwagger(app: INestApplication): void {
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('Kargee ERP API')
      .setDescription('Knitting ERP: documents, masters, reports.')
      .setVersion('1.0')
      .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, BEARER_AUTH)
      .build(),
  );
  SwaggerModule.setup('docs', app, document);
}
