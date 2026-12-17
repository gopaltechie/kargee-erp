import { BadRequestException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConflictError, NotFoundError, RuleViolationError, ValidationFailedError } from '../errors/domain-error.js';
import { ProblemDetailsFilter } from './problem-details.filter.js';

describe('ProblemDetailsFilter.toProblem', () => {
  const filter = new ProblemDetailsFilter();

  it('maps a not-found domain error to 404 with its code', () => {
    const problem = filter.toProblem(new NotFoundError('CUSTOMER_NOT_FOUND', 'Customer 7 not found'), 'req-1');

    expect(problem).toMatchObject({ status: 404, code: 'CUSTOMER_NOT_FOUND', detail: 'Customer 7 not found', traceId: 'req-1' });
  });

  it('maps conflicts to 409 and rule violations to 422', () => {
    expect(filter.toProblem(new ConflictError('DUPLICATE', 'exists')).status).toBe(409);
    expect(filter.toProblem(new RuleViolationError('OVERPAID', 'too much')).status).toBe(422);
  });

  it('includes field errors for validation failures', () => {
    const problem = filter.toProblem(new ValidationFailedError([{ field: 'name', message: 'must not be empty' }]));

    expect(problem.status).toBe(422);
    expect(problem.code).toBe('VALIDATION_FAILED');
    expect(problem.errors).toEqual([{ field: 'name', message: 'must not be empty' }]);
  });

  it('maps framework HTTP exceptions to the same shape', () => {
    expect(filter.toProblem(new NotFoundException('nope'))).toMatchObject({ status: 404, code: 'NOT_FOUND', detail: 'nope' });
    expect(filter.toProblem(new BadRequestException('bad'))).toMatchObject({ status: 400, code: 'BAD_REQUEST' });
    expect(filter.toProblem(new ServiceUnavailableException('db down'))).toMatchObject({ status: 503, code: 'SERVICE_UNAVAILABLE' });
  });

  it('maps body-parser style client errors to their status', () => {
    const malformed = Object.assign(new Error('Unexpected token'), { status: 400, expose: true });

    expect(filter.toProblem(malformed)).toMatchObject({ status: 400, code: 'BAD_REQUEST' });
  });

  it('hides internals of unknown errors', () => {
    const problem = filter.toProblem(new Error('connection to 10.0.0.5 refused, password=hunter2'));

    expect(problem).toMatchObject({ status: 500, code: 'INTERNAL_ERROR', detail: 'Internal server error' });
    expect(JSON.stringify(problem)).not.toContain('hunter2');
  });

  it('does not expose a non-client error that merely carries a status', () => {
    const upstream = Object.assign(new Error('secret upstream detail'), { status: 502, expose: false });

    expect(filter.toProblem(upstream).status).toBe(500);
  });
});
