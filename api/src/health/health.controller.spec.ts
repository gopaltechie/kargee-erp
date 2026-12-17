import { ServiceUnavailableException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { HealthController } from './health.controller.js';

function controllerWith(query: () => Promise<unknown>): HealthController {
  return new HealthController({ query } as unknown as DataSource);
}

describe('HealthController', () => {
  it('reports live without touching the database', () => {
    const query = vi.fn();

    expect(controllerWith(query).live()).toEqual({ status: 'ok' });
    expect(query).not.toHaveBeenCalled();
  });

  it('reports ready when the database answers', async () => {
    await expect(controllerWith(() => Promise.resolve([{ '?column?': 1 }])).ready()).resolves.toEqual({ status: 'ok' });
  });

  it('answers 503 without leaking the driver error when the database is down', async () => {
    const down = controllerWith(() => Promise.reject(new Error('password authentication failed for user "kargee"')));

    const failure = await down.ready().catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ServiceUnavailableException);
    expect((failure as Error).message).not.toContain('password');
  });
});
