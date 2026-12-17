export type DomainErrorKind = 'not_found' | 'conflict' | 'invalid' | 'forbidden';

export interface FieldError {
  field: string;
  message: string;
}

/**
 * Base class for business-rule failures. Services throw these; the global exception filter turns them into
 * the problem-details response, so domain code never imports HTTP types.
 */
export abstract class DomainError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly kind: DomainErrorKind,
    readonly errors: FieldError[] = [],
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class NotFoundError extends DomainError {
  constructor(code: string, message: string) {
    super(code, message, 'not_found');
  }
}

export class ConflictError extends DomainError {
  constructor(code: string, message: string) {
    super(code, message, 'conflict');
  }
}

export class ForbiddenError extends DomainError {
  constructor(code: string, message: string) {
    super(code, message, 'forbidden');
  }
}

/** Well-formed input that breaks a business rule (HTTP 422). */
export class RuleViolationError extends DomainError {
  constructor(code: string, message: string, errors: FieldError[] = []) {
    super(code, message, 'invalid', errors);
  }
}

export class ValidationFailedError extends DomainError {
  constructor(errors: FieldError[]) {
    super('VALIDATION_FAILED', 'Validation failed', 'invalid', errors);
  }
}
