import { ConflictError } from './errors/domain-error.js';

const FOREIGN_KEY_VIOLATION = '23503';
const UNIQUE_VIOLATION = '23505';

/** TypeORM wraps the driver's error; the PostgreSQL code is on `driverError` (or on the error itself). */
export function pgCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const candidate = error as { code?: unknown; driverError?: { code?: unknown } };
  const code = candidate.driverError?.code ?? candidate.code;
  return typeof code === 'string' ? code : undefined;
}

export const isForeignKeyViolation = (error: unknown): boolean => pgCode(error) === FOREIGN_KEY_VIOLATION;
export const isUniqueViolation = (error: unknown): boolean => pgCode(error) === UNIQUE_VIOLATION;

/** Runs a delete and turns "still referenced" into a clean 409 instead of a 500. */
export async function deleteUnlessReferenced(run: () => Promise<unknown>, what: string): Promise<void> {
  try {
    await run();
  } catch (error) {
    if (isForeignKeyViolation(error)) {
      throw new ConflictError('IN_USE', `This ${what} is used in documents and cannot be deleted`);
    }
    throw error;
  }
}
