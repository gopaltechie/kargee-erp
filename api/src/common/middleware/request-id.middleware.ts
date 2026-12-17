import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export const REQUEST_ID_HEADER = 'x-request-id';
export const REQUEST_ID_LOCAL = 'requestId';

const ACCEPTABLE_ID = /^[A-Za-z0-9._-]{8,64}$/;

/** Accepts a sane caller-supplied request ID or generates one, and returns it as `X-Request-Id`. */
export function requestId(request: Request, response: Response, next: NextFunction): void {
  const supplied = request.header(REQUEST_ID_HEADER);
  const id = supplied && ACCEPTABLE_ID.test(supplied) ? supplied : randomUUID();
  (response.locals as Record<string, unknown>)[REQUEST_ID_LOCAL] = id;
  response.setHeader('X-Request-Id', id);
  next();
}
