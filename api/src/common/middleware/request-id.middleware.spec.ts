import type { Request, Response } from 'express';
import { REQUEST_ID_LOCAL, requestId } from './request-id.middleware.js';

function run(headerValue?: string) {
  const request = { header: () => headerValue } as unknown as Request;
  const headers: Record<string, string> = {};
  const response = {
    locals: {} as Record<string, unknown>,
    setHeader: (name: string, value: string) => {
      headers[name] = value;
    },
  } as unknown as Response;
  const next = vi.fn();
  requestId(request, response, next);
  return { id: (response.locals as Record<string, unknown>)[REQUEST_ID_LOCAL] as string, headers, next };
}

describe('requestId middleware', () => {
  it('generates an ID and returns it in X-Request-Id', () => {
    const { id, headers, next } = run();

    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(headers['X-Request-Id']).toBe(id);
    expect(next).toHaveBeenCalledOnce();
  });

  it('keeps a well-formed ID supplied by the caller', () => {
    expect(run('trace-abc-12345').id).toBe('trace-abc-12345');
  });

  it('replaces an ID that is too short or has unsafe characters', () => {
    expect(run('x').id).not.toBe('x');
    expect(run('bad id\r\ninjected').id).not.toContain('injected');
  });
});
