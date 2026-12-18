import { Body, Controller, Post } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IsInt, IsString, Min, MinLength } from 'class-validator';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { Public } from '../src/auth/auth.decorators.js';
import { ConflictError } from '../src/common/errors/domain-error.js';

class CreateThingDto {
  @IsString()
  @MinLength(2)
  name!: string;

  @IsInt()
  @Min(1)
  quantity!: number;
}

/** Test-only routes that prove the global pipe and filter behave like production. */
@Public()
@Controller({ path: 'things', version: '1' })
class ThingsController {
  @Post()
  create(@Body() dto: CreateThingDto): CreateThingDto {
    return dto;
  }

  @Post('duplicate')
  duplicate(): never {
    throw new ConflictError('THING_EXISTS', 'A thing with that name already exists');
  }

  @Post('crash')
  crash(): never {
    throw new Error('boom: connection string postgres://user:pw@host/db');
  }
}

describe('API foundation (e2e, real PostgreSQL)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ThingsController],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers liveness', async () => {
    await request(app.getHttpServer()).get('/health/live').expect(200, { status: 'ok' });
  });

  it('answers readiness once the database responds', async () => {
    await request(app.getHttpServer()).get('/health/ready').expect(200, { status: 'ok' });
  });

  it('returns an X-Request-Id and echoes a caller-supplied one', async () => {
    const generated = await request(app.getHttpServer()).get('/health/live');
    expect(generated.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);

    const echoed = await request(app.getHttpServer()).get('/health/live').set('X-Request-Id', 'caller-id-12345');
    expect(echoed.headers['x-request-id']).toBe('caller-id-12345');
  });

  it('sends security headers', async () => {
    const response = await request(app.getHttpServer()).get('/health/live');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('answers 404 as problem details with the trace id', async () => {
    const response = await request(app.getHttpServer()).get('/v1/nothing-here').expect(404);

    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.body).toMatchObject({ status: 404, code: 'NOT_FOUND' });
    expect(response.body.traceId).toBe(response.headers['x-request-id']);
  });

  it('answers 422 with field errors for invalid input', async () => {
    const response = await request(app.getHttpServer()).post('/v1/things').send({ name: 'x', quantity: 0 }).expect(422);

    expect(response.body.code).toBe('VALIDATION_FAILED');
    expect(response.body.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'name' }),
        expect.objectContaining({ field: 'quantity' }),
      ]),
    );
  });

  it('rejects unknown fields instead of ignoring them', async () => {
    const response = await request(app.getHttpServer())
      .post('/v1/things')
      .send({ name: 'ok', quantity: 1, isAdmin: true })
      .expect(422);

    expect(response.body.errors).toEqual(expect.arrayContaining([expect.objectContaining({ field: 'isAdmin' })]));
  });

  it('accepts valid input', async () => {
    await request(app.getHttpServer()).post('/v1/things').send({ name: 'ok', quantity: 2 }).expect(201, { name: 'ok', quantity: 2 });
  });

  it('maps domain errors by kind', async () => {
    const response = await request(app.getHttpServer()).post('/v1/things/duplicate').expect(409);

    expect(response.body).toMatchObject({ status: 409, code: 'THING_EXISTS' });
  });

  it('answers 400 for malformed JSON', async () => {
    const response = await request(app.getHttpServer())
      .post('/v1/things')
      .set('Content-Type', 'application/json')
      .send('{"name": ')
      .expect(400);

    expect(response.body.code).toBe('BAD_REQUEST');
  });

  it('never leaks internals on a 500', async () => {
    const response = await request(app.getHttpServer()).post('/v1/things/crash').expect(500);

    expect(response.body).toMatchObject({ status: 500, code: 'INTERNAL_ERROR', detail: 'Internal server error' });
    expect(JSON.stringify(response.body)).not.toContain('postgres://');
  });

  it('serves the OpenAPI document', async () => {
    const response = await request(app.getHttpServer()).get('/docs-json').expect(200);

    expect(response.body.info.title).toBe('Kargee ERP API');
    expect(response.body.paths).toHaveProperty('/health/live');
    expect(response.body.components.securitySchemes).toHaveProperty('access-token');
  });
});
